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

test('Wordle completion auto-awards once per owner and date, preserves manual claims and never rewards administrative imports',async()=>{
 const user=randomUUID(),second=randomUUID(),legacy='2020-01-01';
 await q('insert into auth.users values ($1),($2)',[user,second]);
 await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,2,'game_daily:wordle:2020-01-01:claim-1')",[user]);
 // Administrative verification is not a completed puzzle and earns no coins.
 await q("insert into public.wordle_latest_answer(owner_id,puzzle_date,answer) values ($1,'2020-01-01','STARE')",[user]);
 const save=async(date,answer)=>(await q('select public.save_wordle_completion($1,$2) saved',[date,answer]))[0].saved;
 const result=(saved,coins,credited)=>({saved,coins,credited});
 const ledger=async who=>q("select reason,coins_delta from public.reward_ledger where owner_id=$1 order by reason",[who]);
 assert.deepEqual(await q("select to_regprocedure('public.claim_daily_game(text)') is null retired, to_regprocedure('public.play_claims_today()') is null no_budget"),[{retired:true,no_budget:true}]);
 assert.equal((await ledger(user)).length,1);
 try {
  await db.exec('set role authenticated');
  await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
  assert.deepEqual(await save(legacy,'STARE'),result(true,0,true));
  assert.deepEqual(await save('2020-01-02','QUIET'),result(true,2,true));
  assert.deepEqual(await save(legacy,'STARE'),result(false,0,false));
  assert.deepEqual(await save('2020-01-02','ALERT'),result(true,0,true));
  assert.deepEqual(await q('select puzzle_date::text,answer from public.wordle_latest_answer'),[{puzzle_date:'2020-01-02',answer:'ALERT'}]);
  assert.equal((await q("select public.save_wordle_latest_answer('2020-01-02','ALERT') saved"))[0].saved,true,'cached older exact-save wrapper');
  await assert.rejects(save('2999-01-01','STARE'),/Invalid Wordle/);
  await assert.rejects(save('2020-01-02','bogus'),/Invalid Wordle/);
  await q("delete from public.reward_ledger where reason like 'wordle_completion:%' or reason like 'game_daily:%'");
  assert.deepEqual(await ledger(user),[{reason:'game_daily:wordle:2020-01-01:claim-1',coins_delta:2},{reason:'wordle_completion:2020-01-02',coins_delta:2}]);
  await assert.rejects(q("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,2,'wordle_completion:2020-01-03')",[user]),/row-level security/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[second]);
  assert.deepEqual(await q('select answer from public.wordle_latest_answer'),[]);
  assert.deepEqual(await save('2020-01-02','TRIBE'),result(true,2,true));
  assert.deepEqual(await q('select answer from public.wordle_latest_answer'),[{answer:'TRIBE'}]);
  assert.deepEqual(await ledger(user),[],'other owner cannot read prior rewards');
  await db.exec('reset role; set role anon');
  await assert.rejects(q('select answer from public.wordle_latest_answer'),/permission denied/);
  await assert.rejects(save('2020-01-02','TRIBE'),/permission denied/);
 } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
 assert.deepEqual(await ledger(user),[{reason:'game_daily:wordle:2020-01-01:claim-1',coins_delta:2},{reason:'wordle_completion:2020-01-02',coins_delta:2}]);
 assert.deepEqual(await ledger(second),[{reason:'wordle_completion:2020-01-02',coins_delta:2}]);
});
test('Kaedoku rewards validate server catalog, require auth, replay safely and never generate unrelated Wordle or manual rewards',async()=>{
 const id='9:3',correct=[6,12,19,35,36,47,58,70,77],fiendish='9:56',fiendishSolution=[6,12,19,35,38,45,58,70,77];
 const count=async()=>Number((await q("select count(*) from public.reward_ledger where owner_id=$1 and reason like 'kaedoku_achievement:%'",[owner]))[0].count);
 const before=await count();
 const claim=(id,solution)=>q('select public.claim_kaedoku_achievement($1,$2) value',[id,solution]).then(r=>r[0].value);
 await db.exec('set role anon');
 await assert.rejects(claim(id,correct),/permission denied/);
 await db.exec('reset role');
 await db.exec('set role authenticated');
 await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
 try{
  const budget=(await q("select count(*)::int v from public.reward_ledger where reason like 'game_daily:%' or reason like 'wordle_completion:%'"))[0].v;
  await assert.rejects(claim(id,[0]),/Not a valid achievement solution/);
  await assert.rejects(claim('9:999999',correct),/Not a valid achievement solution/);
  assert.deepEqual(await claim(id,correct),{coins:2,awarded:true});
  assert.deepEqual(await claim(id,correct),{coins:2,awarded:false});
  assert.deepEqual(await claim(fiendish,fiendishSolution),{coins:5,awarded:true});
  assert.equal((await q("select count(*)::int v from public.reward_ledger where reason like 'game_daily:%' or reason like 'wordle_completion:%'"))[0].v,budget);
  await assert.rejects(q('select * from bee.kaedoku_reward_receipts'),/permission denied/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.deepEqual(await claim(id,correct),{coins:2,awarded:true},'each owner has their own receipt');
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.equal(await count(),before+2);
});

test('Gem Vault uses private exact proof, one win and one optional paid slot per owner and vault',async()=>{
 const vaultOwner=randomUUID(), second=randomUUID();
 const proof=JSON.parse(await readFile(new URL('./fixtures/gem-vault-solutions.json',import.meta.url)));
 const {levels}=await import('../js/gem-vault-levels.js');
 const id=levels[0].id,id2=levels[1].id;
 await q('insert into auth.users values ($1),($2)',[vaultOwner,second]);
 await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,1,100,now()),($2,0,100,now())',[vaultOwner,second]);
 await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,55,'test_fixture')",[vaultOwner]);
 for(const level of levels){
  const row=(await q('select bee.gem_vault_proof(board,$2::jsonb,false) ok from bee.gem_vault_catalog where level_id=$1',[level.id,JSON.stringify(proof[level.id])]))[0];
  assert.equal(row.ok,true,level.id+' SQL/JS rules agree');
 }
 const call=(action,id=null,moves=null)=>q('select public.gem_vault($1,$2,$3::jsonb,50) value',[action,id,moves===null?null:JSON.stringify(moves)]).then(r=>r[0].value);
 await db.exec('set role anon');await assert.rejects(call('status'),/permission denied/);await db.exec('reset role; set role authenticated');
 await q("select set_config('request.jwt.claim.sub',$1,false)",[vaultOwner]);
 try{
  const start=await call('status');assert.equal(start.balance,50);assert.equal(start.coin_cost,50);assert.deepEqual(start.won,[]);
  await assert.rejects(call('buy','unknown'),/Unknown vault/);
  await assert.rejects(call('claim',id,[]),/Not a valid completed vault/);
  await assert.rejects(call('claim',id,[[0,6]]),/Not a valid completed vault/);
  await assert.rejects(q('select * from bee.gem_vault_receipts'),/permission denied/);
  await assert.rejects(q('select * from bee.gem_vault_catalog'),/permission denied/);
  await assert.rejects(q("select public.gem_vault('buy',$1,null)",[id]),/Coin price changed/);
  await assert.rejects(q("select public.gem_vault('buy',$1,null,5)",[id]),/Coin price changed/);
  assert.equal((await call('status')).balance,50);
  const buy=await call('buy',id);assert.equal(buy.charged,true);assert.equal(buy.balance,0);assert.deepEqual(buy.boosted,[id]);
  const retry=(await q("select public.gem_vault('buy',$1,null) v",[id]))[0].v;assert.equal(retry.charged,false);assert.equal(retry.balance,0);
  await assert.rejects(call('buy',id2),/Not enough coins/);
  const win=await call('claim',id,proof[id]);assert.equal(win.awarded,true);assert.equal(win.balance,1);assert.deepEqual(win.won,[id]);
  const repeat=await call('claim',id,proof[id]);assert.equal(repeat.awarded,false);assert.equal(repeat.balance,1);
  assert.equal((await q("select count(*)::int v from public.reward_ledger where reason like 'game_daily:%' or reason like 'wordle_completion:%'"))[0].v,0);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[second]);
  assert.deepEqual((await call('status')).boosted,[]);assert.deepEqual((await call('status')).won,[]);
  await assert.rejects(call('buy',id),/Not enough coins/);
  assert.equal((await call('claim',id,proof[id])).awarded,true);
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.deepEqual(await q("select coins_delta,reason from public.reward_ledger where owner_id=$1 and reason like 'gem_vault_%' order by coins_delta",[vaultOwner]),[{coins_delta:-50,reason:'gem_vault_space:'+id},{coins_delta:1,reason:'gem_vault_win:'+id}]);
});

