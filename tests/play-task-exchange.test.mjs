import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {candidate} from '../js/gem-vault-generator.js';
import {playTaskOffers} from '../js/play-task-exchange.js';

test('shared browser parser validates arbitrary game slots and rejects duplicate or malformed cached offers',()=>{
 const good={slot:3,title:'Wash dishes',difficulty:'medium'};
 assert.deepEqual(playTaskOffers([null,good,{...good,title:'Duplicate'},{slot:1,title:'',difficulty:'tiny'},{slot:2,title:'Large',difficulty:'large'},{slot:16,title:'Sweep',difficulty:'tiny'}]),[good,{slot:16,title:'Sweep',difficulty:'tiny'}]);
 assert.deepEqual(playTaskOffers([good],2),[]);
});

test('shared exchange migration preserves issued offers, redeemed slots, empty selection and the existing RPC contract',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID(),id='draw-'+randomUUID(),empty='draw-'+randomUUID();
 const seed=2473196986,attempt=2,board=candidate(seed,'Diabolical',attempt);
 const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 let before,ledger,receipts;
 try{
  await initializeFixture(db,owner,other,{beforeMigration:async(_,path)=>{
   if(!path.endsWith('_play_task_exchange.sql'))return;
   await q('update public.pet_state set care_points=0 where owner_id=$1',[owner]);
   for(const vault of [id,empty])await q("insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board,task_location_pref) values($1,$2,'Diabolical',$3,$4,$5::jsonb,'Florence')",[vault,owner,seed,attempt,JSON.stringify(board)]);
   for(const [slot,title] of [[1,'Brush teeth'],[2,'Wash the dishes']]){
    const [{id:task}]=await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,$2,'tiny',2) returning id",[owner,title]);
    await q("insert into bee.gem_vault_task_offers(owner_id,level_id,slot,source,source_id,title,difficulty) values($1,$2,$3,'task',$4,$5,'tiny')",[owner,id,slot,task,title]);
   }
   await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
   assert.equal((await q("select public.gem_vault('task1',$1,null) v",[id]))[0].v.task_redeemed,true);
   await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
   before=await q('select * from bee.gem_vault_task_offers order by slot');
   ledger=await q('select * from public.reward_ledger order by id');
   receipts=await q('select * from bee.gem_vault_receipts order by level_id');
  }});
  const after=await q('select owner_id,instance_id level_id,slot,source,source_id,title,difficulty,offered_at,completed_task_id from bee.play_task_offers order by slot');
  assert.deepEqual(after,before);
  assert.deepEqual(await q('select * from public.reward_ledger order by id'),ledger);
  assert.deepEqual(await q('select * from bee.gem_vault_receipts order by level_id'),receipts);
  assert.equal((await q("select count(*)::int n from bee.play_task_batches where game_key='gem-vault' and location_pref='Florence'"))[0].n,2);
  await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const status=async()=> (await q("select public.gem_vault('status',$1,null) v",[id]))[0].v;
  assert.deepEqual((await status()).task_offers.map(x=>x.title),before.map(x=>x.title));
  assert.deepEqual((await status()).boosted,[id]);
  const noReroll=(await q("select public.gem_vault_draw_with_tasks($1,'Diabolical',null,null,'Williamsburg') v",[empty.slice(5)]))[0].v;
  assert.deepEqual(noReroll.task_offers,[]);
  const task2=(await q("select public.gem_vault('task2',$1,null) v",[id]))[0].v;
  assert.equal(task2.task_redeemed,true);assert.equal(task2.balance,4);assert.deepEqual(task2.second_boosted,[id]);
  assert.equal((await q("select public.gem_vault('task2',$1,null) v",[id]))[0].v.task_redeemed,false);
  await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
  for(const role of ['authenticated','anon','service_role']){
   const [{offers,batches,redeem,reserve,spend}]=await q("select has_table_privilege($1,'bee.play_task_offers','select') offers,has_table_privilege($1,'bee.play_task_batches','select') batches,has_function_privilege($1,'bee.play_task_redeem(uuid,text,text,integer)','execute') redeem,has_function_privilege($1,'bee.play_task_reserve(uuid,text,text,text,integer)','execute') reserve,has_function_privilege($1,'bee.play_spend_coins(uuid,integer,text)','execute') spend",[role]);
   assert.deepEqual([offers,batches,redeem,reserve,spend],[false,false,false,false,false]);
  }
 }finally{await db.close();}
});

