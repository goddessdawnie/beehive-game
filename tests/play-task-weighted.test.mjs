import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {candidate} from '../js/gem-vault-generator.js';

test('boost task weights respect the Eastern Anytime boundary without changing eligibility, and both menu paths share the weighted draw',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 const snapshot=()=>q("select to_jsonb(b)-'pull_slots'-'pull_started_at'-'assistance_granted_at' batch,(select jsonb_agg(to_jsonb(o)-'detail'-'category'-'source_updated_at' order by o.slot) from bee.play_task_offers o where o.owner_id=b.owner_id and o.game_key=b.game_key and o.instance_id=b.instance_id) offers from bee.play_task_batches b where b.owner_id=$1 and b.game_key='legacy-game'",[other]);
 let before;
 try{
  await initializeFixture(db,owner,other,{beforeMigration:async(_,path)=>{
   if(!path.endsWith('_play_task_weighted_selection.sql'))return;
   await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) values($1,'Legacy other-owner task','tiny',2)",[other]);
   await q("select bee.play_task_reserve($1,'legacy-game','legacy-instance','Anywhere',1)",[other]);
   before=await snapshot();
  }});
  assert.ok(before?.length);
  assert.deepEqual(await snapshot(),before,'existing offer snapshot is not changed by migration');
  const weight=async(source,due,plan,now)=>(await q('select bee.play_task_boost_weight($1,$2,$3,$4) weight',[source,due,plan,now]))[0].weight;
  // 04:59 UTC is still December 30 in Eastern winter time; 05:00
  // flips the matching Today plan to Anytime, not to overdue.
  const pre='2026-12-31T04:59:00Z',post='2026-12-31T05:00:00Z';
  assert.equal(await weight('task','2026-12-31T04:58:59Z','2026-12-30',pre),3);
  assert.equal(await weight('task',pre,null,pre),1,'not overdue at exact due instant');
  assert.equal(await weight('task','2026-12-31T05:01:00Z',null,pre),1);
  assert.equal(await weight('task',null,'2026-12-30',pre),1);
  assert.equal(await weight('task',null,'2026-12-30',post),1.5);
  assert.equal(await weight('task',null,null,pre),1.5);
  assert.equal(await weight('task',null,'2026-12-29',pre),1.5);
  assert.equal(await weight('possibility',null,null,pre),1);
  // Summer boundary is one hour earlier in UTC.
  assert.equal(await weight('task',null,'2026-07-01','2026-07-02T03:59:00Z'),1);
  assert.equal(await weight('task',null,'2026-07-01','2026-07-02T04:00:00Z'),1.5);
  for(const role of ['anon','authenticated','service_role']){
   const priv=(await q("select has_function_privilege($1,'bee.play_task_pick_boost(uuid,text,integer,text,text)','execute') picker,has_function_privilege($1,'bee.play_task_boost_weight(text,timestamptz,date,timestamptz)','execute') weight",[role]))[0];
   assert.deepEqual(priv,{picker:false,weight:false});
  }
  await q("update public.pet_state set care_points=0 where owner_id=$1",[owner]);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,30,'fixture')",[owner]);
  await q(`insert into public.tasks(owner_id,title,difficulty,reward_coins,due_at,planned_on,task_location) values
   ($1,'Overdue task','tiny',2,now()-interval '1 day',null,'Florence'),
   ($1,'Anytime task','tiny',2,null,null,'Florence'),
   ($1,'Past plan task','tiny',2,null,(now() AT TIME ZONE 'America/New_York')::date-1,'Florence'),
   ($1,'Today task','tiny',2,null,(now() AT TIME ZONE 'America/New_York')::date,'Florence'),
   ($1,'Future task','tiny',2,now()+interval '3 days',null,'Florence'),
   ($1,'Future plan','tiny',2,null,(now() AT TIME ZONE 'America/New_York')::date+1,'Florence'),
   ($1,'Wrong location','tiny',2,null,null,'Williamsburg'),
   ($1,'Large task','large',8,null,null,'Florence')`,[owner]);
  await q("insert into public.activity_catalog(owner_id,title,property,suggested_difficulty) values($1,'Available possibility','Both','tiny'),($1,'Anytime task','Both','tiny'),($1,'Wrong place possibility','Williamsburg','tiny')",[owner]);
  const pick=async(count,game=null,instance=null)=>q('select * from bee.play_task_pick_boost($1,\'Florence\',$2,$3,$4) order by draw_order',[owner,count,game,instance]);
  const eligible=await pick(16);
  const titles=['Anytime task','Available possibility','Overdue task','Past plan task','Today task'];
  assert.deepEqual(eligible.map(x=>x.title).sort(),titles);
  assert.equal(eligible.find(x=>x.title==='Anytime task').source,'task');
  assert.deepEqual(eligible.map(x=>Number(x.draw_order)),[1,2,3,4,5]);
  // Fixed seed + very wide bounds: this independently exercises candidate
  // weights in actual SQL sampling, while making rare random runs non-flaky.
  // A distinct, nonexistent exclusion ID forces each lateral draw to rerun.
  await q('select setseed(0.3657)');
  const counts=Object.fromEntries((await q(`select p.title,count(*)::int n from generate_series(1,1000) g
   cross join lateral bee.play_task_pick_boost($1,'Florence',1,'unused-game',g::text) p group by p.title`,[owner])).map(x=>[x.title,x.n]));
  assert.equal(Object.values(counts).reduce((n,x)=>n+x,0),1000);
  assert.ok(counts['Overdue task']>=300&&counts['Overdue task']<=450,JSON.stringify(counts));
  for(const t of ['Anytime task','Past plan task'])assert.ok(counts[t]>=140&&counts[t]<=240,JSON.stringify(counts));
  for(const t of ['Today task','Available possibility'])assert.ok(counts[t]>=75&&counts[t]<=175,JSON.stringify(counts));
  // Since weight is finite, even the lowest priority can lead a draw.
  // No category is inserted compulsorily.
  const toOffers=rows=>rows.map((r,i)=>({slot:i+1,title:r.title,difficulty:r.difficulty}));
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const authenticatedCall=async(fn)=>{
   await db.exec('set role authenticated');
   try{return await fn();}
   finally{await db.exec('reset role');}
  };
  const nonogram=(action,instance=null,{location='Florence',version=null,cost=null,request=null}={})=>authenticatedCall(()=>q('select public.nonogram($1,$2,$3,null,$4,null,$5,$6) v',[action,instance,location,cost,version,request]).then(r=>r[0].v));
  const first=await nonogram('prepare');
  // Compare exact seeded output of picker with the actual player entrypoint.
  await q('select setseed(0.421)');
  const expected=toOffers(await pick(3));
  await q('select setseed(0.421)');
  const pending=await nonogram('prepare',first.instance_id);
  assert.deepEqual(pending.task_offers,expected);
  assert.deepEqual((await nonogram('prepare',first.instance_id,{location:'Williamsburg'})).task_offers,expected);
  await q('select setseed(0.217)');
  const fresh=await pick(3,'nonogram',pending.pending_id);
  assert.equal(fresh.length,2);
  await q('select setseed(0.217)');
  const rerolled=await nonogram('reroll',pending.pending_id,{version:pending.menu_version,cost:10,request:randomUUID()});
  assert.deepEqual(rerolled.task_offers,toOffers([...fresh,expected[0]]));
  assert.equal(rerolled.balance,20);assert.equal(rerolled.menu_version,1);
  assert.equal(rerolled.reroll_charged,true);
  // Verify the other deployed game wrapper also uses the shared picker.
  const vault='draw-'+randomUUID(),seed=2473196986,attempt=2,grade='Tricky';
  await q("insert into bee.gem_vault_catalog(level_id,owner_id,grade,seed,attempt,board) values($1,$2,$3,$4,$5,$6::jsonb)",[vault,owner,grade,seed,attempt,JSON.stringify(candidate(seed,grade,attempt))]);
  await q('select setseed(0.513)');
  const vaultExpected=toOffers(await pick(3));
  await q('select setseed(0.513)');
  const vaultResponse=await authenticatedCall(()=>q("select public.gem_vault_draw_with_tasks($1,'Tricky',2,null,'Florence') v",[vault.slice(5)]).then(r=>r[0].v));
  assert.deepEqual(vaultResponse.task_offers,vaultExpected);
  assert.deepEqual(await snapshot(),before);
  assert.equal((await q("select count(*)::int n from public.tasks where owner_id=$1 and status='completed'",[owner]))[0].n,0);
  assert.equal((await q("select count(*)::int n from public.reward_ledger where owner_id=$1 and reason like 'play_task_reroll:%'",[owner]))[0].n,1);
  // Cryptogram still draws by its own task-only/deadline policy and seeded
  // selection, not the new boost weights.
  const cryptogram=await q("select title,source,priority from bee.play_task_candidates($1,'Anywhere','cryptogram') order by title",[owner]);
  assert.ok(!cryptogram.some(x=>x.title==='Overdue task'));
  assert.ok(cryptogram.some(x=>x.title==='Anytime task'&&x.source==='task'&&x.priority===1));
 } finally{await db.close();}
});
