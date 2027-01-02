import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidateWords,normalizeRows,lookupInstance} from '../js/wordle-helper.js';
import {wordleLexicon} from '../js/wordle-lexicon.js';
import {grade} from '../js/wordle-grade.js';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
import {initializeFixture} from './database-fixture.mjs';

test('pinned independent candidate dictionary preserves lexical senses ending S, excludes ordinary inflections',()=>{
 assert.ok(wordleLexicon.length>3000);
 assert.equal(new Set(wordleLexicon).size,wordleLexicon.length);
 assert.ok(wordleLexicon.every(w=>/^[A-Z]{5}$/.test(w)));
 for(const word of ['CORPS','CLASS','ABYSS','BASIS','GLASS','APPLE','TEETH'])assert.ok(wordleLexicon.includes(word),word);
 for(const word of ['CORES','BUSES','PAGES'])assert.ok(!wordleLexicon.includes(word),word);
});
test('exact grades handle duplicate gray letters, position, order and normalized replay',async()=>{
 const rows=[{word:'allee',colors:'GYBBG'},{word:'PIPER',colors:grade('PIPER','APPLE')}];
 assert.deepEqual(candidateWords(rows,['APPLE','ANGLE','ALLEY','AMPLE','PAPAL']),['APPLE']);
 assert.equal(await lookupInstance(rows),await lookupInstance([...rows].reverse().concat(rows[0])));
 assert.equal(normalizeRows([{word:'APPLE',colors:'GGGGG'}]),null);
 assert.equal(normalizeRows([{word:'APPLE',colors:'?????'}]),null);
 assert.equal(normalizeRows([]),null);
 const pattern=['SLATE','CLEAN','CLASS'].map(word=>({word,colors:grade(word,'GLASS')}));
 const matches=candidateWords(pattern,wordleLexicon);
 assert.ok(matches.includes('GLASS'));
 assert.ok(!matches.includes('CLASS'));
 assert.ok(matches.every(w=>pattern.every(r=>grade(r.word,w)===r.colors)));
});
test('owner-scoped Wordle snapshots follow settings and grant exactly once by task, coin or retry',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,values=[])=>(await db.query(sql,values)).rows;
 const call=async(action,id,slot=null,cost=null,version=null,reroll=null)=>{
  await db.exec('set role authenticated');try{return (await q('select public.wordle_helper_exchange($1,$2,$3,$4,$5,$6,$7) v',[action,id,'Florence',slot,cost,version,reroll]))[0].v;}finally{await db.exec('reset role');}
 };
 try{
  await initializeFixture(db,owner,other);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await q("insert into reward_ledger(owner_id,coins_delta,reason) values($1,200,'fixture')",[owner]);
  for(const t of ['Wipe a counter','Wash a cup','Brush hair','Fill water bottle','Put away a shoe','Clean a bowl'])await q("insert into tasks(owner_id,title,difficulty,reward_coins,task_category,task_location) values($1,$2,'tiny',2,'cleaning','Florence')",[owner,t]);
  await q('update bee.beemium_settings set skip_cost=51,reroll_cost=7,menu_size=4,generated_percent=100');
  const id='lookup:'+'a'.repeat(64),p=await call('prepare',id);
  assert.equal(p.granted,false);assert.equal(p.coin_cost,51);assert.equal(p.reroll_cost,7);assert.equal(p.task_offers.length,4);
  assert.deepEqual(await call('prepare',id),p);
  assert.ok((await q("select public.task_pull_begin($1,'wordle-helper',$2,$3) v",[owner,id,p.menu_version]))[0].v.reserved);
  const done=(await q("select public.task_pull_finish($1,'wordle-helper',$2,$3,$4::jsonb) v",[owner,id,p.menu_version,JSON.stringify([{title:'Wipe a shelf edge',detail:'A tiny improvement.',category:'cleaning',difficulty:'tiny'},null,null,null])]))[0].v;
  await assert.rejects(call('task',id,1,null,p.menu_version),/Task menu changed/);
  const grant=await call('task',id,1,null,done.menu_version);assert.ok(grant.granted&&grant.task_redeemed);
  assert.equal((await call('prepare',id)).granted,true);
  assert.equal((await call('task',id,1,null,done.menu_version)).task_redeemed,false);
  const id2='lookup:'+'b'.repeat(64),prep=await call('prepare',id2),rid=randomUUID();
  const reroll=await call('reroll',id2,null,7,prep.menu_version,rid);assert.ok(reroll.reroll_charged);
  assert.equal((await call('reroll',id2,null,7,prep.menu_version,rid)).reroll_charged,false);
  await assert.rejects(call('buy',id2,null,50),/price changed/i);
  assert.ok((await call('buy',id2,null,51)).charged);
  assert.equal((await call('buy',id2,null,51)).charged,false);
  assert.equal((await q("select sum(coins_delta)::int n from reward_ledger where owner_id=$1 and coins_delta<0",[owner]))[0].n,-58);
  assert.equal((await q("select has_function_privilege('anon','public.wordle_helper_exchange(text,text,text,integer,integer,integer,uuid)','execute') v"))[0].v,false);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await assert.rejects(call('buy',id2,null,51));
 }finally{await db.close();}
});
