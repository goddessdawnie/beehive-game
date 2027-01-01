import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {enrichTaskMenu} from '../js/play-task-exchange.js';

test('mixed task pulls independently target 30% of slots; generated menu is owner scoped, versioned, and atomic',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,values=[])=>(await db.query(sql,values)).rows;
 const rpc=async(name,args)=>(await q('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') v',args))[0].v;
 const auth=async(fn)=>{await db.exec('set role authenticated');try{return await fn();}finally{await db.exec('reset role');}};
 try{
  await initializeFixture(db,owner,other);
  await q('select setseed(0.421)');
  const distribution=await q("select cardinality(bee.task_pull_slots('mixed',ARRAY[1,2,3])) n from generate_series(1,1000)");
  const count=distribution.reduce((n,x)=>n+x.n,0);assert.ok(count>810&&count<990,count);
  assert.ok(distribution.some(x=>x.n===0)&&distribution.some(x=>x.n===3));
  assert.deepEqual((await q("select bee.task_pull_slots('existing',ARRAY[1,2,3]) v"))[0].v,[]);
  assert.deepEqual((await q("select bee.task_pull_slots('generated',ARRAY[1,2,3]) v"))[0].v,[1,2,3]);
  for(const role of ['anon','authenticated','service_role']){
   const v=(await q("select has_function_privilege($1,'public.task_pull_begin(uuid,text,text,integer)','execute') start,has_function_privilege($1,'public.task_pull_finish(uuid,text,text,integer,jsonb)','execute') finish",[role]))[0];
   assert.deepEqual(v,{start:role==='service_role',finish:role==='service_role'});
  }
  const titles=['Wipe kitchen counter','Wash a cup','Brush hair','Clean kibble bowl','Refill water bottle','Empty a wastebasket'];
  for(const title of titles)await q("insert into tasks(owner_id,title,difficulty,reward_coins,task_category,task_location) values($1,$2,'tiny',2,'cleaning','Florence')",[owner,title]);
  const creative=(await q("insert into activity_catalog(owner_id,title,category,suggested_difficulty,property) values($1,'Make a paper pocket','creative','tiny','Florence') returning id",[owner]))[0].id;
  const direct=await q("select title from bee.task_pull_candidates($1,'Florence','boost','existing')",[owner]);
  assert.ok(!direct.some(x=>x.title==='Make a paper pocket'));
  assert.ok((await q("select source_id from bee.task_pull_candidates($1,'Florence','boost','generated')",[owner])).some(x=>x.source_id===creative));
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const nonogram=(action,instance=null,slot=null,version=null)=>auth(()=>rpc('nonogram',[action,instance,'Florence',slot,null,null,version,null]));
  const first=await nonogram('prepare');const pending=await nonogram('prepare',first.instance_id);
  const id=pending.pending_id,v=pending.menu_version;
  const before= (await q('select count(*)::int n from tasks where owner_id=$1',[owner]))[0].n;
  // Isolated test fixture makes the probabilistic generation deterministic.
  await q("update bee.play_task_batches set pull_slots=ARRAY[1,2] where owner_id=$1 and instance_id=$2",[owner,id]);
  assert.equal(await rpc('task_pull_begin',[other,'nonogram',id,v]),null);
  const start=await rpc('task_pull_begin',[owner,'nonogram',id,v]);assert.ok(start.reserved);
  assert.deepEqual(start.slots,[1,2]);
  assert.equal((await rpc('task_pull_begin',[owner,'nonogram',id,v])).reserved,false);
  const c=start.candidates.find(x=>x.source_id===creative);assert.ok(c);
  const generated={title:'Fold a clean dish towel',detail:'My royal linen awaits.',category:'household',difficulty:'tiny'};
  const linked={...c,detail:'A useful little pocket for your journal.'};
  const output=await rpc('task_pull_finish',[owner,'nonogram',id,v,JSON.stringify([generated,linked])]);
  assert.equal(output.menu_version,v+1);
  assert.deepEqual(output.task_offers[0],{slot:1,title:generated.title,difficulty:'tiny',detail:generated.detail});
  assert.deepEqual(output.task_offers[1],{slot:2,title:linked.title,difficulty:'tiny',detail:linked.detail});
  assert.deepEqual(await rpc('task_pull_finish',[owner,'nonogram',id,v,JSON.stringify([generated,linked])]),output);
  assert.equal((await q('select count(*)::int n from tasks where owner_id=$1',[owner]))[0].n,before);
  await assert.rejects(nonogram('task',id,1,v),/Task menu changed/);
  const won=await nonogram('task',id,1,v+1);assert.ok(won.task_redeemed);
  const rows=await q("select id,status,task_origin,instructions,task_location from tasks where owner_id=$1 and title=$2",[owner,generated.title]);
  assert.deepEqual(rows.map(({id,...r})=>r),[{status:'completed',task_origin:'kae',instructions:generated.detail,task_location:'Florence'}]);
  assert.equal((await q("select sum(coins_delta)::int n from reward_ledger where owner_id=$1 and task_id=$2",[owner,rows[0].id]))[0].n,2);
  const repeat=await nonogram('task',id,1,v+1);assert.equal(repeat.instance_id,won.instance_id);
  assert.equal((await q("select count(*)::int n from tasks where owner_id=$1 and title=$2",[owner,generated.title]))[0].n,1);
  // Provider failure or invalid batch must preserve the fallback menu,
  // including when one of two generated choices would otherwise be valid.
  const next=await nonogram('prepare',won.instance_id),id2=next.pending_id,v2=next.menu_version;
  await q("update bee.play_task_batches set pull_slots=ARRAY[1,2] where owner_id=$1 and instance_id=$2",[owner,id2]);
  await rpc('task_pull_begin',[owner,'nonogram',id2,v2]);
  const failed=await rpc('task_pull_finish',[owner,'nonogram',id2,v2,JSON.stringify([{...generated,title:'Wipe a shelf edge'},{...generated,title:'Wrong size',difficulty:'ugh'}])]);
  assert.deepEqual(failed,{menu_version:v2,task_offers:next.task_offers});
  assert.equal((await rpc('task_pull_begin',[owner,'nonogram',id2,v2])).reserved,false);
  // Quote engine generated existing link: original task identity and normal
  // bonus survive, and the Kae detail doesn't appear before solving.
  const quote=randomUUID(),hash='7'.repeat(64),source=(await q("select id,title,difficulty from tasks where owner_id=$1 and title='Brush hair'",[owner]))[0];
  const reservation=await rpc('cryptogram_reserve_creative',[owner,quote,4]);
  assert.ok(reservation.candidates.some(x=>x.source_id===source.id));
  assert.equal(await rpc('cryptogram_finish_task_pull',[owner,quote,hash,source.title,'Attend to your royal coiffure.','personal care','tiny','task',source.id,reservation.candidates.find(x=>x.source_id===source.id).source_updated_at]),true);
  await assert.rejects(rpc('cryptogram_task_action',[owner,quote,'complete']),/Decode/);
  const claim=await rpc('cryptogram_claim',[owner,quote,4,hash,true]);assert.equal(claim.task_detail,'Attend to your royal coiffure.');
  const completed=await rpc('cryptogram_task_action',[owner,quote,'complete']);assert.equal(completed.task_id,source.id);assert.equal(completed.bonus,true);
  assert.equal((await q('select count(*)::int n from tasks where owner_id=$1 and title=$2',[owner,source.title]))[0].n,1);
 }finally{await db.close();}
});
test('client merges only authoritative menu version/options and preserves game state on AI failure',async()=>{
 const initial={menu_version:0,task_offers:[{slot:1,title:'Original',difficulty:'tiny'}],balance:100,pending_id:'p'};
 const result=await enrichTaskMenu(initial,'nonogram','p',async args=>{assert.deepEqual(args,{game:'nonogram',instance:'p',version:0});return {menu_version:1,task_offers:[{slot:1,title:'New',difficulty:'tiny',detail:'Dragon says so.'}],balance:0};});
 assert.deepEqual(result,{...initial,menu_version:1,task_offers:[{slot:1,title:'New',difficulty:'tiny',detail:'Dragon says so.'}]});
 assert.equal(await enrichTaskMenu(initial,'nonogram','p',async()=>{throw Error('offline');}),initial);
});