test('procedural Gem Vault server reconstructs the shuffle, gates pending/foreign IDs and preserves exactly-once receipts',async()=>{
 const {GRADES,candidate,findCandidate}=await import('../js/gem-vault-generator.js');
 const owner1=randomUUID(),owner2=randomUUID(),draw=randomUUID(),draw2=randomUUID();
 await q('insert into auth.users values ($1),($2)',[owner1,owner2]);
 await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,0,100,now()),($2,0,100,now())',[owner1,owner2]);
 await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,60,'test_fixture')",[owner1]);
 for(const grade of GRADES)for(const seed of [0,12345,4294967295])for(const attempt of [0,13,4095]){
  const [{board}]=await q('select bee.gem_vault_candidate_v2($1,$2,$3) board',[seed,grade,attempt]);
  assert.deepEqual(board,candidate(seed,grade,attempt),grade+' deterministic SQL/JS parity');
 }
 const issue=(id,grade='Tricky',attempt=null,moves=null)=>q('select public.gem_vault_draw($1,$2,$3,$4::jsonb) v',[id,grade,attempt,moves===null?null:JSON.stringify(moves)]).then(x=>x[0].v);
 const call=(action,id=null,moves=null)=>q('select public.gem_vault($1,$2,$3::jsonb,50) v',[action,id,moves===null?null:JSON.stringify(moves)]).then(x=>x[0].v);
 await db.exec('set role anon');await assert.rejects(issue(draw),/permission denied/);await db.exec('reset role; set role authenticated');
 await q("select set_config('request.jwt.claim.sub',$1,false)",[owner1]);
 try{
  const reserved=await issue(draw);assert.equal(reserved.id,'draw-'+draw);assert.equal(reserved.board,null);assert.deepEqual(await issue(draw),reserved);
  await assert.rejects(issue(draw,'Fiendish'),/Unknown vault draw/);
  await assert.rejects(call('buy',reserved.id),/Unknown vault/);
  await assert.rejects(call('claim',reserved.id,[]),/Unknown vault/);
  await assert.rejects(issue(draw,'Tricky',4096,[]),/Invalid vault candidate/);
  const result=findCandidate(reserved.seed,'Tricky');assert.ok(result);
  await assert.rejects(issue(draw,'Tricky',result.attempt,[[0,1]]),/no verified free solution/);
  const issued=await issue(draw,'Tricky',result.attempt,result.proof);assert.deepEqual(issued.board,result.board);
  assert.deepEqual(await issue(draw),issued);assert.deepEqual(await issue(draw,'Tricky',result.attempt,result.proof),issued);
  const reserved2=await issue(draw2,'Classic'),result2=findCandidate(reserved2.seed,'Classic');
  const issued2=await issue(draw2,'Classic',result2.attempt,result2.proof);
  assert.deepEqual((await call('status')).won,[]);assert.equal((await call('status')).balance,60);
  assert.equal((await call('buy',issued.id)).balance,10);assert.equal((await call('buy',issued.id)).charged,false);
  assert.equal((await call('claim',issued.id,result.proof)).balance,11);
  assert.equal((await call('claim',issued.id,result.proof)).awarded,false);
  assert.equal((await call('claim',issued2.id,result2.proof)).balance,12);
  assert.deepEqual((await call('status',issued.id)).won,[issued.id]);assert.deepEqual((await call('status',issued2.id)).won,[issued2.id]);
  assert.deepEqual((await call('status')).won,[],'Unbounded generated history is not returned on every status');
  assert.equal((await q("select count(*)::int v from public.reward_ledger where reason like 'game_daily:%' or reason like 'wordle_completion:%'"))[0].v,0);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner2]);
  await assert.rejects(issue(draw),/Unknown vault draw/);
  await assert.rejects(call('buy',issued.id),/Unknown vault/);await assert.rejects(call('claim',issued.id,result.proof),/Unknown vault/);
  assert.deepEqual((await call('status',issued.id)).won,[]);
  await assert.rejects(q('select * from bee.gem_vault_catalog'),/permission denied/);
  await assert.rejects(q("select bee.gem_vault_candidate_v1(1,'Tricky',0)"),/permission denied/);
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.equal((await q("select count(*)::int n from public.reward_ledger where owner_id=$1 and reason like 'gem_vault_%'",[owner1]))[0].n,3);
 assert.equal((await q("select count(*)::int n from bee.gem_vault_catalog where owner_id is null"))[0].n,38);
});