test('generic games reserve independently of vaults, share one task redemption and roll back benefits atomically',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 try{
  await initializeFixture(db,owner,other);
  await q('update public.pet_state set care_points=0 where owner_id=$1',[owner]);
  const [{id:task}]=await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,'Brush teeth','tiny',2) returning id",[owner]);
  const reserve=(game,instance,location='Florence',count=1)=>q('select bee.play_task_reserve($1,$2,$3,$4,$5) v',[owner,game,instance,location,count]).then(x=>x[0].v);
  const redeem=(game,instance)=>q('select bee.play_task_redeem($1,$2,$3,1) v',[owner,game,instance]).then(x=>x[0].v);
  assert.deepEqual(await reserve('game-a','same-id'),[{slot:1,title:'Brush teeth',difficulty:'tiny'}]);
  assert.deepEqual(await reserve('game-b','same-id'),[{slot:1,title:'Brush teeth',difficulty:'tiny'}]);
  assert.deepEqual(await reserve('game-a','same-id','Williamsburg',2),[{slot:1,title:'Brush teeth',difficulty:'tiny'}]);
  assert.deepEqual((await q("select bee.play_task_offers_for($1,'game-a','same-id') v",[other]))[0].v,[]);
  await assert.rejects(q("select bee.play_task_redeem($1,'game-a','same-id',1)",[other]),/No task/);
  await db.exec('begin');
  assert.equal(await redeem('game-a','same-id'),task);
  await db.exec('rollback');
  assert.equal((await q('select status from public.tasks where id=$1',[task]))[0].status,'open');
  assert.equal(await redeem('game-a','same-id'),task);
  assert.equal(await redeem('game-a','same-id'),task);
  await assert.rejects(redeem('game-b','same-id'),/no longer available/);
  assert.deepEqual(await reserve('game-c','new'),[]);
  assert.equal((await q('select coins_delta from public.reward_ledger where task_id=$1',[task]))[0].coins_delta,2);
  await assert.rejects(q("select bee.play_spend_coins($1,5,'test_game_boost')",[owner]),/Not enough coins/);
  await db.exec('begin');await q("select bee.play_spend_coins($1,2,'test_game_boost')",[owner]);await db.exec('rollback');
  assert.equal((await q('select bee.play_coin_balance($1) balance',[owner]))[0].balance,2);
  await q("select bee.play_spend_coins($1,2,'test_game_boost')",[owner]);
  assert.equal((await q('select bee.play_coin_balance($1) balance',[owner]))[0].balance,0);
 }finally{await db.close();}
});

test('common candidate pool preserves different boost and cryptogram policies',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 try{
  await initializeFixture(db,owner,other);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,'Undated task','tiny',2)",[owner]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,due_at,task_location) values($1,'Due Florence task','tiny',2,now(),'Florence bedroom'),($1,'Wrong property','tiny',2,now(),'Williamsburg')",[owner]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,planned_on) values($1,'Future task','tiny',2,'2099-01-01')",[owner]);
  await q("insert into public.activity_catalog(owner_id,title,category,property,suggested_difficulty) values($1,'Neutral tiny chore','cleaning','Both','tiny'),($1,'Florence medium chore','cleaning','Florence','medium'),($1,'Williamsburg chore','cleaning','Williamsburg','tiny'),($1,'Undated task','cleaning','Both','tiny'),($1,'Future task','cleaning','Both','tiny')",[owner]);
  const get=(policy,place)=>q('select title,source from bee.play_task_candidates($1,$2,$3) order by title',[owner,place,policy]);
  assert.deepEqual((await get('boost','Florence')).map(x=>x.title),['Due Florence task','Florence medium chore','Neutral tiny chore','Undated task']);
  assert.deepEqual((await get('cryptogram','Anywhere')).map(x=>x.title),['Neutral tiny chore','Undated task']);
  assert.deepEqual((await get('boost','Williamsburg')).map(x=>x.title),['Neutral tiny chore','Undated task','Williamsburg chore','Wrong property']);
  assert.equal((await q("select public.cryptogram_reserve($1,$2,123,'task') v",[owner,randomUUID()]))[0].v.title,'Undated task');
  assert.equal((await q("select public.cryptogram_reserve($1,$2,123,'task') v",[owner,randomUUID()]))[0].v.title,'Neutral tiny chore');
 }finally{await db.close();}
});

