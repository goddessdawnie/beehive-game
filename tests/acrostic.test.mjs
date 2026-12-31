import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {CLUE_POOL} from '../js/acrostic-clues.js';
import {GRADES,makeAcrostic,numberSubstitution,clueNumber,numberKey,assign,checkedGuesses,acrosticGivens,acrosticHint,acrosticSolved,quoteClaim,rememberClueBoard,recentClueBoards,CLUE_COOLDOWN} from '../js/acrostic.js';
import {ALPHABET,localMessage,normalized,proof,fingerprint,decode,validMessage} from '../js/cryptogram.js';
const pangram='The quick brown fox jumps over the lazy dog of the kingdom.';
const inverse=s=>Object.fromEntries(Object.entries(numberSubstitution(s)).map(([p,k])=>[k,p]));
test('definition bank is substantial, unique, bounded and covers all letters in each difficulty',()=>{
 assert.ok(CLUE_POOL.length>=350);
 assert.equal(new Set(CLUE_POOL.map(v=>v.word)).size,CLUE_POOL.length);
 for(const v of CLUE_POOL){
  assert.match(v.word,/^[A-Z]{3,20}$/);
  assert.ok(v.definition.length>=10&&v.definition.length<160);
  assert.ok([1,2,3].includes(v.tier));
 }
 for(const tier of [1,2,3])assert.equal(new Set(CLUE_POOL.filter(v=>v.tier===tier).flatMap(v=>[...v.word])).size,26);
});
test('deterministic on-demand clues cover every quotation letter with a shared number map',()=>{
 const signatures=new Set(),variants=new Set();
 for(let seed=0;seed<45;seed++){
  const line=localMessage(seed*127199).line;
  assert.ok(validMessage(line));
  for(const grade of GRADES){
   const p=makeAcrostic(line,seed,grade),other=makeAcrostic(line,seed,grade);
   assert.deepEqual(p,other);
   const covered=new Set(p.clues.flatMap(c=>[...c.cipher]));
   for(const letter of p.cipher.match(/[A-Z]/g))assert.ok(covered.has(letter));
   assert.ok(p.clues.length>=8&&p.clues.length<=18);
   assert.equal(new Set(p.clues.map(c=>c.word)).size,p.clues.length);
   assert.ok(p.clues.every(c=>decode(c.cipher,inverse(seed))===c.word));
   assert.equal(acrosticSolved(p,inverse(seed),line),true);
   for(const c of p.used)assert.equal(numberKey(clueNumber(c)),c);
   signatures.add(p.clues.map(c=>c.word).sort().join(' '));
   variants.add(p.clues.map(c=>c.tier).join(' '));
  }
 }
 assert.ok(signatures.size>170);assert.ok(variants.size>20);
 for(const grade of GRADES){const p=makeAcrostic(pangram,321,grade);assert.equal(p.used.length,26);}
});
test('new puzzles avoid recently seen words without sacrificing coverage; exact saved words survive history changes',()=>{
 for(const grade of GRADES){
  let history=[],repeated=0,legacyRepeated=0,legacyHistory=[];
  for(let n=1;n<=80;n++){
   const seed=n*127199,line=localMessage(seed).line;
   const old=makeAcrostic(line,seed,grade),p=makeAcrostic(line,seed,grade,{recent:history});
   const words=p.clues.map(c=>c.word),oldWords=old.clues.map(c=>c.word);
   const seen=new Set(history.flat()),oldSeen=new Set(legacyHistory.flat());
   repeated+=words.filter(w=>seen.has(w)).length;legacyRepeated+=oldWords.filter(w=>oldSeen.has(w)).length;
   assert.deepEqual(p,makeAcrostic(line,seed,grade,{recent:history}));
   assert.deepEqual(p,makeAcrostic(line,seed,grade,{words}));
   assert.ok(p.clues.length>=8&&p.clues.length<=18);
   const covered=new Set(p.clues.flatMap(c=>[...c.cipher]));
   assert.ok([...p.cipher.match(/[A-Z]/g)].every(c=>covered.has(c)));
   assert.ok(acrosticSolved(p,inverse(seed),line));
   // Any repeat must be necessary for at least one quote letter lacking a
   // fresh option in the eligible bank, never an optional filler.
   const maxTier={Gentle:1,Classic:2,Tricky:3,Fiendish:3}[grade];
   for(const w of words.filter(w=>seen.has(w))){
    assert.ok([...w].some(c=>normalized(line).includes(c)&&!CLUE_POOL.some(v=>v.tier<=maxTier&&!seen.has(v.word)&&v.word.includes(c))),w);
   }
   history=rememberClueBoard(history,words);legacyHistory=rememberClueBoard(legacyHistory,oldWords);
   assert.ok(history.length<=CLUE_COOLDOWN);
   assert.deepEqual(rememberClueBoard(history,words),history,'reloading does not advance cooldown');
  }
  assert.ok(repeated<legacyRepeated/3,grade+' must materially reduce repetition');
  if(grade==='Fiendish'||grade==='Tricky')assert.equal(repeated,0);
 }
 assert.deepEqual(recentClueBoards(['invalid',null,["NOTINBANK"]]),[]);
 const p=makeAcrostic(pangram,77,'Fiendish',{recent:[['WELTSCHMERZ']]});
 assert.ok(!p.clues.some(c=>c.word==='WELTSCHMERZ'));
 assert.throws(()=>makeAcrostic(pangram,77,'Fiendish',{words:['WELTSCHMERZ']}));
});
test('number assignment supports clue-only letters and bidirectional completion, hint and reward proof',()=>{
 const seed=17,line='A cat sat near a lamp and ate the last tender tart.';
 const p=makeAcrostic(line,seed,'Fiendish'),inv=inverse(seed),quoteKeys=new Set(p.cipher.match(/[A-Z]/g));
 const extra=p.used.find(k=>!quoteKeys.has(k));assert.ok(extra);
 const guesses=Object.fromEntries([...quoteKeys].map(k=>[k,inv[k]]));
 assert.equal(decode(p.cipher,guesses),normalized(line));
 assert.equal(acrosticSolved(p,guesses,line),false,'quote alone does not win');
 assert.equal(quoteClaim({line,seed,id:randomUUID(),dynamic:true,guesses},p),null);
 const assigned=assign(guesses,extra,inv[extra]);assert.equal(assigned[extra],inv[extra]);
 assert.ok(checkedGuesses({A:'A'}),'numbers permit any letter');
 assert.deepEqual(assign({A:'B'},'C','B'),{C:'B'});
 assert.deepEqual(assign({A:'B'},'A',''),{});
 const wrongKey=p.used[0],wrongPlain=inv[p.used[1]];
 const wrong=assign({},wrongKey,wrongPlain),audit=acrosticHint(p,wrong,seed,()=>0);
 assert.deepEqual(audit.removed,[wrongKey]);assert.equal(audit.added,null);
 const reveal=acrosticHint(p,{},seed,()=>0);assert.equal(reveal.guesses[reveal.added.cipher],inv[reveal.added.cipher]);
 const state={line,seed,id:randomUUID(),dynamic:true,guesses:inv};
 const claim=quoteClaim(state,p);assert.ok(claim);assert.equal(proof(seed,claim.cipher,claim.guesses),normalized(line));
 assert.equal(Object.keys(claim.guesses).length,quoteKeys.size);
 assert.equal(Object.keys(acrosticGivens(p,seed,'Gentle')).length,4);
 assert.equal(Object.keys(acrosticGivens(p,seed,'Fiendish')).length,0);
});
test('registry migration preserves existing visibility and lets Bee hide acrostic; existing reward dedup shared',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 try{
  await initializeFixture(db,owner,other,{beforeMigration:async(c,name)=>{
   if(name.endsWith('_acrostic_registry.sql'))await c.query("insert into public.beehive_games(owner_id,game_key,enabled) values ($1,'sudoku',false)",[owner]);
  }});
  const read=await db.query("select bee.read($1,'games','',null,25,0) result",[owner]);
  assert.match(JSON.stringify(read.rows),/"acrostic"/);assert.match(JSON.stringify(read.rows),/"sudoku"/);
  await db.query("select bee.command($1,$2,'game.set',jsonb_build_object('game_key','acrostic','enabled',false))",[owner,randomUUID()]);
  assert.deepEqual((await db.query("select game_key,enabled from public.beehive_games where owner_id=$1 order by game_key",[owner])).rows,[{game_key:'acrostic',enabled:false},{game_key:'sudoku',enabled:false}]);
  const hash=await fingerprint(pangram);
  const a=await db.query("select public.cryptogram_claim($1,$2,1,$3,false) result",[owner,randomUUID(),hash]);
  const b=await db.query("select public.cryptogram_claim($1,$2,2,$3,false) result",[owner,randomUUID(),hash]);
  assert.equal(a.rows[0].result.coins,1);assert.equal(b.rows[0].result.coins,0);
 }finally{await db.close();}
});
