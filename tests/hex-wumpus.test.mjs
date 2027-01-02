import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {caveCells,neighbors,clue,newHunt,deduction,move,shoot,rescue,rescueInstance,mark,validHunt} from '../js/hex-wumpus.js';

test('actual six-neighbor hex geometry; no wrap or diagonal square adjacency',()=>{
 assert.equal(caveCells(4).length,61);assert.equal(caveCells(3).length,37);
 assert.deepEqual(neighbors('0,0',4),['1,0','1,-1','0,-1','-1,0','-1,1','0,1']);
 for(const k of caveCells(4))for(const n of neighbors(k,4))assert.ok(neighbors(n,4).includes(k));
 assert.equal(neighbors('4,0',4).length,3);assert.ok(!neighbors('0,0',4).includes('1,1'));
});
test('200 deterministic fresh caves have certified observable routes and meaningful exploration',()=>{
 const ids=new Set();
 for(let i=0;i<200;i++){
  const mode=i%2?'normal':'relaxing',id=randomUUID(),s=newHunt(i,mode,id);
  assert.deepEqual(s,newHunt(i,mode,id));assert.ok(validHunt(s));
  const profile=deduction(s,s.at);assert.ok(profile.solvable);assert.ok(profile.explored>=(mode==='normal'?7:3));
  assert.equal(s.pits.length,mode==='normal'?9:4);assert.equal(s.bats.length,mode==='normal'?4:2);
  assert.notEqual(s.wumpus,s.at);assert.equal(clue(s,s.at).smell,false);
  ids.add(JSON.stringify([s.pits,s.bats,s.wumpus]));
 }assert.equal(ids.size,200);
});
test('genuine losses, bats, finite arrows, win, flagging, no nonadjacent movement',()=>{
 let s=newHunt(123,'normal',randomUUID());
 const custom={...s,pits:['1,0'],bats:['1,-1'],wumpus:'0,-1',visited:{'0,0':{pit:true,bat:true,smell:true}}};
 assert.deepEqual(move(custom,'2,0'),custom);assert.deepEqual(shoot(custom,'2,0'),custom);
 const p=move(custom,'1,0');assert.equal(p.status,'lost');assert.equal(p.last,'pit');assert.equal(p.revealed['1,0'],'pit');assert.equal(move(p,'0,1'),p);
 const dead=move(custom,'0,-1');assert.equal(dead.status,'lost');assert.equal(dead.last,'wumpus');
 const b=move(custom,'1,-1');assert.equal(b.status,'playing');assert.equal(b.last,'bats');assert.notEqual(b.at,custom.at);assert.equal(b.revealed['1,-1'],'bat');
 const won=shoot(custom,'0,-1');assert.equal(won.status,'won');assert.equal(won.arrows,2);assert.equal(shoot(won,'0,-1'),won);
 const miss=shoot({...custom,arrows:1},'1,0');assert.equal(miss.status,'lost');assert.equal(miss.last,'arrows');
 const flagged=mark(custom,'2,0');assert.equal(flagged.notes['2,0'],true);assert.equal(mark(flagged,'2,0').notes['2,0'],undefined);
});
test('rescue preserves the map, relocates Wumpy, invalidates scent, and can only apply once per loss',()=>{
 for(let i=0;i<100;i++){
  const s=newHunt(i,'normal',randomUUID()),lost=shoot({...s,arrows:1},neighbors(s.at,s.radius)[0]);
  assert.equal(lost.status,'lost');
  const after=rescue(lost);assert.equal(after.status,'playing');assert.ok(validHunt(after));assert.deepEqual(after.pits,s.pits);assert.deepEqual(after.bats,s.bats);
  assert.notEqual(after.at,s.at);assert.notEqual(after.wumpus,s.wumpus);assert.equal(after.visited[s.at].smell,null);
  assert.equal(after.visited[s.at].pit,s.visited[s.at].pit);assert.equal(after.visited[s.at].bat,s.visited[s.at].bat);
  assert.ok(deduction(after,after.at).solvable);assert.equal(rescue(after),after);assert.match(rescueInstance(lost),/^rescue:[0-9a-f-]+:1$/);
 }
});
test('owner-scoped rescue shares configured task menu, reroll, receipt and generated pull; preserves retired link',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID(),rid='rescue:'+randomUUID()+':1';
 const q=async(s,p=[]) => (await db.query(s,p)).rows;
 const v=async(s,p=[]) => (await q(s,p))[0].v;
 const auth=async(who,s,p=[])=>{await q("select set_config('request.jwt.claim.sub',$1,false)",[who]);await db.exec('set role authenticated');try{return await v(s,p);}finally{await db.exec('reset role');}};
 const call=(who,action,instance=rid,slot=null,cost=null,version=null,reroll=null)=>auth(who,"select public.hex_wumpus_rescue($1,$2,'Anywhere',$3,$4,$5,$6) v",[action,instance,slot,cost,version,reroll]);
 try{
  await initializeFixture(db,owner,other,{beforeMigration:async(c,name)=>{if(name.endsWith('_hex_wumpus.sql'))await c.query("insert into public.beehive_games(owner_id,game_key,enabled) values($1,'wumpus',false)",[owner]);}});
  assert.match(JSON.stringify(await v("select bee.read($1,'games','',null,25,0) v",[owner])),/"hex-wumpus"/);
  assert.deepEqual(await q("select game_key,enabled from public.beehive_games where owner_id=$1",[owner]),[{game_key:'wumpus',enabled:false}]);
  await q("insert into pet_state(owner_id,comfort_value,comfort_updated_at) values($1,20,now())",[other]);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,500,'fixture'),($2,500,'fixture')",[owner,other]);
  await q("insert into public.tasks(owner_id,title,difficulty,reward_coins) select $1,'Rescue task '||i,'tiny',2 from generate_series(1,10)i",[owner]);
  await q("update bee.beemium_settings set skip_cost=61,reroll_cost=7,menu_size=4,generated_percent=100");
  const prepared=await call(owner,'prepare');assert.equal(prepared.granted,false);assert.equal(prepared.task_offers.length,4);assert.equal(prepared.coin_cost,61);assert.equal(prepared.reroll_cost,7);
  assert.equal(await v("select bee.task_pull_active($1,'hex-wumpus',$2,array[1,2,3,4]) v",[owner,rid]),true);
  assert.equal((await v("select public.task_pull_begin($1,'hex-wumpus',$2,0) v",[owner,rid])).reserved,true);
  const rerollId=randomUUID(),reroll=await call(owner,'reroll',rid,null,7,prepared.menu_version,rerollId);
  assert.ok(reroll.reroll_charged);assert.equal((await call(owner,'reroll',rid,null,7,prepared.menu_version,rerollId)).reroll_charged,false);
  assert.equal((await call(owner,'buy',rid,null,61)).charged,true);assert.equal((await call(owner,'buy',rid,null,61)).charged,false);
  assert.equal((await call(owner,'prepare')).granted,true);assert.equal((await call(other,'prepare')).granted,false);
  const second='rescue:'+randomUUID()+':2',menu=await call(owner,'prepare',second);
  const task=await call(owner,'task',second,menu.task_offers[0].slot,null,menu.menu_version);
  assert.equal(task.granted,true);assert.equal(task.task_redeemed,true);
  assert.equal((await call(owner,'task',second,menu.task_offers[0].slot,null,menu.menu_version)).task_redeemed,false);
  assert.equal(await v("select count(*)::int v from public.reward_ledger where owner_id=$1 and reason=$2",[owner,'hex_wumpus_rescue:'+rid]),1);
  assert.equal(await v("select has_function_privilege('anon','public.hex_wumpus_rescue(text,text,text,integer,integer,integer,uuid)','execute') v"),false);
  assert.equal(await v("select has_function_privilege('authenticated','bee.play_entitlement(text,text,text,text,integer,integer,integer,uuid)','execute') v"),false);
 }finally{await db.close();}
});