test('Gem Vault awards difficulty bonuses only unassisted and charges each Diabolical extra slot once',async()=>{
 const {candidate,solveCandidate,findCandidate}=await import('../js/gem-vault-generator.js');
 const {replay,solved}=await import('../js/gem-vault.js');
 const proofs=JSON.parse(await readFile(new URL('./fixtures/gem-vault-solutions.json',import.meta.url)));
 const user=randomUUID(),free='draw-'+randomUUID(),aided='draw-'+randomUUID(),fiendish='draw-'+randomUUID();
 const seed=2473196986,attempt=2,board=candidate(seed,'Diabolical',attempt),proof=solveCandidate(board);
 const fseed=12345,f=findCandidate(fseed,'Fiendish');
 await q('insert into auth.users values ($1)',[user]);
 await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,0,100,now())',[user]);
 await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,155,'test_fixture')",[user]);
 for(const [id,grade,s,a,b] of [[free,'Diabolical',seed,attempt,board],[aided,'Diabolical',seed,attempt,board],[fiendish,'Fiendish',fseed,f.attempt,f.board]]){
  await q('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values ($1,$2,$3,$4,$5,$6::jsonb)',[id,user,grade,s,a,JSON.stringify(b)]);
 }
 await q("insert into bee.gem_vault_receipts(owner_id,level_id,won_at) values ($1,'vault-038',now())",[user]);
 const first=[[0,board.length+1]],tail=solveCandidate(replay({board},first,2)),aidedProof=[...first,...tail];
 assert.ok(solved(replay({board},aidedProof,2)));
 const call=(action,id=null,moves=null)=>q('select public.gem_vault($1,$2,$3::jsonb,50) v',[action,id,moves===null?null:JSON.stringify(moves)]).then(x=>x[0].v);
 await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
 try{
  assert.equal((await call('status')).rewards['vault-038'],1,'legacy wins remain one coin');
  let r=await call('claim','vault-031',proofs['vault-031']);assert.equal(r.rewards['vault-031'],2);assert.equal(r.balance,157);
  r=await call('claim',fiendish,f.proof);assert.equal(r.rewards[fiendish],2);assert.equal(r.balance,159);
  r=await call('claim',free,proof);assert.equal(r.rewards[free],5);assert.equal(r.balance,164);
  assert.equal((await call('claim',free,proof)).awarded,false);
  await assert.rejects(call('buy',free),/already complete/);
  await assert.rejects(call('buy2',aided),/requires Diabolical or Nefarious and the first purchase/);
  await assert.rejects(call('buy2','vault-032'),/requires Diabolical/);
  assert.equal((await call('buy','vault-032')).balance,114);
  await assert.rejects(call('buy2','vault-032'),/requires Diabolical/);
  r=await call('claim','vault-032',proofs['vault-032']);assert.equal(r.rewards['vault-032'],1);assert.equal(r.balance,115);
  assert.equal((await call('buy',aided)).balance,65);
  await assert.rejects(call('claim',aided,aidedProof),/Not a valid completed vault/);
  await assert.rejects(q("select public.gem_vault('buy2',$1,null,5)",[aided]),/Coin price changed/);
  r=await call('buy2',aided);assert.equal(r.charged,true);assert.equal(r.balance,15);assert.deepEqual(r.second_boosted,[aided]);
  r=await call('buy2',aided);assert.equal(r.charged,false);assert.equal(r.balance,15);
  r=await call('claim',aided,aidedProof);assert.equal(r.rewards[aided],1);assert.equal(r.balance,16);
  assert.equal((await call('claim',aided,aidedProof)).awarded,false);
  assert.equal((await call('buy2',aided)).charged,false);
  r=await call('status',aided);assert.equal(r.rewards[free],undefined);assert.equal(r.rewards[aided],1);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.deepEqual((await call('status',aided)).second_boosted,[]);
  await assert.rejects(call('buy2',aided),/Unknown vault/);
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.deepEqual(await q('select coins_delta,reason from public.reward_ledger where owner_id=$1 and reason like $2 order by coins_delta,reason',[user,'%'+aided]),[
  {coins_delta:-50,reason:'gem_vault_space2:'+aided},{coins_delta:-50,reason:'gem_vault_space:'+aided},{coins_delta:1,reason:'gem_vault_win:'+aided}
 ].sort((a,b)=>a.coins_delta-b.coins_delta|| (a.reason<b.reason?-1:1)));
});


