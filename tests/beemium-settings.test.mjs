import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {shuffledDraws} from '../js/cryptogram.js';
import {vaultTaskChoices} from '../js/gem-vault-ui.js';

test('adjusted quest decks preserve 100 cards; size-specific vault slots are disjoint',()=>{
 for(const percent of [0,12,15,100]){
  const cards=shuffledDraws(42,percent);
  assert.equal(cards.length,100);assert.equal(cards.filter(k=>k==='task').length,percent);
 }
 const offers=Array.from({length:16},(_,i)=>({slot:i+1,title:'task '+(i+1),difficulty:'tiny'}));
 for(let n=1;n<=8;n++){
  const a=vaultTaskChoices(offers,'Nefarious',0,2*n),b=vaultTaskChoices(offers,'Nefarious',1,2*n);
  assert.equal(a.length,n);assert.equal(b.length,n);
  assert.equal(new Set([...a,...b].map(x=>x.slot)).size,2*n);
  assert.equal(vaultTaskChoices(offers,'Tricky',0,n).length,n);
 }
 assert.deepEqual(vaultTaskChoices(offers,'Nefarious',0,6).map(x=>x.slot),[1,3,4]);
 assert.deepEqual(vaultTaskChoices(offers,'Nefarious',1,6).map(x=>x.slot),[2,5,6]);
});

test('one private settings row changes live quotes, new menu size, weights and generation; old rerolls replay without debit',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(s,p=[])=> (await db.query(s,p)).rows;
 const value=async(s,p=[])=> (await q(s,p))[0].v;
 const call=async(s,p=[])=>{await db.exec('set role authenticated');try{return await value(s,p);}finally{await db.exec('reset role');}};
 try{
  await initializeFixture(db,owner,other);
  await q("update public.pet_state set care_points=0 where owner_id=$1",[owner]);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,500,'fixture')",[owner]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) select $1,'task '||i,'tiny',2 from generate_series(1,16)i",[owner]);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  assert.deepEqual(await call('select public.beemium_policy() v'),{skip_cost:50,reroll_cost:10,generated_percent:30,menu_size:3,overdue_weight:3,anytime_weight:1.5,quote_quest_percent:12});
  for(const role of ['anon','authenticated','service_role']){
   assert.equal(await value("select has_table_privilege($1,'bee.beemium_settings','UPDATE') v",[role]),false);
  }
  await assert.rejects(q('update bee.beemium_settings set menu_size=9'),/check constraint/);
  const id='hint:'+randomUUID(),id2='possibility:'+randomUUID(),rid=randomUUID();
  const assist=(action,instance,cost=null,version=null,reroll=null)=>call("select public.kaedoku_assistance($1,$2,'Anywhere',null,$3,$4,$5) v",[action,instance,cost,version,reroll]);
  const first=await assist('prepare',id);assert.equal(first.task_offers.length,3);
  const reroll=await assist('reroll',id,10,first.menu_version,rid);assert.ok(reroll.reroll_charged);
  await q('update bee.beemium_settings set skip_cost=61,reroll_cost=7,menu_size=5,generated_percent=0,overdue_weight=4,anytime_weight=2,quote_quest_percent=15');
  const policy=await call('select public.beemium_policy() v');assert.equal(policy.quote_quest_percent,15);
  const old=await assist('prepare',id);assert.equal(old.task_offers.length,3);assert.equal(old.coin_cost,61);assert.equal(old.reroll_cost,7);
  const replay=await assist('reroll',id,10,first.menu_version,rid);assert.equal(replay.reroll_charged,false);assert.equal(replay.balance,reroll.balance);
  await assert.rejects(assist('buy',id,50),/Coin price changed/);
  assert.ok((await assist('buy',id,61)).charged);
  const next=await assist('prepare',id2);assert.equal(next.task_offers.length,5);assert.equal(next.coin_cost,61);
  assert.deepEqual(await value("select bee.task_pull_slots('mixed',ARRAY[1,2,3]) v"),[]);
  assert.deepEqual(await value("select bee.task_pull_slots('generated',ARRAY[1,2,3]) v"),[1,2,3]);
  await q('update bee.beemium_settings set generated_percent=100');
  assert.deepEqual(await value("select bee.task_pull_slots('mixed',ARRAY[1,2,3]) v"),[1,2,3]);
  assert.equal(await value("select bee.play_task_boost_weight('task',now()-interval '1 day',null,now()) v"),4);
  assert.equal(await value("select bee.play_task_boost_weight('task',null,null,now()) v"),2);
  const ng=await call("select public.nonogram('prepare',null,'Anywhere',null,null,null,null,null) v");
  const pending=await call("select public.nonogram('prepare',$1,'Anywhere',null,null,null,null,null) v",[ng.instance_id]);
  assert.equal(pending.task_offers.length,5);assert.equal(pending.coin_cost,61);assert.equal(pending.reroll_cost,7);
 }finally{await db.close();}
});
