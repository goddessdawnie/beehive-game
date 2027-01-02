import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {caveCells,neighbors,clue,newHunt,deduction,move,shoot,rescue,rescueInstance,mark,validHunt,hasMinnie,HUNT_TUNING,LANDMARKS} from '../js/hex-wumpus.js';

test('actual six-neighbor hex geometry; no wrap or diagonal square adjacency',()=>{
 assert.equal(caveCells(7).length,169);assert.equal(caveCells(4).length,61);assert.equal(caveCells(3).length,37);
 assert.deepEqual(neighbors('0,0',4),['1,0','1,-1','0,-1','-1,0','-1,1','0,1']);
 for(const k of caveCells(4))for(const n of neighbors(k,4))assert.ok(neighbors(n,4).includes(k));
 assert.equal(neighbors('4,0',4).length,3);assert.ok(!neighbors('0,0',4).includes('1,1'));
});
test('500 deterministic Challenge caves truly random within tuning ranges; Relaxing retains certified routes',()=>{
 const ids=new Set(),pitCounts=new Set(),batCounts=new Set();let certified=0,minnie=0,rope=0;
 for(let i=0;i<500;i++){
  const id=randomUUID(),s=newHunt(i,'normal',id);assert.deepEqual(s,newHunt(i,'normal',id));assert.ok(validHunt(s));
  assert.equal(s.radius,7);assert.ok(s.pits.length>=HUNT_TUNING.pits[0]&&s.pits.length<=HUNT_TUNING.pits[1]);assert.ok(s.bats.length>=HUNT_TUNING.bats[0]&&s.bats.length<=HUNT_TUNING.bats[1]);
  const profile=deduction(s,s.at);certified+=profile.solvable;minnie+=!!s.minnie;rope+=!!s.ropeAt;
  assert.ok(Object.keys(s.landmarks).length>=HUNT_TUNING.landmarks[0]);assert.notEqual(s.wumpus,s.at);
  pitCounts.add(s.pits.length);batCounts.add(s.bats.length);ids.add(JSON.stringify([s.pits,s.bats,s.wumpus]));
 }
 assert.equal(ids.size,500);assert.equal(pitCounts.size,HUNT_TUNING.pits[1]-HUNT_TUNING.pits[0]+1);assert.equal(batCounts.size,HUNT_TUNING.bats[1]-HUNT_TUNING.bats[0]+1);
 assert.ok(certified>50&&certified<400,'some but far from all are conservatively deducible');
 assert.ok(minnie>100&&minnie<350);assert.ok(rope>25&&rope<200);
 for(let i=0;i<100;i++){
  const s=newHunt(i,'relaxing',randomUUID());assert.ok(validHunt(s));assert.equal(s.radius,3);
  assert.ok(deduction(s,s.at).solvable);assert.equal(s.pits.length,4);assert.equal(s.bats.length,2);assert.equal(s.ropeAt,undefined);
 }
});
test('genuine losses, bats, finite arrows, win, flagging, no nonadjacent movement',()=>{
 let s=newHunt(123,'normal',randomUUID());
 const custom={...s,minnie:null,rope:false,ropeAt:null,pits:['1,0'],bats:['1,-1'],wumpus:'0,-1',visited:{'0,0':{pit:true,bat:true,smell:true}}};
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
  const s=newHunt(i,'normal',randomUUID()),lost=shoot({...s,arrows:1},neighbors(s.at,s.radius).find(k=>k!==s.wumpus));
  assert.equal(lost.status,'lost');
  const after=rescue(lost);assert.equal(after.status,'playing');assert.ok(validHunt(after));assert.deepEqual(after.pits,s.pits);assert.deepEqual(after.bats,s.bats);
  assert.notEqual(after.at,s.at);assert.notEqual(after.wumpus,s.wumpus);assert.equal(after.visited[s.at].smell,null);
  assert.equal(after.visited[s.at].pit,s.visited[s.at].pit);assert.equal(after.visited[s.at].bat,s.visited[s.at].bat);
  assert.deepEqual(after.landmarks,s.landmarks);assert.equal(rescue(after),after);assert.match(rescueInstance(lost),/^rescue:[0-9a-f-]+:1$/);
 }
});
test('Minnie can be found, protects from bats, leaves after bounded turns, and may be found again; rope rescues once',()=>{
 const s=newHunt(84,'normal',randomUUID());
 const custom={...s,pits:['1,0'],bats:['0,-1'],wumpus:'-2,2',minnie:{at:'1,-1',until:null,next:null},ropeAt:'0,1',rope:false,landmarks:{'1,-1':0},events:[]};
 const cat=move(custom,'1,-1');assert.ok(hasMinnie(cat));assert.ok(cat.events.includes('minnie-found'));assert.equal(cat.minnie.at,null);
 const safeBat=move(cat,'0,-1');assert.equal(safeBat.last,'minnie-bats');assert.equal(safeBat.at,'0,-1');assert.equal(safeBat.status,'playing');assert.ok(validHunt(safeBat));
 const departure=move({...safeBat,minnie:{at:null,until:safeBat.turn+1,next:null}},'0,0');
 assert.ok(!hasMinnie(departure));assert.ok(departure.events.includes('minnie-leaves'));assert.ok(neighbors('0,0',7).includes(departure.minnie.at));
 const foundAgain=move(departure,departure.minnie.at);assert.ok(hasMinnie(foundAgain));assert.ok(foundAgain.events.includes('minnie-found'));
 const picked=move({...custom,minnie:null},'0,1');assert.ok(picked.rope);assert.equal(picked.ropeAt,null);assert.ok(picked.events.includes('rope-found'));
 const pit=move(picked,'1,0');assert.equal(pit.at,'0,1');assert.equal(pit.last,'rope-save');assert.equal(pit.status,'playing');assert.equal(pit.rope,false);assert.equal(pit.revealed['1,0'],'pit');assert.equal(move(pit,'1,0').status,'lost');
 assert.equal(LANDMARKS[custom.landmarks['1,-1']].icon,'⛲');
 assert.equal(cat.landmarks['1,-1'],0);
});
test('legacy 61-chamber saves remain valid, with no invented discoveries',()=>{
 const s=newHunt(9,'relaxing',randomUUID());const old={...s,mode:'normal',radius:4,arrows:3};
 assert.ok(validHunt(old));assert.equal(old.version,undefined);assert.equal(old.minnie,undefined);assert.equal(old.rope,undefined);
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
