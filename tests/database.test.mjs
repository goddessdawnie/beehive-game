import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const owner='2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b', other=randomUUID();
const fixture=JSON.parse(await readFile(new URL('./fixtures/live-contract.json',import.meta.url)));
import {initializeFixture} from './database-fixture.mjs';
const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const command=async(op,p={},request=randomUUID(),user=owner)=>(await q('select bee.command($1,$2,$3,$4) value',[user,request,op,p]))[0].value;
const read=async(kind,id=null,user=owner)=>(await q('select bee.read($1,$2,\'\',$3) value',[user,kind,id]))[0].value;
const current=async(kind,id)=>(await read(kind,id))[0];
const mutate=async(op,kind,id,extra={})=>command(op,{id,expected_updated_at:(await current(kind,id)).updated_at,...extra});
before(()=>initializeFixture(db,owner,other));
after(()=>db.close());

test('creation retry returns one record; conflicting retry rolls back',async()=>{
 const id=randomUUID(), payload={title:'Retry test',difficulty:'tiny'};
 const a=await command('task.create',payload,id), b=await command('task.create',payload,id);
 assert.equal(b.replayed,true); assert.equal(a.result.id,b.result.id);
 assert.equal(a.result.reward_coins,2); assert.equal(a.result.task_origin,'bee');
 await assert.rejects(command('task.create',{title:'Different'},id),/reused/);
 assert.equal((await read('tasks')).filter(x=>x.title==='Retry test').length,1);
});

test('Both is a valid Possibility property, unassigned stays null, and invalid values fail',async()=>{
 const both=(await command('possibility.create',{title:'Shared chores',property:'Both'})).result;
 assert.equal(both.property,'Both');
 await mutate('possibility.edit','possibilities',both.id,{patch:{property:'Florence'}});
 assert.equal((await current('possibilities',both.id)).property,'Florence');
 await mutate('possibility.edit','possibilities',both.id,{patch:{property:'Both'}});
 assert.equal((await current('possibilities',both.id)).property,'Both');
 const unspecified=(await command('possibility.create',{title:'Property undecided'})).result;
 assert.equal(unspecified.property,null);
 await assert.rejects(command('possibility.create',{title:'Wrong property',property:'Everywhere'}),/check constraint/);
});

test('possibility defaults survive instance resize, complete, undo and cancel',async()=>{
 const a=(await command('possibility.create',{title:'Dishes',notes:'Default notes',suggested_difficulty:'tiny'})).result;
 const t=(await command('possibility.activate',{activity_id:a.id})).result;
 assert.equal(t.reward_coins,2);
 await mutate('task.edit','tasks',t.id,{patch:{difficulty:'large'}});
 assert.equal((await current('tasks',t.id)).reward_coins,9);
 const request=randomUUID(), payload={id:t.id,expected_updated_at:(await current('tasks',t.id)).updated_at,notes:'All done'};
 await command('task.complete',payload,request); await command('task.complete',payload,request);
 assert.equal((await q('select * from reward_ledger where task_id=$1',[t.id])).length,1);
 assert.equal((await current('possibilities',a.id)).times_done,1);
 assert.equal((await current('possibilities',a.id)).suggested_difficulty,'tiny');
 assert.equal((await q('select notes from activity_log where task_id=$1',[t.id]))[0].notes,'All done');
 await mutate('task.status','tasks',t.id,{status:'open'});
 assert.equal((await q('select * from reward_ledger where task_id=$1',[t.id])).length,0);
 assert.equal((await current('possibilities',a.id)).times_done,0);
 await mutate('task.status','tasks',t.id,{status:'cancelled'});
 assert.equal((await current('possibilities',a.id)).active,true);
});

test('daily recurrence creates one successor, maintains New York clock across DST',async()=>{
 const t=(await command('task.create',{title:'Daily',due_at:'2030-03-09T09:00:00-05:00',recurrence_rule:'daily'})).result;
 await mutate('task.complete','tasks',t.id);
 await mutate('task.complete','tasks',t.id);
 const series=await q('select *,to_char(due_at at time zone \'America/New_York\',\'HH24:MI\') local_time from tasks where recurrence_series_id=$1 order by due_at',[t.recurrence_series_id]);
 assert.equal(series.length,2);assert.equal(series[1].local_time,'09:00');
 assert.equal(new Date(series[1].due_at)-new Date(series[0].due_at),23*3600000);
});