test('price migration preserves a previously purchased five-coin slot and requires a current quote for new purchases',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 let receipt,ledger;
 try{
  await initializeFixture(db,owner,other,{beforeMigration:async(_,path)=>{
   if(!path.endsWith('_gem_vault_quoted_price.sql'))return;
   await q('update public.pet_state set care_points=0 where owner_id=$1',[owner]);
   await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,55,'fixture')",[owner]);
   await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
   const old=(await q("select public.gem_vault('buy','vault-001',null) v"))[0].v;
   assert.equal(old.balance,50);assert.equal(old.charged,true);
   await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
   ledger=await q('select * from public.reward_ledger order by id');
   receipt=await q('select * from bee.gem_vault_receipts');
  }});
  assert.deepEqual(await q('select * from public.reward_ledger order by id'),ledger);
  assert.deepEqual(await q('select * from bee.gem_vault_receipts'),receipt);
  await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const retry=(await q("select public.gem_vault('buy','vault-001',null) v"))[0].v;
  assert.equal(retry.balance,50);assert.equal(retry.charged,false);assert.equal(retry.coin_cost,50);
  await assert.rejects(q("select public.gem_vault('buy','vault-002',null)"),/Coin price changed/);
  await assert.rejects(q("select public.gem_vault('buy','vault-002',null,5)"),/Coin price changed/);
  const paid=(await q("select public.gem_vault('buy','vault-002',null,50) v"))[0].v;
  assert.equal(paid.balance,0);assert.equal(paid.charged,true);
  await db.exec('reset role');
  assert.deepEqual((await q("select coins_delta from public.reward_ledger where owner_id=$1 and reason like 'gem_vault_space:%' order by coins_delta",[owner])).map(x=>x.coins_delta),[-50,-5]);
  for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_function_privilege($1,'bee.play_spend_coins(uuid,integer,text,integer)','execute') v",[role]))[0].v,false);
 }finally{await db.close();}
});

test('three-choice menu reserves separate high-grade benefit groups; stale selections and retries are safe',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID(),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 const {vaultTaskChoices}=await import('../js/gem-vault-ui.js');
 try{
  await initializeFixture(db,owner,other);
  await q('update public.pet_state set care_points=0 where owner_id=$1',[owner]);
  const ids=[randomUUID(),randomUUID()].map(x=>'draw-'+x);
  const seed=2473196986,attempt=2;
  for(const [i,grade] of ['Diabolical','Tricky'].entries()){
   const board=candidate(seed,grade,attempt);
   await q('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values ($1,$2,$3,$4,$5,$6::jsonb)',[ids[i],owner,grade,seed,attempt,JSON.stringify(board)]);
  }
  for(let i=1;i<=7;i++)await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,$2,'tiny',2)",[owner,'Eligible task '+i]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) values($1,'Wrong property','tiny',2,'Williamsburg')", [owner]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,'Too big','large',8),($2,'Other owner','tiny',2)",[owner,other]);
  await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const draw=(i,grade,loc='Florence')=>q('select public.gem_vault_draw_with_tasks($1,$2,null,null,$3) v',[ids[i].slice(5),grade,loc]).then(r=>r[0].v);
  const call=(action,id,slot)=>q('select public.gem_vault($1,$2,null,null,$3,0,null) v',[action,id,slot]).then(r=>r[0].v);
  const high=(await draw(0,'Diabolical')).task_offers;
  assert.equal(high.length,6);assert.equal(new Set(high.map(o=>o.title)).size,6);
  assert.ok(high.every(o=>o.title.startsWith('Eligible task ')));
  assert.deepEqual(vaultTaskChoices(high,'Diabolical',0).map(o=>o.slot),[1,3,4]);
  assert.deepEqual(vaultTaskChoices(high,'Diabolical',1).map(o=>o.slot),[2,5,6]);
  assert.deepEqual((await draw(0,'Diabolical','Williamsburg')).task_offers,high);
  const low=(await draw(1,'Tricky')).task_offers;
  assert.equal(low.length,3);assert.deepEqual(vaultTaskChoices(low,'Tricky',0).map(o=>o.slot),[1,2,3]);
  assert.deepEqual(vaultTaskChoices(high.slice(0,2),'Diabolical',0).map(o=>o.slot),[1],'legacy high grade');
  assert.deepEqual(vaultTaskChoices(high.slice(0,2),'Diabolical',1).map(o=>o.slot),[2],'legacy second');
  await assert.rejects(call('task2',ids[0],5),/requires Diabolical or Nefarious and the first purchase/);
  await assert.rejects(call('task1',ids[0],2),/not offered for this extra compartment/);
  await assert.rejects(call('task1',ids[0],6),/not offered for this extra compartment/);
  const stale=high.find(o=>o.slot===3);
  await q("update public.tasks set title='Changed task' where owner_id=$1 and title=$2",[owner,stale.title]);
  await assert.rejects(call('task1',ids[0],3),/no longer available/);
  const chosen=high.find(o=>o.slot===4);
  const first=await call('task1',ids[0],4);
  assert.equal(first.task_redeemed,true);assert.equal(first.charged,false);
  assert.equal(first.balance,2);assert.deepEqual(first.boosted,[ids[0]]);
  const retry=await call('task1',ids[0],1);
  assert.equal(retry.task_redeemed,false);assert.equal(retry.balance,2);
  await assert.rejects(call('task2',ids[0],4),/not offered for this extra compartment/);
  const second=await call('task2',ids[0],5);
  assert.equal(second.task_redeemed,true);assert.equal(second.balance,4);
  assert.deepEqual(second.second_boosted,[ids[0]]);
  assert.equal((await call('task2',ids[0],6)).task_redeemed,false);
  const complete=await q("select title from public.tasks where owner_id=$1 and status='completed' order by title",[owner]);
  assert.deepEqual(complete.map(x=>x.title),[chosen.title,high.find(o=>o.slot===5).title].sort());
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await assert.rejects(call('task1',ids[0],4),/Unknown vault/);
  await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
  assert.deepEqual((await q('select coins_delta from public.reward_ledger where owner_id=$1',[owner])).map(x=>x.coins_delta),[2,2]);
 }finally{await db.close();}
});