test('higher-tier reservations randomize an immutable veil, Nefarious proof and rewards work',async()=>{
 const {findCandidate,candidate}=await import('../js/gem-vault-generator.js');
 const user=randomUUID(),stranger=randomUUID();
 await q('insert into auth.users values ($1),($2)',[user,stranger]);
 await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,0,100,now()),($2,0,100,now())',[user,stranger]);
 await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values ($1,110,'test_fixture')",[user]);
 // Historical rows, including pending old draws, are explicitly clear.
 const legacy='draw-'+randomUUID();
 await q("insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,board) values ($1,$2,'Diabolical',123,'[]')",[legacy,user]);
 // Preserve exact v1 shapes for every existing seed/attempt.
 for(const grade of ['Gentle','Classic','Tricky','Fiendish','Diabolical'])for(const seed of [0,12345,4294967295]){
  const [{old,newer}]=await q('select bee.gem_vault_candidate_v1($1,$2,19) old,bee.gem_vault_candidate_v2($1,$2,19) newer',[seed,grade]);
  assert.deepEqual(old,newer);assert.deepEqual(newer,candidate(seed,grade,19));
 }
 const issue=(id,grade,attempt=null,moves=null)=>q('select public.gem_vault_draw($1,$2,$3,$4::jsonb) v',[id,grade,attempt,moves===null?null:JSON.stringify(moves)]).then(x=>x[0].v);
 const call=(action,id,moves=null)=>q('select public.gem_vault($1,$2,$3::jsonb,50) v',[action,id,moves===null?null:JSON.stringify(moves)]).then(x=>x[0].v);
 await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
 try{
  assert.equal((await issue(legacy.slice(5),'Diabolical')).veil,0);
  await q('select setseed(0.123)');
  for(const grade of ['Gentle','Classic','Tricky','Fiendish','Diabolical','Nefarious']){
   const modes=new Set();let selected;
   for(let i=0;i<36;i++){
    const id=randomUUID(),row=await issue(id,grade);modes.add(row.veil);selected??=row;
    assert.deepEqual(await issue(id,grade),row);
   }
   assert.deepEqual([...modes].sort(),['Gentle','Classic'].includes(grade)?[0]:[0,1,2]);
   if(grade!=='Nefarious')continue;
   const result=findCandidate(selected.seed,grade);assert.ok(result);
   const registered=await issue(selected.id.slice(5),grade,result.attempt,result.proof);
   assert.equal(registered.veil,selected.veil);assert.deepEqual(registered.board,result.board);
   assert.deepEqual(await issue(selected.id.slice(5),grade),registered);
   const r=await call('claim',registered.id,result.proof);assert.equal(r.balance,115);assert.equal(r.rewards[registered.id],5);
   assert.equal((await call('claim',registered.id,result.proof)).awarded,false);
   const id=randomUUID(),aided=await issue(id,grade),proof=findCandidate(aided.seed,grade);
   const board=await issue(id,grade,proof.attempt,proof.proof);
   assert.equal((await call('buy',board.id)).balance,65);
   assert.equal((await call('buy2',board.id)).balance,15);
   assert.equal((await call('buy2',board.id)).charged,false);
   assert.equal((await call('claim',board.id,proof.proof)).rewards[board.id],1);
   await q("select set_config('request.jwt.claim.sub',$1,false)",[stranger]);
   await assert.rejects(issue(id,grade),/Unknown vault draw/);
   await assert.rejects(call('buy2',board.id),/Unknown vault/);
  }
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
});

