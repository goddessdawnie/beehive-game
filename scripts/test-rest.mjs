// Integration against a disposable local PostgREST instance only.
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {testNonogramRest} from './test-nonogram-native.mjs';
const exec=promisify(execFile);
export async function testRest(db,url,owner,other){
 const container='bee-rest-'+randomUUID();
 const role='bee_auth_'+randomUUID().replaceAll('-','');
 const secret=randomUUID()+randomUUID(),password=randomUUID();
 const connection=new URL(url);connection.username=role;connection.password=password;
 const token=sub=>{
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const data=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub,role:'authenticated',exp:Math.floor(Date.now()/1000)+300});
  return data+'.'+createHmac('sha256',secret).update(data).digest('base64url');
 };
 const request=async(path,sub,body,headers={})=>{
  const r=await fetch('http://127.0.0.1:3001/'+path,{method:body?'POST':'GET',headers:{...(sub?{Authorization:'Bearer '+token(sub)}:{}),'Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(5000)});
  return {status:r.status,data:await r.json()};
 };
 await db.query(`create role ${role} login noinherit password '${password}'`);
 try{
  await db.query(`grant authenticated,anon to ${role}`);
  await exec('docker',['run','--rm','-d','--name',container,'--network','host',
   '-e','PGRST_DB_URI='+connection.toString(),'-e','PGRST_DB_SCHEMAS=public',
   '-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_JWT_SECRET='+secret,
   '-e','PGRST_SERVER_HOST=127.0.0.1','-e','PGRST_SERVER_PORT=3001','postgrest/postgrest:v12.2.3']);
  let ready=false;
  for(let i=0;i<60;i++){
   try{const r=await request('',null);if(r.status===200){ready=true;break;}}catch{}
   await delay(250);
  }
  assert.ok(ready,'Local REST server ready');
  const id=randomUUID();
  const task=(await db.query("select bee.command($1,$2,'task.create',$3) value",[owner,id,{title:'HTTP completion',difficulty:'tiny'}])).rows[0].value.result;
  assert.deepEqual((await request('tasks?id=eq.'+task.id,other)).data,[]);
  const anon=await request('tasks?id=eq.'+task.id,null);assert.ok([401,403].includes(anon.status));
  const denied=await request('rpc/complete_task_with_notes',other,{p_task_id:task.id,p_notes:'Wrong owner'});assert.ok(denied.status>=400);
  const completed=await request('rpc/complete_task_with_notes',owner,{p_task_id:task.id,p_notes:'HTTP verified'});
  assert.equal(completed.status,200,JSON.stringify(completed.data));
  assert.equal(completed.data.status,'completed');
  assert.equal((await db.query('select count(*)::int n from reward_ledger where task_id=$1',[task.id])).rows[0].n,1);
  const undo=await request('rpc/set_task_status',owner,{p_task_id:task.id,p_status:'open'});assert.equal(undo.status,200);
  assert.equal((await db.query('select count(*)::int n from reward_ledger where task_id=$1',[task.id])).rows[0].n,0);
  await db.query("select bee.command($1,$2,'game.set',$3)",[owner,randomUUID(),{game_key:'wordle',enabled:false}]);
  assert.equal((await request('beehive_games?game_key=eq.wordle',owner)).data[0].enabled,false);
  assert.deepEqual((await request('beehive_games',other)).data,[]);
  const hidden=await request('requests',owner,undefined,{'Accept-Profile':'bee'});assert.ok(hidden.status>=400);
  const worker=await request('rpc/beehive_claim_due_timers',owner,{p_limit:20});assert.ok(worker.status>=400);
  // Prior overlap test leaves its synthetic timer sending. Finish only that fixture row.
  await db.query("update beehive_timers set status='sent' where owner_id=$1 and status='sending'",[owner]);
  const started=await request('rpc/beehive_start_timer',owner,{p_seconds:600,p_label:'HTTP timer'});assert.equal(started.status,200,JSON.stringify(started.data));
  const timer=(await db.query("select id from beehive_timers where owner_id=$1 and status='pending'",[owner])).rows[0];
  assert.equal((await request('rpc/beehive_cancel_timer',owner,{p_id:timer.id})).data,true);
  console.log('PASS authenticated HTTP task completion/undo, rewards, timer start/cancel, game reads and access boundaries');
  // Verify named-argument dispatch for both the older browser RPC and
  // the quoted purchase RPC; no cached client may pay a changed price.
  const vaultOwner=randomUUID();
  await db.query('insert into auth.users values($1)',[vaultOwner]);
  await db.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[vaultOwner]);
  await db.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,50,'HTTP vault fixture')",[vaultOwner]);
  const args={p_action:'buy',p_level_id:'vault-001',p_moves:null};
  const status=await request('rpc/gem_vault',vaultOwner,{p_action:'status',p_level_id:null,p_moves:null});
  assert.equal(status.status,200,JSON.stringify(status.data));assert.equal(status.data.coin_cost,50);assert.equal(status.data.balance,50);
  for(const body of [args,{...args,p_expected_cost:5}]){
   const stale=await request('rpc/gem_vault',vaultOwner,body);
   assert.ok(stale.status>=400);assert.match(stale.data.message,/Coin price changed/);
  }
  const paid=await request('rpc/gem_vault',vaultOwner,{...args,p_expected_cost:50});
  assert.equal(paid.status,200,JSON.stringify(paid.data));assert.equal(paid.data.charged,true);assert.equal(paid.data.balance,0);
  const retry=await request('rpc/gem_vault',vaultOwner,args);
  assert.equal(retry.status,200,JSON.stringify(retry.data));assert.equal(retry.data.charged,false);
  const anonBuy=await request('rpc/gem_vault',null,{...args,p_expected_cost:50});assert.ok(anonBuy.status>=400);
  assert.deepEqual((await db.query("select coins_delta from public.reward_ledger where owner_id=$1 and reason='gem_vault_space:vault-001'",[vaultOwner])).rows,[{coins_delta:-50}]);
  console.log('PASS HTTP quoted Vault purchase, stale-price rejection, retry and owner access');
  // New named argument must resolve unambiguously and remain owner-bound.
  const {candidate}=await import('../js/gem-vault-generator.js');
  const choiceId=randomUUID(),level='draw-'+choiceId,board=candidate(2473196986,'Diabolical',2);
  await db.query("insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values($1,$2,'Diabolical',2473196986,2,$3::jsonb)",[level,vaultOwner,JSON.stringify(board)]);
  for(let i=0;i<7;i++)await db.query("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,$2,'tiny',2)",[vaultOwner,'HTTP task choice '+i]);
  const drawn=await request('rpc/gem_vault_draw_with_tasks',vaultOwner,{p_id:choiceId,p_grade:'Diabolical',p_attempt:null,p_moves:null,p_location:'Florence'});
  assert.equal(drawn.status,200,JSON.stringify(drawn.data));assert.equal(drawn.data.task_offers.length,6);
  await db.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,10,'HTTP reroll fixture')",[vaultOwner]);
  const rerollArgs={p_action:'reroll',p_level_id:level,p_moves:null,p_expected_cost:10,p_offer_slot:null,p_menu_version:0,p_reroll_request:randomUUID()};
  const rerollResult=await request('rpc/gem_vault',vaultOwner,rerollArgs);
  assert.equal(rerollResult.status,200,JSON.stringify(rerollResult.data));assert.equal(rerollResult.data.reroll_charged,true);assert.equal(rerollResult.data.menu_version,1);
  const rerollRetry=await request('rpc/gem_vault',vaultOwner,rerollArgs);
  assert.equal(rerollRetry.status,200,JSON.stringify(rerollRetry.data));assert.equal(rerollRetry.data.reroll_charged,false);
  const oldClient=await request('rpc/gem_vault',vaultOwner,{p_action:'task1',p_level_id:level,p_moves:null});assert.ok(oldClient.status>=400);assert.match(oldClient.data.message,/Task menu changed/);
  const picked={p_action:'task1',p_level_id:level,p_moves:null,p_expected_cost:null,p_offer_slot:4,p_menu_version:1,p_reroll_request:null};
  const wrongGroup=await request('rpc/gem_vault',vaultOwner,{...picked,p_offer_slot:5});assert.ok(wrongGroup.status>=400);
  const wrongOwner=await request('rpc/gem_vault',other,picked);assert.ok(wrongOwner.status>=400);
  const pickedResult=await request('rpc/gem_vault',vaultOwner,picked);
  assert.equal(pickedResult.status,200,JSON.stringify(pickedResult.data));assert.equal(pickedResult.data.task_redeemed,true);
  const pickedRetry=await request('rpc/gem_vault',vaultOwner,{...picked,p_offer_slot:3});
  assert.equal(pickedRetry.status,200,JSON.stringify(pickedRetry.data));assert.equal(pickedRetry.data.task_redeemed,false);
  assert.deepEqual((await db.query("select slot from bee.play_task_offers where instance_id=$1 and completed_task_id is not null",[level])).rows,[{slot:4}]);
  console.log('PASS HTTP selected task slot, benefit group validation, owner scope and retry');

  await testNonogramRest(db,request);
 }finally{
  await exec('docker',['rm','-f',container]).catch(()=>{});
  await db.query(`drop role ${role}`);
 }
}