test('stale edits, invalid states, foreign links, null status and unknown keys are rejected',async()=>{
 const t=(await command('task.create',{title:'Edit guard'})).result;
 await mutate('task.edit','tasks',t.id,{patch:{title:'Changed'}});
 await assert.rejects(command('task.edit',{id:t.id,expected_updated_at:t.updated_at,patch:{title:'Lost update'}}),/changed/);
 await assert.rejects(mutate('task.status','tasks',t.id,{status:null}),/Invalid status/);
 await assert.rejects(command('task.create',{title:'Bad',owner_id:other}),/Unknown payload/);
 const a=(await command('possibility.create',{title:'Other'},randomUUID(),other)).result;
 await assert.rejects(command('possibility.activate',{activity_id:a.id}),/not found/);
 await assert.rejects(command('task.create',{title:'Invalid recurrence',recurrence_rule:'daily'}),/recurrence_requires_date/);
});

test('timers retry once, adjust safely, and reject sending or previously attempted jobs',async()=>{
 const req=randomUUID(), t=(await command('timer.create',{seconds:600,label:'Tea'},req)).result;
 assert.equal((await command('timer.create',{seconds:600,label:'Tea'},req)).result.id,t.id);
 await mutate('timer.adjust','timers',t.id,{delta_seconds:60});
 assert.equal((await current('timers',t.id)).duration_seconds,660);
 await assert.rejects(mutate('timer.adjust','timers',t.id,{delta_seconds:-10000}),/future/);
 await q('update beehive_timers set status=\'sending\',attempts=1 where id=$1',[t.id]);
 await assert.rejects(mutate('timer.cancel','timers',t.id),/already attempted/);
 await q('update beehive_timers set status=\'pending\' where id=$1',[t.id]);
 await assert.rejects(mutate('timer.adjust','timers',t.id,{delta_seconds:60}),/already attempted/);
 await q('update beehive_timers set status=\'failed\' where id=$1',[t.id]);
 const clean=(await command('timer.create',{seconds:300})).result;
 await mutate('timer.cancel','timers',clean.id);
 assert.equal((await current('timers',clean.id)).status,'cancelled');
});

test('multiple countdowns coexist and cancellation is independent',async()=>{
 const first=(await command('timer.create',{seconds:900,label:'15-minute timer'})).result;
 const second=(await command('timer.create',{seconds:1800,label:'30-minute timer'})).result;
 assert.notEqual(first.id,second.id);
 const active=await q("select id from beehive_timers where owner_id=$1 and id=any($2::uuid[]) and status='pending'",[owner,[first.id,second.id]]);
 assert.equal(active.length,2);
 await mutate('timer.cancel','timers',first.id);
 assert.equal((await current('timers',first.id)).status,'cancelled');
 assert.equal((await current('timers',second.id)).status,'pending');
 await mutate('timer.cancel','timers',second.id);
});

test('reminders schedule, reschedule, cancel; bell retry never queues twice',async()=>{
 const b=(await command('reminder.create',{title:'Reminder',body:'Do the thing',due_at:'2030-01-01T12:00:00Z'})).result;
 await mutate('reminder.edit','reminders',b.id,{due_at:'2030-01-02T12:00:00Z'});
 assert.match((await current('reminders',b.id)).due_at,/2030-01-02/);
 await mutate('reminder.cancel','reminders',b.id);
 assert.equal((await current('reminders',b.id)).status,'cancelled');
 const req=randomUUID(),p={title:'Bell',body:'Now'};
 const sent=await command('notification.send',p,req);
 assert.equal((await command('notification.send',p,req)).result.id,sent.result.id);
 await q('update beehive_bell_outbox set status=\'sending\',attempts=1 where id=$1',[sent.result.id]);
 await assert.rejects(mutate('reminder.cancel','reminders',sent.result.id),/already attempted/);
 await assert.rejects(command('reminder.create',{title:'Past',body:'Past',due_at:'2000-01-01Z'}),/future/);
});