test('Vault task offers are owner-bound, stable, location-filtered, and unlock two spaces through ordinary completion',async()=>{
 const {candidate,solveCandidate}=await import('../js/gem-vault-generator.js');
 const user=randomUUID(),draw=randomUUID(),id='draw-'+draw,seed=2473196986,attempt=2,grade='Diabolical';
 const b=candidate(seed,grade,attempt),proof=solveCandidate(b);
 await q('insert into auth.users values ($1)',[user]);
 await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,0,100,now())',[user]);
 const makeTask=async(title,difficulty='tiny',location=null,planned=null,activity=null)=> (await q(
  "insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location,planned_on,activity_id) values($1,$2,$3,2,$4,$5,$6) returning id",
  [user,title,difficulty,location,planned,activity]))[0].id;
 const makePoss=async(title,property,size='tiny',active=true)=> (await q(
  'insert into public.activity_catalog(owner_id,title,property,suggested_difficulty,active) values($1,$2,$3,$4,$5) returning id',
  [user,title,property,size,active]))[0].id;
 const brush=await makeTask('Brush teeth','tiny','Bathroom');
 const dishes=await makePoss('Wash dishes','Both','medium');
 await makePoss('Williamsburg windows','Williamsburg');
 const linked=await makePoss('Williamsburg floor','Williamsburg');await makeTask('Williamsburg floor','tiny','Kitchen',null,linked);
 await makeTask('Future task','tiny',null,'2099-01-01');
 await makeTask('Wrong property','tiny','Williamsburg bedroom');
 await makeTask('Huge task','large');
 await makePoss('Inactive task','Florence','tiny',false);
 await makePoss('Brush teeth','Florence'); // Never offer the same chore twice.
 await q("insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,board) values($1,$2,$3,$4,'[]')",[id,user,grade,seed]);
 const issue=(pref='Florence',register=true)=>q('select public.gem_vault_draw_with_tasks($1,$2,$3,$4::jsonb,$5) v',[draw,grade,register?attempt:null,register?JSON.stringify(proof):null,pref]).then(x=>x[0].v);
 const call=(action,level=id,moves=null)=>q('select public.gem_vault($1,$2,$3::jsonb) v',[action,level,moves?JSON.stringify(moves):null]).then(x=>x[0].v);
 await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
 let offers;
 try{
  assert.deepEqual((await issue('Florence',false)).task_offers,[]);
  const registered=await issue();offers=registered.task_offers;
  assert.deepEqual(offers.map(o=>o.title).sort(),['Brush teeth','Wash dishes']);
  assert.deepEqual((await issue('Williamsburg')).task_offers,offers,'retry cannot reroll or switch property');
  assert.deepEqual((await call('status')).task_offers,offers);
  await assert.rejects(q('select * from bee.play_task_offers'),/permission denied/);
  await assert.rejects(call('task2'),/requires Diabolical or Nefarious and the first purchase/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.deepEqual((await call('status')).task_offers,[]);
  await assert.rejects(call('task1'),/Unknown vault/);
  await assert.rejects(issue(),/Unknown vault draw/);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
  const first=await call('task1');assert.equal(first.task_redeemed,true);assert.equal(first.charged,false);
  assert.equal(first.balance,offers[0].title==='Brush teeth'?2:5);assert.deepEqual(first.boosted,[id]);
  assert.equal((await call('task1')).task_redeemed,false);
  // If the real task is the second offer, do it elsewhere first; the slot
  // should recognize the completion without rewriting notes or paying twice.
  if(offers[1].title==='Brush teeth')await q("select public.complete_task_with_notes($1,'Outside the game')",[brush]);
  const second=await call('task2');assert.equal(second.task_redeemed,true);assert.equal(second.charged,false);
  assert.equal(second.balance,7);assert.deepEqual(second.second_boosted,[id]);
  assert.equal((await call('task2')).task_redeemed,false);
  const won=await call('claim',id,proof);assert.equal(won.rewards[id],1);assert.equal(won.balance,8);
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 const tasks=await q("select title,status,activity_id,completion_notes from public.tasks where owner_id=$1 and status='completed' order by title",[user]);
 assert.equal(tasks.length,2);assert.equal(tasks[0].title,'Brush teeth');assert.equal(tasks[1].activity_id,dishes);
 if(offers[1].title==='Brush teeth')assert.equal(tasks[0].completion_notes,'Outside the game');
 assert.equal((await q("select times_done from public.activity_catalog where id=$1",[dishes]))[0].times_done,1);
 assert.deepEqual((await q("select coins_delta from public.reward_ledger where owner_id=$1 order by coins_delta",[user])).map(x=>x.coins_delta),[1,2,5]);
});

test('Vault task offers do not reroll an empty pool or complete a stale/reused task',async()=>{
 const {candidate}=await import('../js/gem-vault-generator.js');
 const user=randomUUID(),seed=2473196986,attempt=2,grade='Diabolical',b=candidate(seed,grade,attempt);
 await q('insert into auth.users values ($1)',[user]);
 await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values ($1,0,100,now())',[user]);
 const draws=[randomUUID(),randomUUID(),randomUUID()];
 for(const d of draws)await q('insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values($1,$2,$3,$4,$5,$6::jsonb)',['draw-'+d,user,grade,seed,attempt,JSON.stringify(b)]);
 const offer=(d,p='Florence')=>q('select public.gem_vault_draw_with_tasks($1,$2,null,null,$3) v',[d,grade,p]).then(x=>x[0].v.task_offers);
 const redeem=d=>q("select public.gem_vault('task1',$1,null) v",['draw-'+d]).then(x=>x[0].v);
 await db.exec('set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
 try{
  assert.deepEqual(await offer(draws[0]),[]);
  const [{id:task}]=await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) values($1,'Williamsburg cleaning','tiny',2,'Williamsburg') returning id",[user]);
  assert.deepEqual(await offer(draws[0],'Williamsburg'),[]);
  assert.equal((await offer(draws[1],'Williamsburg'))[0].title,'Williamsburg cleaning');
  assert.equal((await offer(draws[2],'Anywhere'))[0].title,'Williamsburg cleaning');
  await q("update public.tasks set title='Changed task' where id=$1",[task]);
  await assert.rejects(redeem(draws[1]),/no longer available/);
  await q("update public.tasks set title='Williamsburg cleaning' where id=$1",[task]);
  assert.equal((await redeem(draws[1])).balance,2);
  await assert.rejects(redeem(draws[2]),/no longer available/);
  const status=(await q("select public.gem_vault('status',$1,null) v",['draw-'+draws[2]]))[0].v;
  assert.deepEqual(status.boosted,[]);
 }finally{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");}
 assert.equal((await q("select count(*)::int n from public.reward_ledger where owner_id=$1",[user]))[0].n,1);
});