test('paid reroll replaces only pending group, uses fixed quote/version and durable request token, no fresh means no debit',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID(),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 try{
  await initializeFixture(db,owner,other);
  await q('update public.pet_state set care_points=0 where owner_id=$1',[owner]);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,30,'fixture')",[owner]);
  const seed=2473196986,attempt=2,grade='Diabolical',board=candidate(seed,grade,attempt),id='draw-'+randomUUID();
  for(let i=1;i<=6;i++)await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,$2,'tiny',2)",[owner,'Menu candidate '+i]);
  await q("insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values($1,$2,$3,$4,$5,$6::jsonb)",[id,owner,grade,seed,attempt,JSON.stringify(board)]);
  const call=(action,slot=null,version=null,price=null,request=null)=>q('select public.gem_vault($1,$2,null,$3,$4,$5,$6) v',[action,id,price,slot,version,request]).then(r=>r[0].v);
  const draw=()=>q("select public.gem_vault_draw_with_tasks($1,'Diabolical',null,null,'Florence') v",[id.slice(5)]).then(r=>r[0].v);
  await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const original=(await draw()).task_offers,token=randomUUID();
  assert.equal(original.length,6);
  await assert.rejects(call('reroll',null,0,10,token),/No new eligible tasks/);
  assert.equal((await call('status')).balance,30);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) values($1,'Wrong property','tiny',2,'Williamsburg'),($1,'Fresh candidate','tiny',2,'Florence')",[owner]);
  await assert.rejects(call('reroll',null,0,5,token),/Coin price changed/);
  assert.equal((await call('status')).balance,30);
  const rerolled=await call('reroll',null,0,10,token);
  assert.equal(rerolled.reroll_charged,true);assert.equal(rerolled.balance,20);assert.equal(rerolled.menu_version,1);
  assert.equal(rerolled.task_offers.length,6);
  assert.ok(rerolled.task_offers.some(o=>o.title==='Fresh candidate'&&[1,3,4].includes(o.slot)));
  assert.deepEqual(rerolled.task_offers.filter(o=>[2,5,6].includes(o.slot)),original.filter(o=>[2,5,6].includes(o.slot)));
  assert.equal((await call('reroll',null,0,10,token)).reroll_charged,false);
  await assert.rejects(call('reroll',null,0,10,randomUUID()),/Task menu changed/);
  await assert.rejects(q("select public.gem_vault('task1',$1,null)",[id]),/Task menu changed/);
  await assert.rejects(call('task1',3,0),/Task menu changed/);
  assert.equal((await call('task1',1,1)).task_redeemed,true);
  const saved=await call('status');
  assert.equal(saved.balance,22);assert.deepEqual(saved.boosted,[id]);
  const otherMenu=await call('reroll',null,1,10,randomUUID());
  assert.equal(otherMenu.reroll_charged,true);assert.equal(otherMenu.menu_version,2);
  assert.deepEqual(otherMenu.task_offers.filter(o=>[1,3,4].includes(o.slot)),saved.task_offers.filter(o=>[1,3,4].includes(o.slot)));
  await assert.rejects(call('task2',2,1),/Task menu changed/);
  assert.equal((await call('task2',2,2)).task_redeemed,true);
  await assert.rejects(call('reroll',null,2,10,randomUUID()),/No extra compartment remains/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await assert.rejects(call('reroll',null,2,10,token),/Unknown vault/);
  await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
  assert.equal((await q("select count(*)::int n from public.reward_ledger where owner_id=$1 and reason like 'play_task_reroll:%'",[owner]))[0].n,2);
  assert.deepEqual((await q("select slot from bee.play_task_offers where owner_id=$1 and instance_id=$2 and completed_task_id is not null order by slot",[owner,id])).map(x=>x.slot),[1,2]);
  for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_function_privilege($1,'bee.play_task_reroll(uuid,text,text,integer[],uuid,integer,integer)','execute') v",[role]))[0].v,false);
 }finally{await db.close();}
});
