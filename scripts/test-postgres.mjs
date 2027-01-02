// Use only a disposable local PostgreSQL 17 cluster (for example Docker).
// No production credentials, network workers, cron, or user data are loaded.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from 'pg';
import {testRest} from './test-rest.mjs';
import {testPixelPaintNative} from './test-pixel-paint-native.mjs';
import {testNonogramNative} from './test-nonogram-native.mjs';
import {initializeFixture} from '../tests/database-fixture.mjs';

const raw=process.env.BEE_TEST_CLUSTER_URL;
if(!raw || process.env.BEE_ALLOW_DISPOSABLE_CLUSTER!=='yes')
 throw new Error('Set BEE_TEST_CLUSTER_URL and BEE_ALLOW_DISPOSABLE_CLUSTER=yes for a disposable local PostgreSQL cluster.');
let url;
try{url=new URL(raw);}catch{throw new Error('Invalid test cluster URL');}
if(!['postgres:','postgresql:'].includes(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.search)
 throw new Error('Only a local PostgreSQL URL without query options is accepted; never use a production tunnel.');
const name='bee_test_'+randomUUID().replaceAll('-','');
const clients=[],roles=[];
let created=false;
async function connect(connectionString){
 const c=new Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:10000,idle_in_transaction_session_timeout:15000});
 await c.connect();return c;
}
const admin=await connect(raw);
const owner=randomUUID(),other=randomUUID();
const command=(c,op,p={},id=randomUUID())=>c.query('select bee.command($1,$2,$3,$4) value',[owner,id,op,p]).then(r=>r.rows[0].value);
// Observe actual blocking, rather than relying on a sleep to guess execution order.
async function blocked(observer,waiter,holder){
 const deadline=Date.now()+5000;
 while(Date.now()<deadline){
  const r=await observer.query('select $1::integer=any(pg_blocking_pids($2)) blocked',[holder.processID,waiter.processID]);
  if(r.rows[0].blocked)return;
  await delay(20);
 }
 throw new Error('Expected database lock wait was not observed');
}
try{
 const info=(await admin.query('select current_user, current_setting(\'server_version_num\')::integer version')).rows[0];
 assert.equal(info.current_user,'postgres','Use the disposable cluster postgres role');
 assert.ok(info.version>=170000 && info.version<180000,'Match production PostgreSQL major version 17');
 // Roles are cluster-wide. Preserve existing roles and remove only roles we create.
 for(const role of ['anon','authenticated','service_role']){
  if(!(await admin.query('select 1 from pg_roles where rolname=$1',[role])).rowCount){
   await admin.query(`create role ${role}${role==='service_role'?' bypassrls':''}`);roles.push(role);
  }
 }
 await admin.query(`create database ${name} template template0`);created=true;
 url.pathname='/'+name;
 for(let i=0;i<3;i++)clients.push(await connect(url.toString()));
 const [a,b,observer]=clients;
 await initializeFixture({exec:s=>a.query(s),query:(s,p)=>a.query(s,p)},owner,other,{createRoles:false});
 // Expansion is append-only, and the existing authenticated reward RPC can
 // award newly catalogued hard/fiendish solutions exactly once.
 assert.deepEqual((await a.query('select coins,count(*)::int n from bee.kaedoku_reward_catalog group by coins order by coins')).rows,[{coins:2,n:128},{coins:5,n:32}]);
 const newRewards=(await a.query("select distinct on (coins) puzzle_id,solution,coins from bee.kaedoku_reward_catalog where split_part(puzzle_id,':',2)::int >= case split_part(puzzle_id,':',1) when '9' then 82 else 77 end order by coins,puzzle_id")).rows;
 assert.equal(newRewards.length,2);
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 for(const row of newRewards){
  const claim=()=>a.query('select public.claim_kaedoku_achievement($1,$2::int[]) receipt',[row.puzzle_id,row.solution]).then(r=>r.rows[0].receipt);
  assert.deepEqual(await claim(),{coins:row.coins,awarded:true});
  assert.deepEqual(await claim(),{coins:row.coins,awarded:false});
 }
 await a.query('rollback');
 console.log('PASS expanded Kaedoku catalog and authenticated one-time reward claims');
 // The Edge validator is the only caller allowed to register a fresh reward.
 assert.equal((await a.query("select has_function_privilege('authenticated','public.claim_generated_kaedoku(uuid,text,integer[],integer)','EXECUTE') allowed")).rows[0].allowed,false);
 assert.equal((await a.query("select has_function_privilege('anon','public.claim_generated_kaedoku(uuid,text,integer[],integer)','EXECUTE') allowed")).rows[0].allowed,false);
 assert.equal((await a.query("select has_function_privilege('service_role','public.claim_generated_kaedoku(uuid,text,integer[],integer)','EXECUTE') allowed")).rows[0].allowed,true);
 const generatedCandidateId='g1:5:0123401234012340123401234',canonicalSolution=[0,7,14,16,23];
 await a.query('begin');await a.query('set local role service_role');
 const generatedClaim=who=>a.query('select public.claim_generated_kaedoku($1,$2,$3::int[],2) receipt',[who,generatedCandidateId,canonicalSolution]).then(r=>r.rows[0].receipt);
 assert.deepEqual(await generatedClaim(owner),{coins:2,awarded:true});
 assert.deepEqual(await generatedClaim(owner),{coins:2,awarded:false});
 assert.deepEqual(await generatedClaim(other),{coins:2,awarded:true});
 // 11×11 uses single-character IDs including 'a', without changing rewards.
 const {createPuzzleSearch,validateGenerated}=await import('../js/kaedoku-generate.js');
 const {solve,decodeLayout}=await import('../js/kaedoku.js');
 const largeSearch=createPuzzleSearch(11,'hard',20261226+2*32197);let large;
 for(let i=0;i<300&&!large;i++)large=largeSearch.step();
 assert.ok(large);
 const validated=validateGenerated(11,large.layout,solve(11,decodeLayout(large.layout))[0]);
 assert.ok(validated);assert.match(validated.id,/^g1:11:[0-9a]{121}$/);assert.ok(validated.id.includes('a'));
 const claimLarge=who=>a.query('select public.claim_generated_kaedoku($1,$2,$3::int[],2) receipt',[who,validated.id,validated.solution]).then(r=>r.rows[0].receipt);
 assert.deepEqual(await claimLarge(owner),{coins:2,awarded:true});
 assert.deepEqual(await claimLarge(owner),{coins:2,awarded:false});
 assert.deepEqual(await claimLarge(other),{coins:2,awarded:true});

 await a.query('rollback');
 console.log('PASS generated reward registration and owner-scoped replay protection');
 // One owner-scoped assistance receipt serializes paid and task retries.
 const helpOwner=randomUUID(),helpId='hint:'+randomUUID();
 await a.query('insert into auth.users values($1)',[helpOwner]);
 await a.query('insert into public.pet_state(owner_id,comfort_value,comfort_updated_at) values($1,20,now())',[helpOwner]);
 await a.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,100,'test assistance')",[helpOwner]);
 const help=async(c,action,cost=null)=>{const r=await c.query("select public.kaedoku_assistance($1,$2,'Anywhere',null,$3,null,null) v",[action,helpId,cost]);return r.rows[0].v;};
 const helpBegin=async(c)=>{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[helpOwner]);await c.query('set local role authenticated');};
 await helpBegin(a);assert.equal((await help(a,'prepare')).granted,false);await a.query('commit');
 await helpBegin(a);await helpBegin(b);assert.ok((await help(a,'buy',50)).charged);
 const waiting=help(b,'buy',50);await blocked(observer,b,a);await a.query('commit');
 const again=await waiting;assert.ok(again.granted);assert.equal(again.charged,false);await b.query('commit');
 assert.equal((await observer.query("select count(*)::int n from public.reward_ledger where owner_id=$1 and coins_delta=-50",[helpOwner])).rows[0].n,1);
 console.log('PASS Kaedoku assistance receipt race, one debit');
 // The same owner lock serializes the separate Wordle helper receipt.
 const wordHelpId='lookup:'+'c'.repeat(64);
 const wordHelp=async(c,action,cost=null)=>(await c.query("select public.wordle_helper_exchange($1,$2,'Anywhere',null,$3,null,null) v",[action,wordHelpId,cost])).rows[0].v;
 await helpBegin(a);assert.equal((await wordHelp(a,'prepare')).granted,false);await a.query('commit');
 await helpBegin(a);await helpBegin(b);assert.ok((await wordHelp(a,'buy',50)).charged);
 const wordWait=wordHelp(b,'buy',50);await blocked(observer,b,a);await a.query('commit');
 const wordAgain=await wordWait;assert.ok(wordAgain.granted);assert.equal(wordAgain.charged,false);await b.query('commit');
 assert.equal((await observer.query("select count(*)::int n from reward_ledger where owner_id=$1 and reason=$2 and coins_delta=-50",[helpOwner,'wordle_helper:'+wordHelpId])).rows[0].n,1);
 console.log('PASS Wordle helper receipt race, one debit');

 const rescueId='rescue:'+randomUUID()+':1';
 await observer.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,100,'test rescue')",[helpOwner]);
 const rescue=async(c,action,cost=null)=>(await c.query("select public.hex_wumpus_rescue($1,$2,'Anywhere',null,$3,null,null) v",[action,rescueId,cost])).rows[0].v;
 await helpBegin(a);assert.equal((await rescue(a,'prepare')).granted,false);await a.query('commit');
 await helpBegin(a);await helpBegin(b);assert.ok((await rescue(a,'buy',50)).charged);
 const rescueWait=rescue(b,'buy',50);await blocked(observer,b,a);await a.query('commit');
 const rescueAgain=await rescueWait;assert.ok(rescueAgain.granted);assert.equal(rescueAgain.charged,false);await b.query('commit');
 assert.equal((await observer.query("select count(*)::int n from reward_ledger where owner_id=$1 and reason=$2 and coins_delta=-50",[helpOwner,'hex_wumpus_rescue:'+rescueId])).rows[0].n,1);
 console.log('PASS hex cave rescue owner receipt race, one debit');
 // Exercise a non-default price and menu size with the real authenticated
 // endpoint, then roll back all changes in the disposable database.
 await a.query('begin');
 await a.query('update bee.beemium_settings set skip_cost=61,reroll_cost=7,menu_size=5,generated_percent=0,quote_quest_percent=15');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[helpOwner]);
 await a.query('set local role authenticated');
 const config=(await a.query('select public.beemium_policy() v')).rows[0].v;
 assert.equal(config.skip_cost,61);assert.equal(config.menu_size,5);assert.equal(config.quote_quest_percent,15);
 const fresh=await a.query("select public.kaedoku_assistance('prepare',$1,'Anywhere',null,null,null,null) v",['hint:'+randomUUID()]);
 assert.equal(fresh.rows[0].v.coin_cost,61);assert.equal(fresh.rows[0].v.reroll_cost,7);
 await a.query('rollback');
 console.log('PASS native authenticated Beemium policy and configured receipt quotes');



 // Simultaneous receipt and immediate task claims are serialized at the owner
 // lock; a lost response returns the previously committed terminal outcome.
 const cryptoOwner=randomUUID(),cryptoId=randomUUID(),cryptoHash='e'.repeat(64);
 await a.query('insert into auth.users values ($1)',[cryptoOwner]);
 const cryptoTask=(await a.query("insert into public.tasks(owner_id,title,status,difficulty,reward_coins,task_origin) values($1,'Test counter','open','tiny',2,'bee') returning id",[cryptoOwner])).rows[0].id;
 await a.query("select public.cryptogram_reserve($1,$2,77,'task')",[cryptoOwner,cryptoId]);
 await a.query('select public.cryptogram_finish_issue($1,$2,$3)',[cryptoOwner,cryptoId,cryptoHash]);
 for(const client of [a,b]){await client.query('begin');await client.query('set local role service_role');}
 const cryptoClaim=c=>c.query('select public.cryptogram_claim($1,$2,77,$3,true) v',[cryptoOwner,cryptoId,cryptoHash]).then(r=>r.rows[0].v);
 assert.equal((await cryptoClaim(a)).awarded,true);
 const claimCompeting=cryptoClaim(b);await blocked(observer,b,a);await a.query('commit');
 assert.equal((await claimCompeting).awarded,false);await b.query('commit');
 for(const client of [a,b]){await client.query('begin');await client.query('set local role service_role');}
 const cryptoComplete=c=>c.query("select public.cryptogram_task_action($1,$2,'complete') v",[cryptoOwner,cryptoId]).then(r=>r.rows[0].v);
 assert.deepEqual(await cryptoComplete(a),{action:'complete',task_id:cryptoTask,bonus:true});
 const completeCompeting=cryptoComplete(b);await blocked(observer,b,a);await a.query('commit');
 assert.deepEqual(await completeCompeting,{action:'complete',task_id:cryptoTask,bonus:true});await b.query('commit');
 assert.equal((await a.query('select sum(coins_delta)::int total from public.reward_ledger where owner_id=$1',[cryptoOwner])).rows[0].total,8);
 assert.equal((await a.query('select count(*)::int n from public.tasks where owner_id=$1',[cryptoOwner])).rows[0].n,1);
 console.log('PASS concurrent cryptogram claims, explicit task completion and bonus replay');
 // Generated quests likewise insert only one new task, even when two
 // explicit completion requests arrive before the first commits.
 const generatedId=randomUUID(),generatedHash='9'.repeat(64);
 await a.query('select public.cryptogram_reserve_creative($1,$2,77)',[cryptoOwner,generatedId]);
 await a.query("select public.cryptogram_finish_creative($1,$2,$3,'Fold a paper lantern','A tiny craft.','creative','tiny')",[cryptoOwner,generatedId,generatedHash]);
 await a.query('select public.cryptogram_claim($1,$2,77,$3,true)',[cryptoOwner,generatedId,generatedHash]);
 assert.equal((await a.query('select count(*)::int n from public.tasks where owner_id=$1',[cryptoOwner])).rows[0].n,1);
 for(const client of [a,b]){await client.query('begin');await client.query('set local role service_role');}
 const generatedComplete=c=>c.query("select public.cryptogram_task_action($1,$2,'complete') v",[cryptoOwner,generatedId]).then(r=>r.rows[0].v);
 const generatedResult=await generatedComplete(a);assert.equal(generatedResult.bonus,true);
 const generatedCompeting=generatedComplete(b);await blocked(observer,b,a);await a.query('commit');
 assert.deepEqual(await generatedCompeting,generatedResult);await b.query('commit');
 assert.equal((await a.query('select count(*)::int n from public.tasks where owner_id=$1',[cryptoOwner])).rows[0].n,2);
 assert.equal((await a.query('select sum(coins_delta)::int total from public.reward_ledger where owner_id=$1',[cryptoOwner])).rows[0].total,16);
 console.log('PASS concurrent generated quest creation and completion');

 // Concurrent fresh messages with the same hash must issue at most once.
 const freshOwner=randomUUID(),freshA=randomUUID(),freshB=randomUUID(),freshHash='7'.repeat(64);
 await a.query('insert into auth.users values ($1)',[freshOwner]);
 for(const id of [freshA,freshB])await a.query("select public.cryptogram_reserve_fresh($1,$2,77,'dragon')",[freshOwner,id]);
 for(const client of [a,b]){await client.query('begin');await client.query('set local role service_role');}
 const finishFresh=(client,id)=>client.query('select public.cryptogram_finish_fresh($1,$2,$3) v',[freshOwner,id,freshHash]).then(r=>r.rows[0].v);
 assert.equal(await finishFresh(a,freshA),true);
 const competingFresh=finishFresh(b,freshB);await blocked(observer,b,a);await a.query('commit');
 assert.equal(await competingFresh,false);await b.query('commit');
 await a.query('select public.cryptogram_claim($1,$2,77,$3,true)',[freshOwner,freshA,freshHash]);
 assert.equal((await a.query('select sum(coins_delta)::int total from public.reward_ledger where owner_id=$1',[freshOwner])).rows[0].total,1);
 assert.equal((await a.query('select count(*)::int n from public.tasks where owner_id=$1',[freshOwner])).rows[0].n,0);
 console.log('PASS concurrent fresh-message duplicate rejection');


 // Vault spending takes the same owner pet row lock used by care and the
 // shop. Two concurrent 50-coin purchases with only 50 coins cannot both
 // succeed. This uses a dedicated disposable owner, never Dawn's ledger.
 const vaultOwner=randomUUID();
 await a.query('insert into auth.users values ($1)',[vaultOwner]);
 await a.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,0,100,now())',[vaultOwner]);
 await a.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,50,'fixture')",[vaultOwner]);
 for(const client of [a,b]){
  await client.query('begin');
  await client.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);
  await client.query('set local role authenticated');
 }
 const buy=(client,id)=>client.query("select public.gem_vault('buy',$1,null,50) v",[id]).then(r=>r.rows[0].v);
 assert.equal((await buy(a,'vault-001')).charged,true);
 const competing=buy(b,'vault-002').then(value=>({value}),error=>({error}));
 await blocked(observer,b,a);
 await a.query('commit');
 const refused=await competing;assert.match(refused.error?.message||'',/Not enough coins/);
 await b.query('rollback');
 await a.query('begin');await a.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);await a.query('set local role authenticated');
 const duplicate=await buy(a,'vault-001');assert.equal(duplicate.charged,false);assert.equal(duplicate.balance,0);
 await a.query('commit');
 assert.deepEqual((await a.query("select coins_delta,reason from public.reward_ledger where owner_id=$1 and reason like 'gem_vault_%'",[vaultOwner])).rows,[{coins_delta:-50,reason:'gem_vault_space:vault-001'}]);
 console.log('PASS Gem Vault concurrent spending, insufficient balance, and replay without double charge');
 // A duplicated generation request must return one immutable server seed.
 // Registration retries are likewise safe even after a lost response.
 const drawId=randomUUID();
 for(const client of [a,b]){
  await client.query('begin');
  await client.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);
  await client.query('set local role authenticated');
 }
 const draw=(client,attempt=null,moves=null)=>client.query("select public.gem_vault_draw($1,'Tricky',$2,$3::jsonb) v",[drawId,attempt,moves===null?null:JSON.stringify(moves)]).then(r=>r.rows[0].v);
 const reserved=await draw(a);const duplicateDraw=draw(b);await blocked(observer,b,a);
 await a.query('commit');assert.deepEqual(await duplicateDraw,reserved);await b.query('commit');
 const {findCandidate}=await import('../js/gem-vault-generator.js');const candidate=findCandidate(reserved.seed,'Tricky');
 assert.ok(candidate);
 await a.query('begin');await a.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);await a.query('set local role authenticated');
 const generated=await draw(a,candidate.attempt,candidate.proof);assert.deepEqual(generated.board,candidate.board);
 assert.deepEqual(await draw(a),generated);
 const win=await a.query("select public.gem_vault('claim',$1,$2::jsonb) v",[generated.id,JSON.stringify(candidate.proof)]);
 assert.equal(win.rows[0].v.balance,1);assert.equal(win.rows[0].v.awarded,true);
 await a.query('commit');
 console.log('PASS concurrent generated seed reservation, registration and verified reward');
 // Two identical second-slot requests must serialize and charge only once,
 // even with an insufficient balance for a third purchase.
 const bonusId='draw-'+randomUUID(),bonus=findCandidate(2473196986,'Nefarious');
 assert.ok(bonus);
 await a.query('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values ($1,$2,$3,$4,$5,$6::jsonb)',[bonusId,vaultOwner,'Nefarious',2473196986,bonus.attempt,JSON.stringify(bonus.board)]);
 await a.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,99,'fixture')",[vaultOwner]);
 await a.query('begin');await a.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);await a.query('set local role authenticated');
 assert.equal((await buy(a,bonusId)).balance,50);await a.query('commit');
 for(const client of [a,b]){
  await client.query('begin');await client.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);await client.query('set local role authenticated');
 }
 const buySecond=client=>client.query("select public.gem_vault('buy2',$1,null,50) v",[bonusId]).then(r=>r.rows[0].v);
 const secondReceipt=await buySecond(a);assert.equal(secondReceipt.charged,true);assert.equal(secondReceipt.balance,0);
 const secondRetry=buySecond(b);await blocked(observer,b,a);await a.query('commit');
 const retried=await secondRetry;assert.equal(retried.charged,false);assert.equal(retried.balance,0);assert.deepEqual(retried.second_boosted,[bonusId]);await b.query('commit');
 assert.equal((await a.query("select count(*)::int n from public.reward_ledger where owner_id=$1 and reason=$2",[vaultOwner,'gem_vault_space2:'+bonusId])).rows[0].n,1);
 console.log('PASS concurrent second Nefarious slot purchase is charged exactly once');
 // Both a retry of the same task slot and an offer of that same existing
 // task in a different vault are serialized by the ordinary owner lock.
 const taskId=(await a.query("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,'Task unlock fixture','tiny',2) returning id",[vaultOwner])).rows[0].id;
 const taskVaults=[randomUUID(),randomUUID()].map(x=>'draw-'+x);
 for(const id of taskVaults){
  await a.query('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values ($1,$2,$3,$4,$5,$6::jsonb)',[id,vaultOwner,'Nefarious',2473196986,bonus.attempt,JSON.stringify(bonus.board)]);
  await a.query("select set_config('request.jwt.claim.sub',$1,false)",[vaultOwner]);
  const offer=(await a.query("select public.gem_vault_draw_with_tasks($1,'Nefarious',null,null,'Florence') v",[id.slice(5)])).rows[0].v.task_offers;
  assert.deepEqual(offer,[{slot:1,title:'Task unlock fixture',difficulty:'tiny'}]);
 }
 for(const client of [a,b]){
  await client.query('begin');
  await client.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);
  await client.query('set local role authenticated');
 }
 const taskUnlock=(c,id)=>c.query("select public.gem_vault('task1',$1,null) v",[id]).then(r=>r.rows[0].v);
 const taskFirst=await taskUnlock(a,taskVaults[0]);assert.equal(taskFirst.task_redeemed,true);assert.equal(taskFirst.balance,2);
 const taskRetry=taskUnlock(b,taskVaults[0]);await blocked(observer,b,a);await a.query('commit');
 assert.equal((await taskRetry).task_redeemed,false);await b.query('commit');
 await a.query('begin');await a.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);await a.query('set local role authenticated');
 await assert.rejects(taskUnlock(a,taskVaults[1]),/no longer available/);await a.query('rollback');
 assert.equal((await a.query("select count(*)::int n from public.reward_ledger where task_id=$1",[taskId])).rows[0].n,1);
 assert.equal((await a.query("select count(*)::int n from bee.play_task_offers where completed_task_id=$1",[taskId])).rows[0].n,1);
 await a.query("select set_config('request.jwt.claim.sub','',false)");
 console.log('PASS task-funded vault retry and cross-vault reuse are exactly once');
 // Distinct choices raced for one benefit must complete only one real task.
 const choiceVault='draw-'+randomUUID();
 for(let i=0;i<6;i++)await a.query("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,$2,'tiny',2)",[vaultOwner,'Menu choice '+i]);
 await a.query('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values ($1,$2,$3,$4,$5,$6::jsonb)',[choiceVault,vaultOwner,'Nefarious',2473196986,bonus.attempt,JSON.stringify(bonus.board)]);
 await a.query("select set_config('request.jwt.claim.sub',$1,false)",[vaultOwner]);
 const menu=(await a.query("select public.gem_vault_draw_with_tasks($1,'Nefarious',null,null,'Florence') v",[choiceVault.slice(5)])).rows[0].v.task_offers;
 assert.equal(menu.length,6);
 for(const client of [a,b]){
  await client.query('begin');
  await client.query("select set_config('request.jwt.claim.sub',$1,true)",[vaultOwner]);
  await client.query('set local role authenticated');
 }
 const chooseMenu=(c,action,slot)=>c.query('select public.gem_vault($1,$2,null,null,$3,0,null) v',[action,choiceVault,slot]).then(r=>r.rows[0].v);
 assert.equal((await chooseMenu(a,'task1',3)).task_redeemed,true);
 const alternative=chooseMenu(b,'task1',4);await blocked(observer,b,a);await a.query('commit');
 assert.equal((await alternative).task_redeemed,false);await b.query('commit');
 assert.equal((await a.query("select count(*)::int n from bee.play_task_offers where instance_id=$1 and completed_task_id is not null",[choiceVault])).rows[0].n,1);
 await a.query('begin');await a.query('set local role authenticated');
 await assert.rejects(chooseMenu(a,'task2',4),/not offered for this extra compartment/);await a.query('rollback');
 await a.query('begin');await a.query('set local role authenticated');assert.equal((await chooseMenu(a,'task2',5)).task_redeemed,true);await a.query('commit');
 assert.deepEqual((await a.query("select slot from bee.play_task_offers where instance_id=$1 and completed_task_id is not null order by slot",[choiceVault])).rows,[{slot:3},{slot:5}]);
 await a.query("select set_config('request.jwt.claim.sub','',false)");
 // Eliminate unused synthetic choices before the single-choice fixture below.
 await a.query("delete from public.tasks where owner_id=$1 and title like 'Menu choice %' and status='open'",[vaultOwner]);
 console.log('PASS concurrent different menu choices grant one benefit and second group remains distinct');
 // Separate owner, real concurrent rerolls on same displayed version.
 const rrOwner=randomUUID(),rrVault='draw-'+randomUUID(),rrToken=randomUUID();
 await a.query('insert into auth.users values($1)',[rrOwner]);
 await a.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[rrOwner]);
 await a.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,30,'reroll fixture')",[rrOwner]);
 for(let i=0;i<7;i++)await a.query("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,$2,'tiny',2)",[rrOwner,'Reroll choice '+i]);
 await a.query('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values ($1,$2,$3,$4,$5,$6::jsonb)',[rrVault,rrOwner,'Nefarious',2473196986,bonus.attempt,JSON.stringify(bonus.board)]);
 await a.query("select set_config('request.jwt.claim.sub',$1,false)",[rrOwner]);
 const rrDraw=(await a.query("select public.gem_vault_draw_with_tasks($1,'Nefarious',null,null,'Florence') v",[rrVault.slice(5)])).rows[0].v;
 assert.equal(rrDraw.task_offers.length,6);
 const beginReroll=async c=>{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[rrOwner]);await c.query('set local role authenticated');};
 for(const c of [a,b])await beginReroll(c);
 const reroll=(c,token)=>c.query("select public.gem_vault('reroll',$1,null,10,null,0,$2) v",[rrVault,token]).then(r=>r.rows[0].v);
 const rr=await reroll(a,rrToken);assert.equal(rr.reroll_charged,true);assert.equal(rr.balance,20);
 const rrCompeting=reroll(b,randomUUID()).then(value=>({value}),error=>({error}));
 await blocked(observer,b,a);await a.query('commit');
 assert.match((await rrCompeting).error?.message||'',/Task menu changed/);await b.query('rollback');
 await beginReroll(a);const rrRetry=await reroll(a,rrToken);assert.equal(rrRetry.reroll_charged,false);assert.equal(rrRetry.balance,20);await a.query('commit');
 assert.equal((await a.query("select count(*)::int n from public.reward_ledger where owner_id=$1 and reason like 'play_task_reroll:%'",[rrOwner])).rows[0].n,1);
 assert.equal((await a.query("select count(*)::int n from public.tasks where owner_id=$1 and status='completed'",[rrOwner])).rows[0].n,0);
 await a.query("select set_config('request.jwt.claim.sub','',false)");
 console.log('PASS concurrent rerolls serialize by version; retry charges exactly once without task completion');
 // Actual PostgreSQL contention: the provider attempt is reserved once;
 // a simultaneous old-version click cannot redeem a newly substituted slot.
 await a.query("update bee.play_task_batches set pull_slots=ARRAY[1],pull_started_at=null where owner_id=$1 and game_key='gem-vault' and instance_id=$2",[rrOwner,rrVault]);
 const genStart=c=>c.query("select public.task_pull_begin($1,'gem-vault',$2,1) v",[rrOwner,rrVault]).then(r=>r.rows[0].v);
 for(const c of [a,b]){await c.query('begin');await c.query('set local role service_role');}
 assert.equal((await genStart(a)).reserved,true);
 const secondStart=genStart(b);await blocked(observer,b,a);await a.query('commit');
 assert.equal((await secondStart).reserved,false);await b.query('commit');
 await a.query('begin');await a.query('set local role service_role');
 const generatedItem={title:'Fold a fresh dish towel',detail:'Royal linen!',category:'household',difficulty:'tiny'};
 const genResult=(await a.query("select public.task_pull_finish($1,'gem-vault',$2,1,$3::jsonb) v",[rrOwner,rrVault,JSON.stringify([generatedItem])])).rows[0].v;
 assert.equal(genResult.menu_version,2);
 await beginReroll(b);
 const staleChoice=b.query("select public.gem_vault('task1',$1,null,null,1,1,null) v",[rrVault]).then(value=>({value}),error=>({error}));
 await blocked(observer,b,a);await a.query('commit');assert.match((await staleChoice).error?.message||'',/Task menu changed/);await b.query('rollback');
 await beginReroll(a);
 const generatedDone=(await a.query("select public.gem_vault('task1',$1,null,null,1,2,null) v",[rrVault])).rows[0].v;
 assert.ok(generatedDone.task_redeemed);await a.query('commit');
 const genTask=(await a.query("select id,status from public.tasks where owner_id=$1 and title=$2",[rrOwner,generatedItem.title])).rows;
 assert.equal(genTask.length,1);assert.equal(genTask[0].status,'completed');
 assert.equal((await a.query("select sum(coins_delta)::int n from public.reward_ledger where owner_id=$1 and task_id=$2",[rrOwner,genTask[0].id])).rows[0].n,2);
 console.log('PASS shared generated menu reservation, stale version race, and ordinary completion reward');
 // Different game adapters (not just different vault IDs) use one completion
 // receipt namespace. Race two distinct benefits for the same task.
 const sharedTask=(await a.query("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,'Shared exchange fixture','medium',5) returning id",[vaultOwner])).rows[0].id;
 const instance=randomUUID();
 for(const game of ['fixture-game-one','fixture-game-two']){
  const offers=(await a.query("select bee.play_task_reserve($1,$2,$3,'Florence',1) v",[vaultOwner,game,instance])).rows[0].v;
  assert.deepEqual(offers,[{slot:1,title:'Shared exchange fixture',difficulty:'medium'}]);
 }
 await a.query('begin');await b.query('begin');
 const redeemShared=(client,game)=>client.query('select bee.play_task_redeem($1,$2,$3,1) v',[vaultOwner,game,instance]).then(r=>r.rows[0].v);
 assert.equal(await redeemShared(a,'fixture-game-one'),sharedTask);
 const competingTask=redeemShared(b,'fixture-game-two').then(value=>({value}),error=>({error}));
 await blocked(observer,b,a);await a.query('commit');
 assert.match((await competingTask).error?.message||'',/no longer available/);await b.query('rollback');
 assert.equal((await a.query("select count(*)::int n from bee.play_task_offers where completed_task_id=$1",[sharedTask])).rows[0].n,1);
 assert.equal((await a.query("select count(*)::int n from public.reward_ledger where task_id=$1",[sharedTask])).rows[0].n,1);
 console.log('PASS shared task exchange across independent game namespaces, concurrent redemption');







 // Scheduled dings reuse the bell worker without touching tasks, coins or Kae.
 const jan31='2027-01-31T17:00:00Z',monthDay=31;
 const feb=(await a.query("select public.beehive_next_scheduled_bell('monthly',null,'12:00',array[]::int[],31,$1) v",[jan31])).rows[0].v;
 assert.equal(feb.toISOString(),'2027-02-28T17:00:00.000Z');
 const mar=(await a.query("select public.beehive_next_scheduled_bell('monthly',null,'12:00',array[]::int[],31,$1) v",[feb])).rows[0].v;
 assert.equal(mar.toISOString(),'2027-03-31T16:00:00.000Z');
 const dst=(await a.query("select public.beehive_next_scheduled_bell('weekly',null,'09:00',array[7],null,'2027-03-07T15:00:00Z') v")).rows[0].v;
 assert.equal(dst.toISOString(),'2027-03-14T13:00:00.000Z','DST retains Eastern wall time');
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 const schedule=(await a.query("insert into public.beehive_bell_schedules(title,body,kind,local_time,weekdays) values('Start break','Step away for a bit','weekly','14:30',array[1,2,3,4,5]) returning *")).rows[0];
 assert.equal(schedule.owner_id,owner);
 assert.ok(schedule.next_due_at);
 await a.query('commit');
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[other]);
 await a.query('set local role authenticated');
 assert.equal((await a.query('select id from public.beehive_bell_schedules where id=$1',[schedule.id])).rowCount,0,'Other owner cannot read');
 assert.equal((await a.query("update public.beehive_bell_schedules set title='Stolen' where id=$1 returning id",[schedule.id])).rowCount,0,'Other owner cannot edit');
 await a.query('rollback');
 await a.query("update public.beehive_bell_schedules set next_due_at=now()-interval '15 seconds' where id=$1",[schedule.id]);
 const claimed=(await a.query("select id,source,scheduled_for from public.beehive_claim_due_bells(20)")).rows;
 assert.equal(claimed.length,1);
 assert.equal(claimed[0].source,'system');
 assert.ok(claimed[0].scheduled_for);
 assert.equal((await a.query('select count(*)::int n from public.beehive_bell_outbox where schedule_id=$1',[schedule.id])).rows[0].n,1);
 assert.ok((await a.query('select next_due_at>now() future from public.beehive_bell_schedules where id=$1',[schedule.id])).rows[0].future);
 assert.equal((await a.query("select count(*)::int n from public.beehive_bell_outbox where schedule_id=$1",[schedule.id])).rows[0].n,1,'No duplicate from worker retry');
 await a.query("update public.beehive_bell_outbox set status='sent' where schedule_id=$1",[schedule.id]);
 // More than 5 minutes late means skip, do not dump old break-start dings.
 await a.query("update public.beehive_bell_schedules set next_due_at=now()-interval '6 minutes' where id=$1",[schedule.id]);
 await a.query('select * from public.beehive_claim_due_bells(20)');
 assert.equal((await a.query('select count(*)::int n from public.beehive_bell_outbox where schedule_id=$1',[schedule.id])).rows[0].n,1);
 assert.ok((await a.query('select next_due_at>now() future from public.beehive_bell_schedules where id=$1',[schedule.id])).rows[0].future);
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 await a.query('update public.beehive_bell_schedules set active=false where id=$1',[schedule.id]);
 assert.equal((await a.query('select next_due_at from public.beehive_bell_schedules where id=$1',[schedule.id])).rows[0].next_due_at,null);
 await a.query('rollback');
 console.log('PASS scheduled bells: calendar, DST, RLS isolation, one dispatch, skip stale, pause');


 // A Three Things reaction is explicit, independently editable, and part of
 // the same owner-scoped history row as the original action/status.
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 const suggestion=(await a.query(
  "insert into public.three_things(title,detail,category,difficulty) values('Inspect the tiny bureaucracy','Optional little experiment','curiosity','tiny') returning id,feedback,status"
 )).rows[0];
 assert.equal(suggestion.feedback,null,'No click is not the same as neutral');
 assert.equal(suggestion.status,'suggested');
 const pickId=suggestion.id;
 for(const reaction of ['positive','neutral','negative','positive']){
  const changed=(await a.query(
   "update public.three_things set feedback=$1 where id=$2 and status='suggested' returning id,feedback,status",
   [reaction,pickId]
  )).rows[0];
  assert.equal(changed.feedback,reaction);
  assert.equal(changed.status,'suggested','Reaction must not alter the action');
 }
 await a.query('savepoint invalid_feedback');
 await assert.rejects(a.query("update public.three_things set feedback='maybe' where id=$1",[pickId]),/three_things_feedback_check/);
 await a.query('rollback to savepoint invalid_feedback');
 await a.query('commit');
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[other]);
 await a.query('set local role authenticated');
 assert.equal((await a.query("select id from public.three_things where id=$1",[pickId])).rowCount,0,'Other owner cannot see reaction');
 assert.equal((await a.query("update public.three_things set feedback='negative' where id=$1 returning id",[pickId])).rowCount,0,'Other owner cannot change reaction');
 await a.query('rollback');
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 const history=(await a.query("select feedback,status from public.three_things where id=$1",[pickId])).rows[0];
 assert.equal(history.feedback,'positive','Reaction persists across requests');
 assert.equal(history.status,'suggested');
 // Existing action RPC only changes status; model that status transition here.
 await a.query("update public.three_things set status='cleared' where id=$1",[pickId]);
 const cleared=(await a.query("select feedback,status from public.three_things where id=$1",[pickId])).rows[0];
 assert.equal(cleared.status,'cleared');
 assert.equal(cleared.feedback,'positive','Clearing/regenerating preserves feedback history');
 await a.query('rollback');
 console.log('PASS Three Things reactions: explicit neutral, choices, RLS, history preservation');
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 const linkedTask=(await a.query("insert into public.tasks(owner_id,title,status,difficulty,reward_coins) values($1,'Linked Three Things task','open','tiny',2) returning id",[owner])).rows[0].id;
 const linkedPick=(await a.query("insert into public.three_things(owner_id,title,task_id) values($1,'Linked Three Things task',$2) returning id",[owner,linkedTask])).rows[0].id;
 await a.query("select public.three_things_act($1,'complete','Done')",[linkedPick]);
 assert.equal((await a.query("select status from public.tasks where id=$1",[linkedTask])).rows[0].status,'completed');
 assert.equal((await a.query("select count(*)::int n from public.tasks where title='Linked Three Things task'")).rows[0].n,1);
 assert.equal((await a.query("select count(*)::int n from public.reward_ledger where task_id=$1 and reason='task_completed'",[linkedTask])).rows[0].n,1);
 await a.query('savepoint repeat_linked');
 await assert.rejects(a.query("select public.three_things_act($1,'complete','Again')",[linkedPick]),/no longer active/);
 await a.query('rollback to savepoint repeat_linked');
 await a.query('rollback');
 console.log('PASS Three Things linked task completes existing record once');


 // A user message and Kae's reply share a transaction timestamp.
 // Insert the reply first to prove the snapshot supplies human-before-dragon order.
 await a.query('begin');
 await a.query("insert into public.mochi_messages(owner_id,role,content,created_at) values ($1,'mochi','Old reply','2026-11-06 08:00:00+00'),($1,'user','Old question','2026-11-06 08:00:00+00'),($1,'mochi','New reply','2026-11-07 11:00:00+00'),($1,'user','New question','2026-11-07 11:00:00+00'),($2,'user','Other owner','2026-11-07 11:01:00+00')",[owner,other]);
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 const snapshot=(await a.query('select public.mochi_context_snapshot() value')).rows[0].value;
 assert.deepEqual(snapshot.recent_messages.map(m=>[m.role,m.content]),[['user','Old question'],['mochi','Old reply'],['user','New question'],['mochi','New reply']]);
 assert.equal(snapshot.recent_messages[0].created_at,snapshot.recent_messages[1].created_at);
 assert.notEqual(snapshot.recent_messages[1].created_at,snapshot.recent_messages[2].created_at);
 await a.query('rollback');
 console.log('PASS ordered and time-stamped Kae history, including timestamp ties and owner separation');


 // Wordle explicit-save receipt is atomic, owner/date-scoped and replay-safe.
 assert.equal((await observer.query("select to_regprocedure('public.claim_daily_game(text)') is null retired,to_regprocedure('public.play_claims_today()') is null no_budget")).rows[0].retired,true);
 assert.equal((await observer.query("select to_regprocedure('public.play_claims_today()') is null retired")).rows[0].retired,true);
 const wordleOwner=randomUUID(),legacyOwner=randomUUID();
 await observer.query('insert into auth.users values ($1),($2)',[wordleOwner,legacyOwner]);
 await observer.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,2,'game_daily:wordle:2020-01-01')",[legacyOwner]);
 await observer.query("insert into public.wordle_latest_answer(owner_id,puzzle_date,answer) values ($1,'2020-01-01','STARE')",[legacyOwner]);
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[legacyOwner]);
 await a.query('set local role authenticated');
 assert.deepEqual((await a.query("select public.save_wordle_completion('2020-01-01','STARE') v")).rows[0].v,{saved:true,coins:0,credited:true});
 await a.query('commit');
 assert.equal((await observer.query("select count(*)::int n from public.reward_ledger where owner_id=$1",[legacyOwner])).rows[0].n,1);
 await a.query('begin');
 await a.query("select set_config('request.jwt.claim.sub',$1,true)",[wordleOwner]);
 await a.query('set local role authenticated');
 assert.deepEqual((await a.query("select public.save_wordle_completion('2020-01-01','QUIET') v")).rows[0].v,{saved:true,coins:2,credited:true});
 await b.query('begin');
 await b.query("select set_config('request.jwt.claim.sub',$1,true)",[wordleOwner]);
 await b.query('set local role authenticated');
 const concurrent=b.query("select public.save_wordle_completion('2020-01-01','ALERT') v");concurrent.catch(()=>{});
 await blocked(observer,b,a);await a.query('commit');
 assert.deepEqual((await concurrent).rows[0].v,{saved:true,coins:0,credited:true});await b.query('commit');
 assert.deepEqual((await observer.query("select reason,coins_delta from public.reward_ledger where owner_id=$1",[wordleOwner])).rows,[{reason:'wordle_completion:2020-01-01',coins_delta:2}]);
 console.log('PASS concurrent Wordle saves award two coins exactly once; historical manual claim preserved');

 // Eastern calendar days have 23/25 hours at DST changes, not UTC 24-hour windows.
 const rewardDst=(await observer.query("select extract(epoch from (('2027-03-15'::date::timestamp at time zone 'America/New_York') - ('2027-03-14'::date::timestamp at time zone 'America/New_York')))/3600 spring, extract(epoch from (('2027-11-08'::date::timestamp at time zone 'America/New_York') - ('2027-11-07'::date::timestamp at time zone 'America/New_York')))/3600 fall")).rows[0];
 assert.equal(Number(rewardDst.spring),23);
 assert.equal(Number(rewardDst.fall),25);
 console.log('PASS Eastern daily reset respects daylight-saving boundaries');


 // Exact retries must wait for the first transaction and return its original ID.
 const request=randomUUID(),payload={title:'Concurrent retry',difficulty:'tiny'};
 await a.query('begin');
 const first=await command(a,'task.create',payload,request);
 const retry=command(b,'task.create',payload,request);retry.catch(()=>{});
 await blocked(observer,b,a);await a.query('commit');
 const replay=await retry;
 assert.equal(replay.replayed,true);assert.equal(replay.result.id,first.result.id);
 assert.equal((await observer.query('select count(*)::int n from tasks where title=$1',[payload.title])).rows[0].n,1);
 console.log('PASS concurrent exact retry');

 // Both edits saw the same version: only the first may commit.
 const t=first.result;
 await a.query('begin');
 await command(a,'task.edit',{id:t.id,expected_updated_at:t.updated_at,patch:{title:'Winner'}});
 const stale=command(b,'task.edit',{id:t.id,expected_updated_at:t.updated_at,patch:{title:'Lost update'}});
 const rejected=assert.rejects(stale,/changed/);
 await blocked(observer,b,a);await a.query('commit');await rejected;
 console.log('PASS concurrent stale edit');

 // The actual browser wrapper holds the row while Bee waits; no double reward/successor.
 const recurring=(await command(a,'task.create',{title:'Concurrent completion',difficulty:'large',due_at:'2035-03-10T09:00:00-05:00',recurrence_rule:'daily'})).result;
 await a.query('begin');await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 await a.query('select public.complete_task_with_notes($1,$2)',[recurring.id,'Browser']);
 const completion=command(b,'task.complete',{id:recurring.id,expected_updated_at:recurring.updated_at});
 const conflict=assert.rejects(completion,/changed/);
 await blocked(observer,b,a);await a.query('commit');await conflict;
 assert.equal((await observer.query('select count(*)::int n from reward_ledger where task_id=$1',[recurring.id])).rows[0].n,1);
 assert.equal((await observer.query('select count(*)::int n from tasks where recurrence_series_id=$1',[recurring.recurrence_series_id])).rows[0].n,2);
 console.log('PASS browser/Bee completion race');
 // CSV import must reject a stale batch atomically after the competing
 // normal edit commits. The earlier add in the batch must be rolled back.
 const csvTask=(await command(a,'task.create',{title:'Spreadsheet concurrent edit',difficulty:'tiny'})).result;
 const earlierId='00000000-0000-4000-8000-000000000001';
 const csvPayload=[
  {id:earlierId,action:'add',expected_updated_at:null,patch:{title:'Should roll back',reward_coins:2}},
  {id:csvTask.id,action:'update',expected_updated_at:csvTask.updated_at,patch:{title:'Stale spreadsheet'}}
 ];
 await a.query('begin');
 await command(a,'task.edit',{id:csvTask.id,expected_updated_at:csvTask.updated_at,patch:{title:'Fresh edit'}});
 await b.query('begin');await b.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);await b.query('set local role authenticated');
 const csvReject=assert.rejects(b.query('select public.apply_task_csv($1,$2,$3::jsonb)',[owner,'tasks',JSON.stringify(csvPayload)]),/changed or no longer available/);
 await blocked(observer,b,a);await a.query('commit');await csvReject;await b.query('rollback');
 assert.equal((await observer.query('select count(*)::int n from tasks where id=$1',[earlierId])).rows[0].n,0);
 assert.equal((await observer.query('select title from tasks where id=$1',[csvTask.id])).rows[0].title,'Fresh edit');
 console.log('PASS concurrent spreadsheet batch rejects stale edit and rolls back additions');


 // A worker skips a cancellation's row lock and cannot claim after commit.
 const timer=(await command(a,'timer.create',{seconds:600,label:'Cancel race'})).result;
 await a.query("update beehive_timers set due_at=now()-interval '1 second' where id=$1",[timer.id]);
 await a.query('begin');await a.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await a.query('set local role authenticated');
 assert.equal((await a.query('select public.beehive_cancel_timer($1) cancelled',[timer.id])).rows[0].cancelled,true);
 assert.equal((await b.query('select * from public.beehive_claim_due_timers(20)')).rowCount,0);
 await a.query('commit');
 assert.equal((await b.query('select * from public.beehive_claim_due_timers(20)')).rowCount,0);
 console.log('PASS cancellation/worker claim race');

 // Reverse ordering: a worker has attempted delivery, so browser cancellation fails.
 const sending=(await command(a,'timer.create',{seconds:600,label:'Claim race'})).result;
 await a.query("update beehive_timers set due_at=now()-interval '1 second' where id=$1",[sending.id]);
 await a.query('begin');
 assert.equal((await a.query('select * from public.beehive_claim_due_timers(20)')).rowCount,1);
 await b.query('begin');await b.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
 await b.query('set local role authenticated');
 const cancel=b.query('select public.beehive_cancel_timer($1) cancelled',[sending.id]);cancel.catch(()=>{});
 await blocked(observer,b,a);await a.query('commit');
 assert.equal((await cancel).rows[0].cancelled,false);await b.query('commit');
 console.log('PASS worker claim/cancellation race');

 // Native PostgreSQL verifies that routine retention fails promptly on a
 // competing write, then prunes only old completed rows while preserving coins.
 const retainOwner=randomUUID(),retainSeries=randomUUID();
 await a.query('insert into auth.users values ($1)',[retainOwner]);
 const oldRoutine=(await a.query("insert into public.tasks(owner_id,title,status,recurrence_rule,recurrence_series_id,due_at,completed_at,updated_at,reward_coins) values($1,'Routine','completed','daily',$2,now()-interval '30 days',now()-interval '30 days',now()-interval '30 days',2) returning id",[retainOwner,retainSeries])).rows[0].id;
 const currentRoutine=(await a.query("insert into public.tasks(owner_id,title,status,recurrence_rule,recurrence_series_id,due_at,completed_at,updated_at,reward_coins) values($1,'Routine','completed','daily',$2,now()-interval '1 day',now()-interval '1 day',now()-interval '1 day',2) returning id",[retainOwner,retainSeries])).rows[0].id;
 await a.query("insert into public.reward_ledger(owner_id,task_id,coins_delta,reason) values($1,$2,2,'task_completed'),($1,$3,2,'task_completed')",[retainOwner,oldRoutine,currentRoutine]);
 const retainPolicy=JSON.stringify({[retainSeries]:['Routine']});
 const retain=(client,dry)=>client.query('select bee.prune_routine_recurring_history($1,$2,$3) v',[retainOwner,retainPolicy,dry]).then(r=>r.rows[0].v);
 assert.equal((await retain(a,true)).eligible,1);
 await a.query('begin');
 await a.query('update public.tasks set completion_notes=$1 where id=$2',['Competing edit',oldRoutine]);
 await assert.rejects(()=>retain(b,false),/could not obtain lock/);
 await a.query('rollback');
 const retained=await retain(b,false);
 assert.equal(retained.removed,1);
 assert.deepEqual(retained.ledger_before,retained.ledger_after);
 assert.deepEqual(retained.ledger_after,{entries:2,earned:4,spent:0});
 assert.deepEqual((await a.query('select retired_task_id,task_id,coins_delta from public.reward_ledger where owner_id=$1 and retired_task_id is not null',[retainOwner])).rows,[{retired_task_id:oldRoutine,task_id:null,coins_delta:2}]);
 assert.equal((await a.query('select count(*)::int n from public.tasks where owner_id=$1',[retainOwner])).rows[0].n,1);
 assert.equal((await retain(a,false)).removed,0);
 console.log('PASS routine retention lock contention, currency provenance and idempotency');

 await testNonogramNative(a,b,observer,blocked);
 await testPixelPaintNative(a,b,observer,blocked);
 console.log('All native concurrency checks passed.');
 if(process.env.BEE_TEST_REST==='yes')await testRest(observer,url.toString(),owner,other);
}finally{
 // Closing sessions rolls back any unfinished transaction before dropping our database.
 await Promise.allSettled(clients.map(c=>c.end()));
 try{if(created)await admin.query(`drop database ${name} with (force)`);}
 finally{
  for(const role of roles.reverse())await admin.query(`drop role ${role}`);
  await admin.end();
 }
}
