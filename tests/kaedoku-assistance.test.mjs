import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {teachingHint,applyTeachingHint} from '../js/kaedoku-logic.js';
import {puzzleBank,puzzleGrades} from '../js/kaedoku-puzzles.js';
import {solve,isSolved} from '../js/kaedoku.js';

test('Visual proofs are sound, preview is non-mutating, and contradictions teach',()=>{
 const kinds=new Set();
 for(const n of [5,7,9]){
  for(let j=0;j<puzzleBank[n].length;j+=3){
   const regions=[...puzzleBank[n][j]].map(Number),solution=new Set(solve(n,regions)[0]);
   let marks=Array(n*n).fill(0);
   for(let k=0;k<n*n*2&&!isSolved(n,regions,marks.flatMap((m,i)=>m===2?[i]:[]));k++){
    const snapshot=marks.slice(),hint=teachingHint(n,regions,marks);assert.ok(hint);
    assert.deepEqual(marks,snapshot);kinds.add(hint.kind);
    assert.ok(hint.focus.every(i=>i>=0&&i<n*n));assert.ok(hint.comment);
    assert.ok(hint.place.every(i=>solution.has(i)));assert.ok(hint.remove.every(i=>!solution.has(i)));
    if(hint.kind==='contradiction'){assert.ok(hint.remove.includes(hint.assume));assert.ok(hint.consequences.length);}
    marks=applyTeachingHint(marks,hint);assert.notDeepEqual(marks,snapshot);
   }
   assert.ok(isSolved(n,regions,marks.flatMap((m,i)=>m===2?[i]:[])));
   const wrong=[...solution][0];marks=Array(n*n).fill(0);marks[wrong]=1;
   const h=teachingHint(n,regions,marks);assert.equal(h.kind,'mistake');assert.deepEqual(h.clear,[wrong]);assert.equal(applyTeachingHint(marks,h)[wrong],0);
  }
 }
 assert.ok(kinds.has('hall'));assert.ok(kinds.has('contradiction'));assert.ok(kinds.has('placed'));
});
test('Kaedoku assistance reserves shared generated menus, rejects stale choices, charges exactly once and preserves task receipts',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,values=[])=>(await db.query(sql,values)).rows;
 const call=async(action,id,slot=null,cost=null,version=null,reroll=null)=>{
  await db.exec('set role authenticated');try{return (await q('select public.kaedoku_assistance($1,$2,$3,$4,$5,$6,$7) v',[action,id,'Florence',slot,cost,version,reroll]))[0].v;}finally{await db.exec('reset role');}
 };
 try{
  await initializeFixture(db,owner,other);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await q("insert into reward_ledger(owner_id,coins_delta,reason) values($1,200,'fixture')",[owner]);
  for(const t of ['Wipe a counter','Wash a cup','Brush hair','Fill water bottle','Put away a shoe','Clean a bowl'])await q("insert into tasks(owner_id,title,difficulty,reward_coins,task_category,task_location) values($1,$2,'tiny',2,'cleaning','Florence')",[owner,t]);
  const id='hint:'+randomUUID(),p=await call('prepare',id);
  assert.equal(p.granted,false);assert.equal(p.coin_cost,50);assert.equal(p.task_offers.length,3);
  assert.deepEqual(await call('prepare',id),p);
  await q("update bee.play_task_batches set pull_slots=ARRAY[1] where owner_id=$1 and instance_id=$2",[owner,id]);
  assert.ok((await q("select public.task_pull_begin($1,'kaedoku',$2,$3) v",[owner,id,p.menu_version]))[0].v.reserved);
  const got=(await q("select public.task_pull_finish($1,'kaedoku',$2,$3,$4::jsonb) v",[owner,id,p.menu_version,JSON.stringify([{title:'Wipe a shelf edge',detail:'A tiny improvement.',category:'cleaning',difficulty:'tiny'}])]))[0].v;
  await assert.rejects(call('task',id,1,null,p.menu_version),/Task menu changed/);
  const grant=await call('task',id,1,null,got.menu_version);assert.ok(grant.granted&&grant.task_redeemed);
  assert.equal((await call('task',id,1,null,got.menu_version)).task_redeemed,false);
  const tid=(await q("select completed_task_id from bee.play_task_offers where owner_id=$1 and instance_id=$2",[owner,id]))[0].completed_task_id;
  assert.ok(tid);assert.equal((await q("select count(*)::int n from reward_ledger where task_id=$1",[tid]))[0].n,1);
  const id2='possibility:'+randomUUID(),prep=await call('prepare',id2),rid=randomUUID();
  const reroll=await call('reroll',id2,null,10,prep.menu_version,rid);assert.ok(reroll.reroll_charged);
  assert.equal((await call('reroll',id2,null,10,prep.menu_version,rid)).reroll_charged,false);
  await assert.rejects(call('buy',id2,null,1),/price changed/i);
  assert.ok((await call('buy',id2,null,50)).charged);
  assert.equal((await call('buy',id2,null,50)).charged,false);
  assert.equal((await q("select sum(coins_delta)::int n from reward_ledger where owner_id=$1 and coins_delta<0",[owner]))[0].n,-60);
  assert.equal((await q("select has_function_privilege('anon','public.kaedoku_assistance(text,text,text,integer,integer,integer,uuid)','execute') v"))[0].v,false);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await assert.rejects(call('buy',id2,null,50));
 }finally{await db.close();}
});
