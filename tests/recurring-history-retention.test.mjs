import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';

test('opted-in routine retention preserves latest occurrences, notes, receipts, other owners and currency',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID(),series=randomUUID(),weekly=randomUUID(),protectedSeries=randomUUID();
 try {
  await initializeFixture(db,owner,other);
  const insert=async(title,days,{who=owner,s=series,rule='daily',status='completed',note=null,editDays=days,dueDays=days}={})=>{
   const r=await db.query(`insert into public.tasks(owner_id,title,status,recurrence_rule,recurrence_series_id,due_at,completed_at,updated_at,reward_coins,completion_notes)
     values($1,$2,$3,$4,$5,now()-make_interval(days=>$6),case when $3='completed' then now()-make_interval(days=>$7) end,now()-make_interval(days=>$8),2,$9) returning id`,
     [who,title,status,rule,s,dueDays,days,editDays,note]);
   const id=r.rows[0].id;
   if(status==='completed')await db.query("insert into public.reward_ledger(task_id,owner_id,coins_delta,reason) values($1,$2,2,'task_completed')",[id,who]);
   return id;
  };
  const old=await insert('Routine',35),old2=await insert('Routine',34),notes=await insert('Routine',33,{note:'Exception'}),
   edited=await insert('Routine',32,{editDays:1}),recent=await insert('Routine',2),
   future=await insert('Routine',31,{status:'open',dueDays:-1}),
   deferred=await insert('Routine',30,{status:'deferred'}),renamed=await insert('Changed title',29),
   quest=await insert('Routine',28),foreignSeries=randomUUID(),foreign=await insert('Routine',27,{who:other,s:foreignSeries}),
   protective=await insert('Health observation',26,{s:protectedSeries}),
   weekly1=await insert('Routine weekly',50,{s:weekly,rule:'weekly'}),
   weekly2=await insert('Routine weekly',43,{s:weekly,rule:'weekly'}),
   weekly3=await insert('Routine weekly',36,{s:weekly,rule:'weekly'}),
   weekly4=await insert('Routine weekly',29,{s:weekly,rule:'weekly'});
  await db.query("insert into bee.cryptogram_receipts(owner_id,puzzle_id,answer_hash,coins,action,task_id,bonus) values($1,$2,$3,1,'complete',$4,true)",[owner,randomUUID(),'f'.repeat(64),quest]);
  const vaultTask=await insert('Routine',24);
  await db.query("insert into bee.play_task_batches(owner_id,game_key,instance_id,location_pref,offer_limit) values($1,'test-game','test-instance','Florence',1)",[owner]);
  await db.query("insert into bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty,completed_task_id) values($1,'test-game','test-instance',1,'task',$2,'Routine','tiny',$2)",[owner,vaultTask]);
  const lone=randomUUID(),last=await insert('Routine lone',80,{s:lone});
  const policy={[series]:['Routine'],[weekly]:['Routine weekly'],[lone]:['Routine lone'],[foreignSeries]:['Routine']};
  const prune=async dry=>(await db.query('select bee.prune_routine_recurring_history($1,$2,$3) v',[owner,JSON.stringify(policy),dry])).rows[0].v;
  const snapshot=async()=> (await db.query('select id,owner_id,coins_delta,reason,created_at from public.reward_ledger order by id')).rows;
  const before=await snapshot();
  const dry=await prune(true);
  assert.equal(dry.eligible,3); assert.equal(dry.removed,0);
  assert.deepEqual(await snapshot(),before);
  // Standalone installs lack the optional widget pilot table. An installed
  // pilot must protect historical task references, too.
  await db.exec('create table bee.widget_possibility_receipts(owner_id uuid,task_id uuid)');
  const widget=await insert('Routine',25);
  await db.query('insert into bee.widget_possibility_receipts values($1,$2)',[owner,widget]);
  const beforeWithWidget=await snapshot();
  const actual=await prune(false);
  assert.equal(actual.removed,3); assert.equal(actual.reward_links_preserved,3);
  assert.deepEqual(actual.ledger_before,actual.ledger_after);
  assert.deepEqual(await snapshot(),beforeWithWidget);
  const retired=(await db.query('select retired_task_id,task_id from public.reward_ledger where retired_task_id is not null')).rows;
  assert.deepEqual(retired.map(r=>r.retired_task_id).sort(),[old,old2,weekly1].sort());
  assert(retired.every(r=>r.task_id===null));
  const survivors=(await db.query('select id from public.tasks')).rows.map(r=>r.id);
  for(const id of [notes,edited,recent,future,deferred,renamed,quest,widget,vaultTask,foreign,protective,weekly2,weekly3,weekly4,last]) assert(survivors.includes(id),id);
  for(const id of [old,old2,weekly1]) assert(!survivors.includes(id));
  assert.equal((await prune(false)).removed,0);
  await assert.rejects(()=>db.query("select bee.set_task_status($1,$2,'completed')",[owner,old]),/Task not found/);
  // Even if a stale source UUID were reintroduced, the reward uniqueness
  // contract must prevent a second award for a retired completion.
  await db.query("insert into public.tasks(id,owner_id,title,status,reward_coins) values($1,$2,'Stale','open',2)",[old,owner]);
  await assert.rejects(()=>db.query("insert into public.reward_ledger(task_id,owner_id,coins_delta,reason) values($1,$2,2,'task_completed')",[old,owner]),/duplicate key/);
  assert.deepEqual(await snapshot(),beforeWithWidget);
  // Normal completion still creates one successor and credits once.
  await db.query("select bee.set_task_status($1,$2,'completed')",[owner,future]);
  await db.query("select bee.set_task_status($1,$2,'completed')",[owner,future]);
  const following=(await db.query("select count(*)::int n from public.tasks where owner_id=$1 and recurrence_series_id=$2 and status='open'",[owner,series])).rows[0].n;
  assert.equal(following,1);
  assert.equal((await db.query("select count(*)::int n from public.reward_ledger where task_id=$1 and coins_delta=2",[future])).rows[0].n,1);
  for(const role of ['anon','authenticated','service_role']){
   const v=(await db.query("select has_function_privilege($1,'bee.prune_routine_recurring_history(uuid,jsonb,boolean)','EXECUTE') allowed",[role])).rows[0];
   assert.equal(v.allowed,false,role);
  }
 } finally {await db.close();}
});
