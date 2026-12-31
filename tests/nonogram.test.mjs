import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {installedGames} from '../js/game-registry.js';
import {analyzeBinaryNonogram,encodePictureGrid} from '../js/picture-grid.js';
import {nonogramPuzzle,nonogramMarkColor,validMarks,proofFor,nonogramSolved,setMark,strokeValue,strokeCells,restoreNonogram,nonogramLineProgress,nonogramClueProgress,autoCrossNonogram,restoreAssistedNonogram} from '../js/nonogram.js';

const catalog=(await Promise.all((await readdir('assets/picture-grids')).filter(f=>f.endsWith('.json')).map(async f=>JSON.parse(await readFile('assets/picture-grids/'+f,'utf8'))))).flat().filter(g=>g.binaryNonogram==='solved');
const map=new Map(catalog.map(g=>[g.id,g]));
test('all catalog masks are uniquely certified; clue/mark proof does not require redundant X marks',()=>{
 assert.equal(catalog.length,64);
 for(const g of catalog){
  const p=nonogramPuzzle(g);
  assert.equal(analyzeBinaryNonogram(g).status,'solved');
  assert.equal(nonogramSolved(p,p.proof),true);
  assert.equal(nonogramSolved(p,p.proof.replaceAll('0','2')),true);
  const changed=(p.proof[0]==='0'?'1':'0')+p.proof.slice(1);
  assert.equal(nonogramSolved(p,changed),false);
  assert.equal(nonogramSolved(p,'x'+p.proof.slice(1)),false);
 }
});
test('filled cells gradually show true colors; wrong fills look ordinary and other marks reveal nothing',()=>{
 for(const grid of catalog){
  const puzzle=nonogramPuzzle(grid);
  for(let i=0;i<puzzle.colors.length;i++){
   const actual=puzzle.colors[i],shown=nonogramMarkColor(puzzle,i,1);
   assert.ok(puzzle.foregroundPalette.includes(shown),'every attempted fill uses a real foreground color');
   if(actual)assert.equal(shown,actual,'correct fill reveals true color');
   else assert.equal(shown,nonogramMarkColor(puzzle,i,1),'wrong fill is deterministic, not an error color');
   assert.equal(nonogramMarkColor(puzzle,i,0),null);
   assert.equal(nonogramMarkColor(puzzle,i,2),null);
   assert.equal(nonogramMarkColor(puzzle,i,0,true),actual,'solution renders exact colors');
  }
  assert.equal(nonogramSolved(puzzle,puzzle.proof),true);
 }
});
test('clue confirmation uses distinct exact-position runs; shifted, extra and overlong fills cannot complete a line',()=>{
 const target='01101100';
 assert.deepEqual(nonogramLineProgress(target,'01100000'),{matches:[true,false],complete:false});
 assert.deepEqual(nonogramLineProgress(target,'00001100'),{matches:[false,true],complete:false});
 assert.deepEqual(nonogramLineProgress(target,'11001100'),{matches:[false,true],complete:false});
 assert.deepEqual(nonogramLineProgress(target,'01111100'),{matches:[false,false],complete:false});
 assert.deepEqual(nonogramLineProgress(target,'01101101'),{matches:[true,true],complete:false});
 assert.deepEqual(nonogramLineProgress(target,'21121122'),{matches:[true,true],complete:true});
 assert.deepEqual(nonogramLineProgress('000','020'),{matches:[true],complete:true});
 assert.deepEqual(nonogramLineProgress('000','010'),{matches:[false],complete:false});
});
test('fully correct rows and columns cross only unknown blanks; new/old saves retain their fill proof and meaningful undo history',()=>{
 const puzzle={width:4,height:3,proof:'0110'+'0000'+'1001'};
 const initial='0000'+'0000'+'0000';
 const baseline='0000'+'2222'+'0000';
 const partial='0110'+'0000'+'0000';
 const crossed='2112'+'2222'+'0220';
 assert.equal(autoCrossNonogram(puzzle,initial),baseline,'zero clues become baseline crosses');
 assert.equal(autoCrossNonogram(puzzle,partial),crossed,'one completed row and two completed columns apply together');
 assert.equal(proofFor(crossed),partial,'Automatic crosses never alter proof');
 const wrong='0111'+'0000'+'0000';
 assert.equal(autoCrossNonogram(puzzle,wrong),'0111'+'2222'+'0220','wrong fill preserved; its incomplete line is not crossed');
 assert.deepEqual(nonogramClueProgress(puzzle,crossed).rows.map(r=>r.complete),[true,true,false]);
 assert.deepEqual(nonogramClueProgress(puzzle,crossed).columns.map(r=>r.complete),[false,true,true,false]);
 assert.deepEqual(restoreAssistedNonogram(null,'fresh',puzzle),{baseline,marks:baseline,history:[]});
 // Legacy snapshots differing only by a zero-line X collapse; meaningful
 // prior moves remain intact, and old proof cannot accidentally become solved.
 const old={instance:'same',marks:partial,history:[initial,baseline,'0100'+'0000'+'0000']};
 const restored=restoreAssistedNonogram(old,'same',puzzle);
 assert.deepEqual(restored,{baseline,marks:crossed,history:[baseline,autoCrossNonogram(puzzle,old.history.at(-1))]});
 assert.equal(nonogramSolved(puzzle,restored.marks),false);
 assert.deepEqual(restoreAssistedNonogram({...restored,instance:'same'},'same',puzzle),restored,'normalized local save is stable');
 const move=autoCrossNonogram(puzzle,baseline.slice(0,1)+'11'+baseline.slice(3));
 assert.equal(move,crossed);
 assert.deepEqual(restoreAssistedNonogram({instance:'same',marks:move,history:[baseline]},'same',puzzle).history,[baseline],'one initiating move and all added crosses share one undo baseline');
});
test('all certified pictures get only true blank baseline crosses and every final clue confirms',()=>{
 for(const grid of catalog){
  const puzzle=nonogramPuzzle(grid),initial=restoreAssistedNonogram(null,'new',puzzle);
  assert.equal(nonogramSolved(puzzle,initial.marks),false);
  assert.equal(proofFor(initial.marks),'0'.repeat(puzzle.proof.length));
  assert.ok(Array.from(initial.marks).every((v,i)=>v!=='2'||puzzle.proof[i]==='0'));
  assert.deepEqual(initial.history,[]);
  const final=autoCrossNonogram(puzzle,puzzle.proof),state=nonogramClueProgress(puzzle,final);
  assert.equal(final,puzzle.proof.replaceAll('0','2'));
  assert.ok([...state.rows,...state.columns].every(line=>line.complete&&line.matches.every(Boolean)));
 }
});
test('fill/X/clear toggle and drag paint, validate local restore and cap history',()=>{
 let marks='000000';marks=setMark(marks,1,1);marks=setMark(marks,2,2);
 assert.equal(marks,'012000');assert.equal(proofFor(marks),'010000');
 assert.equal(strokeValue(marks,1,1),0);assert.equal(strokeValue(marks,1,2),2);
 assert.equal(strokeValue(marks,2,2),0);assert.equal(strokeValue(marks,0,0),0);
 assert.equal(setMark(marks,10,1),marks);assert.equal(validMarks('333333',6),false);
 assert.deepEqual(strokeCells(0,3,4),[0,1,2,3]);assert.deepEqual(strokeCells(0,15,4),[0,5,10,15]);
 assert.deepEqual(strokeCells(15,0,4),[15,10,5,0]);assert.deepEqual(strokeCells(3,15,4),[3,7,11,15]);
 assert.deepEqual(restoreNonogram({instance:'old',marks},'new',6),{marks:'000000',history:[]});
 assert.deepEqual(restoreNonogram({instance:'id',marks,history:['000000','bad']},'id',6),{marks,history:['000000']});
 assert.equal(restoreNonogram({instance:'id',marks,history:Array(150).fill(marks)},'id',6).history.length,100);
});
test('Nonogram owner-scoped first free draw, atomic 50-coin and task unlocks, stale menu/quote, distinct win reward and automatic shared refill',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
 const auth=async(who)=>{await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[who]);await db.exec('set role authenticated');};
 const call=(action,instance=null,{location='Florence',slot=null,cost=null,marks=null,version=null,reroll=null}={})=>q('select public.nonogram($1,$2,$3,$4,$5,$6,$7,$8) v',[action,instance,location,slot,cost,marks,version,reroll]).then(rows=>rows[0].v);
 try{
  await initializeFixture(db,owner,other);
  const sqlCatalog=await q('select picture_id,category,mask from bee.nonogram_catalog');
  assert.equal(sqlCatalog.length,catalog.length);
  assert.equal((await q('select count(*)::int n from bee.picture_grid_library'))[0].n,82);
  for(const row of sqlCatalog){
   assert.equal(row.category,map.get(row.picture_id).category);
   assert.equal(row.mask,nonogramPuzzle(map.get(row.picture_id)).proof);
  }
  await q('update public.pet_state set care_points=0 where owner_id=$1',[owner]);
  await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[other]);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,5000,'fixture')",[owner]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) SELECT $1,'Accessible task '||i,'tiny',2,'Florence' FROM generate_series(1,6) i",[owner]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) values($1,'Williamsburg-only task','tiny',2,'Williamsburg')",[owner]);
  await auth(owner);
  assert.equal((await call('status')).instance_id,null);
  assert.equal((await call('status')).balance,5000);
  const first=await call('prepare');
  assert.deepEqual(first.picture_grid,map.get(first.picture_id));
  assert.deepEqual((await q('select public.picture_grid_read($1) v',[first.picture_id]))[0].v,map.get(first.picture_id));
  await assert.rejects(q('select public.picture_grid_reserve_refill($1,$2)',[owner,'nonogram']),/permission denied/);
  assert.ok(first.instance_id);assert.equal(first.seen_count,1);assert.equal(first.balance,5000);
  assert.equal(first.catalog_count,64);assert.equal(first.coin_cost,50);assert.equal(first.reroll_cost,10);
  assert.deepEqual(await call('prepare'),first,'First draw retry is free and stable');
  await assert.rejects(call('claim',first.instance_id,{marks:'0'.repeat(256)}),/Not a completed nonogram/);
  const firstMask=nonogramPuzzle(map.get(first.picture_id)).proof;
  const win=await call('claim',first.instance_id,{marks:firstMask});assert.equal(win.awarded,true);assert.equal(win.balance,5001);
  assert.equal((await call('claim',first.instance_id,{marks:firstMask})).awarded,false);
  const pending=await call('prepare',first.instance_id);
  assert.equal(pending.instance_id,first.instance_id);assert.ok(pending.pending_id);assert.equal(pending.task_offers.length,3);
  assert.ok(pending.task_offers.every(t=>t.title.startsWith('Accessible task')));
  assert.deepEqual(await call('prepare',first.instance_id,{location:'Williamsburg'}),pending);
  await assert.rejects(call('buy',pending.pending_id,{cost:5}),/price changed/);
  assert.equal((await call('status')).balance,5001);
  assert.equal((await call('status')).instance_id,first.instance_id);
  const reroll=randomUUID();
  const rerolled=await call('reroll',pending.pending_id,{cost:10,version:pending.menu_version,reroll});
  assert.equal(rerolled.reroll_charged,true);assert.equal(rerolled.balance,4991);
  assert.equal(rerolled.menu_version,pending.menu_version+1);
  assert.ok(rerolled.task_offers.every(t=>!pending.task_offers.some(o=>o.title===t.title)));
  const rerollRetry=await call('reroll',pending.pending_id,{cost:10,version:pending.menu_version,reroll});
  assert.equal(rerollRetry.reroll_charged,false);assert.equal(rerollRetry.balance,4991);
  await assert.rejects(call('task',pending.pending_id,{slot:1,version:pending.menu_version}),/menu|version|changed/i);
  const second=await call('task',pending.pending_id,{slot:3,version:rerolled.menu_version});
  assert.notEqual(second.picture_id,first.picture_id);assert.equal(second.instance_id,pending.pending_id);
  assert.equal(second.task_redeemed,true);assert.equal(second.pending_id,null);assert.equal(second.balance,4993);
  assert.equal((await call('task',pending.pending_id,{slot:3,version:rerolled.menu_version})).balance,4993);
  const paidPending=await call('prepare',second.instance_id);
  const third=await call('buy',paidPending.pending_id,{cost:50});
  assert.equal(third.charged,true);assert.equal(third.balance,4943);
  assert.equal((await call('buy',paidPending.pending_id,{cost:5})).charged,false,'Lost response retry does not debit again');
  assert.equal((await call('status')).balance,4943);
  await assert.rejects(call('buy',pending.pending_id,{cost:50}),/no longer current/);
  await auth(other);
  assert.equal((await call('status')).instance_id,null);
  await assert.rejects(call('buy',paidPending.pending_id,{cost:50}),/Prepare a picture first/);
  await assert.rejects(q('select * from bee.nonogram_seen'),/permission denied/);
  await auth(owner);
  const seen=new Set([first.picture_id,second.picture_id,third.picture_id]);
  let current=third;
  while(seen.size<catalog.length){
   const next=await call('prepare',current.instance_id);
   current=await call('buy',next.pending_id,{cost:50});
   assert.ok(!seen.has(current.picture_id),'Unseen first cycle');
   seen.add(current.picture_id);
  }
  assert.equal(current.seen_count,current.catalog_count,'Last unseen picture is the refill trigger');
  const beforeRefill=current.balance, oldInstance=current.instance_id;
  await assert.rejects(call('prepare',oldInstance),/New pictures are being gathered/);
  assert.equal((await call('status')).balance,beforeRefill,'Do not charge or present tasks for a repeat');
  assert.equal((await call('status')).instance_id,oldInstance);
  assert.equal((await call('status')).pending_id,null);
  await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
  await db.exec('set role service_role');
  assert.equal((await q('select public.picture_grid_reserve_refill($1,$2) v',[other,'nonogram']))[0].v.reserved,false);
  const lease=(await q('select public.picture_grid_reserve_refill($1,$2) v',[owner,'nonogram']))[0].v;
  assert.equal(lease.reserved,true);assert.equal(lease.offset,2000);
  assert.equal((await q('select public.picture_grid_reserve_refill($1,$2) v',[owner,'nonogram']))[0].v.reserved,false,'Only one import in flight');
  const shape=encodePictureGrid({id:'atlas-0098765',title:'fixture square',category:'objects',tags:['fixture'],
    width:16,height:16,palette:[null,'#6a4186'],cells:Array.from({length:256},(_,i)=>Number(i%16>=4&&i%16<12&&Math.floor(i/16)>=4&&Math.floor(i/16)<12)),
    source:{collection:'pixel-art-atlas-1.4m',rowId:98765,license:'CC0-1.0',revision:'bf78f8c8cbafa6d07718111a94d41e2dd79ddaa7'},binaryNonogram:'solved'});
  assert.equal(analyzeBinaryNonogram(shape).status,'solved');
  const duplicate={...shape,id:'atlas-0098766',source:{...shape.source,rowId:98766}};
  const bad={...shape,id:'atlas-0098767',source:{...shape.source,rowId:98767},rows:['bad']};
  assert.equal((await q('select public.picture_grid_finish_refill($1,$2::jsonb,true) v',[randomUUID(),JSON.stringify([shape])]))[0].v.accepted,false);
  assert.deepEqual((await q('select public.picture_grid_finish_refill($1,$2::jsonb,true) v',[lease.token,JSON.stringify([shape,duplicate,bad])]))[0].v,{accepted:true,inserted:1});
  assert.equal((await q('select public.picture_grid_finish_refill($1,$2::jsonb,true) v',[lease.token,JSON.stringify([shape])]))[0].v.accepted,false);
  await auth(owner);
  assert.equal((await call('status')).catalog_count,65);
  const renewed=await call('prepare',oldInstance);
  current=await call('buy',renewed.pending_id,{cost:50});
  assert.equal(current.picture_id,shape.id);assert.deepEqual(current.picture_grid,shape);
  assert.equal(current.balance,beforeRefill-50);
  assert.equal((await call('claim',current.instance_id,{marks:nonogramPuzzle(shape).proof})).awarded,true);
  assert.equal((await call('claim',current.instance_id,{marks:nonogramPuzzle(shape).proof})).awarded,false);
  assert.deepEqual((await q('select public.picture_grid_read($1) v',[shape.id]))[0].v,shape);
  await auth(other);assert.deepEqual((await q('select public.picture_grid_read($1) v',[shape.id]))[0].v,shape,'Shared artwork available to another game/owner');
  await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");
  assert.equal((await q('select count(*)::int n from bee.nonogram_seen where owner_id=$1',[owner]))[0].n,65);
  assert.equal((await q("select next_offset from bee.picture_grid_refill_state"))[0].next_offset,2100);
  assert.equal((await q("select count(*)::int n from bee.play_task_offers where owner_id=$1 and game_key='nonogram' and completed_task_id is not null",[owner]))[0].n,1);
  assert.equal((await q("select count(*)::int n from public.reward_ledger where owner_id=$1 and reason like 'nonogram_win:%'",[owner]))[0].n,2);
  const games=(await q("select bee.read($1,'games','',null,25,0) v",[owner]))[0].v;
  assert.deepEqual(games.map(g=>g.game_key).sort(),[...installedGames].sort(),'database registry matches all source-installed games');assert.ok(games.some(g=>g.game_key==='nonogram'&&g.enabled));
  await q("select bee.command($1,$2,'game.set',$3::jsonb)",[owner,randomUUID(),JSON.stringify({game_key:'nonogram',enabled:false})]);
  assert.equal((await q("select bee.read($1,'games','',null,25,0) v",[owner]))[0].v.find(g=>g.game_key==='nonogram').enabled,false);
  assert.equal((await q("select bee.read($1,'games','',null,25,0) v",[other]))[0].v.find(g=>g.game_key==='nonogram').enabled,true);
  await db.exec('set role anon');
  await assert.rejects(call('status'),/permission denied/);
 }finally{await db.close();}
});
