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