test('game management only changes installed games; health is sanitized',async()=>{
 await command('game.set',{game_key:'sudoku',enabled:false});
 assert.equal((await read('games')).find(x=>x.game_key==='sudoku').enabled,false);
 await command('game.set',{game_key:'sudoku',enabled:true});
 await assert.rejects(command('game.set',{game_key:'arbitrary-code',enabled:true}),/check constraint/);
 const h=await read('health');assert.equal(h.api_version,1);
 assert.equal(h.worker_status,'not_probed');assert.equal(h.handset_receipt,'not_observable');
 assert.doesNotMatch(JSON.stringify(h),/endpoint|auth_key|vapid/);
});

test('explicit deletion preserves history by refusing unsafe deletes',async()=>{
 const t=(await command('task.create',{title:'Delete me'})).result;
 await assert.rejects(mutate('task.delete','tasks',t.id,{confirm_delete:true}),/history/);
 await mutate('task.status','tasks',t.id,{status:'cancelled'});
 await assert.rejects(mutate('task.delete','tasks',t.id),/confirmation/);
 await mutate('task.delete','tasks',t.id,{confirm_delete:true});assert.deepEqual(await read('tasks',t.id),[]);
});

test('public browser RPC retains rewards and enforces ownership; private commands inaccessible',async()=>{
 const t=(await command('task.create',{title:'Browser task'})).result;
 await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
 await db.exec('set role authenticated');
 try {
  await assert.rejects(command('task.create',{title:'Not admin'}),/permission denied/);
  await assert.rejects(q('select bee.set_task_status($1,$2,\'completed\')',[other,t.id]),/Owner access denied/);
  await q('select public.complete_task_with_notes($1,$2)',[t.id,'Browser complete']);
 } finally {await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.equal((await current('tasks',t.id)).status,'completed');
 assert.equal((await q('select * from reward_ledger where task_id=$1',[t.id])).length,1);
 await db.exec('set role anon');
 try {await assert.rejects(command('task.create',{title:'Anon'}),/permission denied/);}finally{await db.exec('reset role');}
});

test('worker recovers exhausted leases without retrying uncertain deliveries',async()=>{
 for(const [table,claim] of [['beehive_timers','beehive_claim_due_timers'],['beehive_bell_outbox','beehive_claim_due_bells']]){
  await db.exec(`update ${table} set status='failed' where status in ('pending','sending')`);
  const id=randomUUID();
  const extra=table==='beehive_timers'?",label,duration_seconds":",title,body";
  const values=table==='beehive_timers'?",'crashed',300":",'crashed','delivery uncertain'";
  await q(`insert into ${table}(id,owner_id,due_at,status,attempts,lease_until${extra}) values($1,$2,now()-interval '3 minutes','sending',5,now()-interval '1 minute'${values})`,[id,owner]);
  assert.equal((await q(`select * from ${claim}(20)`)).length,0);
  const [row]=await q(`select status,last_error from ${table} where id=$1`,[id]);
  assert.equal(row.status,'failed');assert.match(row.last_error,/unknown/);
 }
});

test('failed changes create no receipt and leave records unchanged',async()=>{
 const id=randomUUID();
 await assert.rejects(command('task.create',{title:'',difficulty:'tiny'},id),/check constraint/);
 assert.equal((await q('select * from bee.requests where request_id=$1',[id])).length,0);
 await assert.rejects(command('task.create',null),/Payload/);
 await assert.rejects(command('task.create',[]),/Payload/);
 const t=(await command('task.create',{title:'Guarded'})).result;
 await assert.rejects(mutate('task.edit','tasks',t.id,{patch:{owner_id:other}}),/Unknown payload/);
 assert.equal((await current('tasks',t.id)).title,'Guarded');
});

test('weekly defer and reopen do not duplicate recurrence or award coins',async()=>{
 const t=(await command('task.create',{title:'Weekly',due_at:'2030-11-02T09:00:00-04:00',recurrence_rule:'weekly'})).result;
 await mutate('task.status','tasks',t.id,{status:'deferred'});
 await mutate('task.status','tasks',t.id,{status:'open'});
 await mutate('task.complete','tasks',t.id);
 const series=await q('select * from tasks where recurrence_series_id=$1 order by due_at',[t.recurrence_series_id]);
 assert.equal(series.length,2);
 assert.equal(new Date(series[1].due_at)-new Date(series[0].due_at),169*3600000);
 assert.equal((await q('select * from reward_ledger where task_id=$1',[t.id])).length,1);
});

test('worker claims once before lease expiry and access is service-only',async()=>{
 for(const [table,claim] of [['beehive_timers','beehive_claim_due_timers'],['beehive_bell_outbox','beehive_claim_due_bells']]){
  const id=randomUUID(),extra=table==='beehive_timers'?',label,duration_seconds':',title,body',values=table==='beehive_timers'?",'due',300":",'due','body'";
  await q(`insert into ${table}(id,owner_id,due_at${extra}) values($1,$2,now()-interval '1 second'${values})`,[id,owner]);
  const rows=await q(`select * from ${claim}(20)`);assert.equal(rows.length,1);assert.equal(rows[0].attempts,1);
  assert.equal((await q(`select * from ${claim}(20)`)).length,0);
  await db.exec('set role authenticated');try{await assert.rejects(q(`select * from ${claim}(20)`),/permission denied/);}finally{await db.exec('reset role');}
 }
});

test('activation uses imported rating defaults when no explicit suggestion exists',async()=>{
 const a=(await command('possibility.create',{title:'Imported default'})).result;
 await q('update activity_catalog set rating_large=3,rating_tiny=1 where id=$1',[a.id]);
 const t=(await command('possibility.activate',{activity_id:a.id})).result;
 assert.equal(t.difficulty,'large');assert.equal(t.reward_coins,9);assert.equal(t.due_at,null);
});

test('browser cancellation respects the same delivery boundary and owner checks',async()=>{
 await db.exec("update beehive_timers set status='failed' where status in ('pending','sending')");
 const t=(await command('timer.create',{seconds:300})).result;
 const cancelAs=async(user)=>{
  await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec('set role authenticated');
  try{return (await q('select public.beehive_cancel_timer($1) cancelled',[t.id]))[0].cancelled;}
  finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 };
 assert.equal(await cancelAs(other),false);
 await q("update beehive_timers set status='sending',attempts=1 where id=$1",[t.id]);
 assert.equal(await cancelAs(owner),false);
 assert.equal((await current('timers',t.id)).status,'sending');
 await q("update beehive_timers set status='pending' where id=$1",[t.id]);
 assert.equal(await cancelAs(owner),false);
 await q('update beehive_timers set attempts=0 where id=$1',[t.id]);
 assert.equal(await cancelAs(owner),true);
});

test('private receipts and game preferences do not leak through authenticated access',async()=>{
 await command('game.set',{game_key:'wordle',enabled:false},randomUUID(),other);
 await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);await db.exec('set role authenticated');
 try{
  await assert.rejects(q('select * from bee.requests'),/permission denied/);
  assert.equal((await q('select * from beehive_games where owner_id=$1',[other])).length,0);
  await assert.rejects(q('update beehive_games set enabled=false'),/permission denied/);
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
});

test('public RPC rollback restores captured definitions without removing history or receipts',async()=>{
 const names=['set_task_status','complete_task_with_notes','beehive_claim_due_timers','beehive_claim_due_bells','beehive_cancel_timer'];
 const before=(await q('select count(*)::integer n from bee.requests'))[0].n;
 await db.exec('begin');
 try{
  for(const name of names){
   const original=fixture.functions.find(f=>f.proname===name).definition;
   await db.exec(original+';');
   const [row]=await q("select pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1",[name]);
   assert.equal(row.definition,original);
  }
  assert.equal((await q('select count(*)::integer n from bee.requests'))[0].n,before);
 }finally{await db.exec('rollback');}
});

test('request recovery can inspect a receipt without replaying or leaking another owner',async()=>{
 const request=randomUUID(),t=(await command('task.create',{title:'Receipt lookup'},request)).result;
 const receipt=(await q("select bee.read($1,'request','',$2) r",[owner,request]))[0].r;
 assert.equal(receipt.result.id,t.id);assert.equal(receipt.operation,'task.create');
 assert.equal((await q("select bee.read($1,'request','',$2) r",[other,request]))[0].r,null);
 assert.equal((await q("select bee.read($1,'request','',$2) r",[owner,randomUUID()]))[0].r,null);
 assert.equal((await q('select count(*)::integer n from tasks where id=$1',[t.id]))[0].n,1);
});


test('Bee scheduled bells: once, weekly, monthly, replay, owner isolation and cancellation',async()=>{
 const onceAt=new Date(Date.now()+86400000).toISOString();
 const payload={title:'Bee once',kind:'once',one_time_at:onceAt};
 const req=randomUUID();
 const a=await command('schedule.create',payload,req);
 assert.equal(a.result.kind,'once');
 assert.ok(a.result.next_due_at);
 assert.equal((await command('schedule.create',payload,req)).replayed,true);
 assert.equal((await read('schedules',a.result.id)).length,1);
 assert.equal((await read('schedules',a.result.id,other)).length,0);
 const weekly=await command('schedule.create',{title:'Monday ping',kind:'weekly',local_time:'08:00:00',weekdays:[1]});
 assert.equal(weekly.result.kind,'weekly');
 assert.ok(weekly.result.next_due_at);
 const monthly=await command('schedule.create',{title:'Monthly ping',kind:'monthly',local_time:'09:00:00',month_day:31});
 assert.ok(monthly.result.next_due_at);
 const before=a.result.next_due_at;
 const edited=await command('schedule.edit',{id:a.result.id,expected_updated_at:a.result.updated_at,title:'Renamed once'});
 assert.equal(edited.result.next_due_at,before);
 await assert.rejects(command('schedule.edit',{id:a.result.id,expected_updated_at:a.result.updated_at,title:'Stale'}));
 const cancelled=await command('schedule.cancel',{id:a.result.id,expected_updated_at:edited.result.updated_at});
 assert.equal(cancelled.result.active,false);
 assert.equal(cancelled.result.next_due_at,null);
 await assert.rejects(command('schedule.create',{title:'Bad',kind:'weekly',local_time:'08:00:00',weekdays:[8]}));
});

test('Wordle keeps one date and answer per owner; an older upload cannot overwrite',async()=>{
 try {
  await db.exec('set role authenticated');
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const save=async(date,answer)=>(await q('select public.save_wordle_latest_answer($1,$2) saved',[date,answer]))[0].saved;
  assert.equal(await save('2020-01-01','STARE'),true);
  assert.equal(await save('2020-01-02','QUIET'),true);
  assert.equal(await save('2020-01-01','STARE'),false);
  assert.equal(await save('2020-01-02','ALERT'),true);
  assert.deepEqual(await q('select puzzle_date::text,answer from public.wordle_latest_answer'),[{puzzle_date:'2020-01-02',answer:'ALERT'}]);
  await assert.rejects(save('2999-01-01','STARE'),/Invalid Wordle/);
  await assert.rejects(save('2020-01-02','bogus'),/Invalid Wordle/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.deepEqual(await q('select answer from public.wordle_latest_answer'),[]);
  assert.equal(await save('2020-01-02','TRIBE'),true);
  assert.deepEqual(await q('select answer from public.wordle_latest_answer'),[{answer:'TRIBE'}]);
  await db.exec('reset role; set role anon');
  await assert.rejects(q('select answer from public.wordle_latest_answer'),/permission denied/);
  await assert.rejects(save('2020-01-02','TRIBE'),/permission denied/);
 } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
});

test('widget checks a task off once without touching notes or reviving cancelled tasks', async () => {
 const t=(await command('task.create',{title:'Feed Minnie (synthetic)',difficulty:'tiny',due_at:'2036-01-03T10:00:00-05:00',recurrence_rule:'daily'})).result;
 const cancelled=(await command('task.create',{title:'Cancelled widget task (synthetic)'})).result;
 await mutate('task.status','tasks',cancelled.id,{status:'cancelled'});
 await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
 await db.exec('set role authenticated');
 try {await assert.rejects(q('select public.beehive_widget_complete($1)',[t.id]),/Task not found/);}
 finally {await db.exec('reset role');}
 await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
 await db.exec('set role authenticated');
 try {
  assert.equal((await q('select public.beehive_widget_complete($1) status',[t.id]))[0].status,'completed');
  await q('select public.complete_task_with_notes($1,$2)',[t.id,'Added in Beehive']);
  assert.equal((await q('select public.beehive_widget_complete($1) status',[t.id]))[0].status,'completed');
  assert.equal((await q('select public.beehive_widget_complete($1) status',[cancelled.id]))[0].status,'cancelled');
 } finally {await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.equal((await current('tasks',t.id)).completion_notes,'Added in Beehive');
 assert.equal((await q('select * from reward_ledger where task_id=$1',[t.id])).length,1);
 assert.equal((await q('select * from tasks where recurrence_series_id=$1',[t.recurrence_series_id])).length,2);
 await db.exec('set role anon');
 try {await assert.rejects(q('select public.beehive_widget_complete($1)',[t.id]),/permission denied/);}
 finally {await db.exec('reset role');}
});

test('widget Possibility completion is atomic, reusable, scope-checked and replay-safe', async () => {
 const a=(await command('possibility.create',{title:'Synthetic widget catalog',notes:'Seed notes',category:'other',locations:[' Kitchen ','','Desk'],suggested_difficulty:'medium'})).result;
 const unrated=(await command('possibility.create',{title:'Synthetic unrated widget catalog'})).result;
 const foreign=(await command('possibility.create',{title:'Synthetic other-owner catalog'},randomUUID(),other)).result;
 const req=randomUUID(), rejected=randomUUID();
 const check=async(aid,rid)=>(await q('select public.beehive_widget_complete_possibility($1,$2) id',[aid,rid]))[0].id;
 const as=async(role,user,fn)=>{
   await db.exec('reset role');
   await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
   await db.exec('set role '+role);
   try { return await fn(); } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
 };
 const taskId=await as('authenticated',owner,async()=>{
   await assert.rejects(check(foreign.id,rejected),/Active possibility not found/);
   assert.equal((await q('select count(*)::int n from bee.widget_possibility_receipts where request_id=$1',[rejected]))[0].n,0);
   const [first,duplicate]=await Promise.all([check(a.id,req),check(a.id,req)]);
   assert.equal(first,duplicate);
   await assert.rejects(check(unrated.id,req),/Request ID reused/);
   await q('select public.complete_task_with_notes($1,$2)',[first,'Added later in full app']);
   assert.equal(await check(a.id,req),first);
   return first;
 });
 const task=await current('tasks',taskId);
 assert.equal(task.status,'completed');
 assert.equal(task.task_origin,'user');
 assert.equal(task.task_location,'Kitchen, Desk');
 assert.equal(task.instructions,'Seed notes');
 assert.equal(task.difficulty,'medium');
 assert.equal(task.completion_notes,'Added later in full app');
 assert.equal(task.reward_coins,5);
 assert.deepEqual(await q('select coins_delta from reward_ledger where task_id=$1',[taskId]),[{coins_delta:5}]);
 const aAfter=await current('possibilities',a.id);
 assert.equal(aAfter.active,true);
 assert.equal(aAfter.times_done,1);
 await as('authenticated',other,async()=>{
   assert.equal((await q('select count(*)::int n from bee.widget_possibility_receipts where request_id=$1',[req]))[0].n,0);
   await assert.rejects(check(a.id,req),/Active possibility not found/);
 });
 await as('anon','',()=>assert.rejects(check(a.id,req),/permission denied/));
 await q('update activity_catalog set active=false where id=$1',[a.id]);
 await as('authenticated',owner,async()=>{
   assert.equal(await check(a.id,req),taskId);
   await assert.rejects(check(a.id,randomUUID()),/Active possibility not found/);
   const one=await check(unrated.id,rejected);
   assert.notEqual(one,taskId);
   const fresh=await check(unrated.id,randomUUID());
   assert.notEqual(fresh,one);
   assert.deepEqual(await q('select difficulty,reward_coins,status from tasks where id=$1',[fresh]),
      [{difficulty:null,reward_coins:5,status:'completed'}]);
 });
});
