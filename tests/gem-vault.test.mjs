import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {levels} from '../js/gem-vault-levels.js';
import {GEMS,transfer,completed,solved,replay,hasMoves} from '../js/gem-vault.js';
const proofs=JSON.parse(readFileSync(new URL('./fixtures/gem-vault-solutions.json',import.meta.url)));
test('original catalog and SQL catalog stay identical; every vault solves without paid space',()=>{
 const migration=readdirSync(new URL('../supabase/migrations',import.meta.url)).find(n=>n.endsWith('_gem_vault_rewards.sql'));
 const sql=readFileSync(new URL('../supabase/migrations/'+migration,import.meta.url),'utf8');
 const rows=[...sql.matchAll(/\('(vault-\d+)','(\[\[.*?\]\])'::jsonb\)/g)].map(m=>({id:m[1],board:JSON.parse(m[2])}));
 assert.deepEqual(rows,levels.map(({id,board})=>({id,board})));
 assert.equal(new Set(levels.map(l=>l.id)).size,levels.length);assert.equal(levels.length,38);
 for(const level of levels){
  const counts=new Map();for(const color of level.board.flat()){assert.ok(GEMS[color]);counts.set(color,(counts.get(color)||0)+1);}
  assert.ok([...counts.values()].every(n=>n===4));
  assert.ok(!solved(level.board));assert.ok(solved(replay(level,proofs[level.id],false)),level.id);
  assert.ok(level.board.some(s=>!s.length));
 }
 assert.equal(levels[0].board.filter(s=>!s.length).length,2);
 assert.equal(levels.at(-1).board.filter(s=>!s.length).length,1);
});
test('transfer moves the exposed run, never buried or mismatched colors; partial run fills the available capacity',()=>{
 const board=[[1,0,0,0],[0,0],[],[2,2,2,2],[1,3]];
 const m=transfer(board,0,1);assert.deepEqual(m.board,[[1,0],[0,0,0,0],[],[2,2,2,2],[1,3]]);assert.equal(m.count,2);
 assert.ok(completed(m.board[1]));assert.equal(transfer(board,0,4),null);assert.equal(transfer(board,3,2),null);assert.equal(transfer(board,0,0),null);
 assert.equal(transfer(board,0,2).count,3);assert.equal(board[0].length,4);
});
test('extra slot is an additive entitlement and proof cannot move into one that was not bought',()=>{
 const level=levels[0],extra=level.board.length;
 assert.equal(replay(level,[[0,extra]],false),null);
 assert.ok(replay(level,[[0,extra]],true));assert.equal(replay(level,[],true).length,extra+1);
 assert.equal(replay(level,[[0,0]],true),null);
 assert.equal(replay(level,[[0,1,2]],true),null);
 assert.equal(replay(level,null,false),null);
 assert.equal(hasMoves([[0,1,0,1],[1,0,1,0]]),false);
 assert.equal(hasMoves([[0,1,0,1],[1,0,1,0],[]]),true);
});

test('seeded generation produces varied verified boards in every tier and preserves colors',async()=>{
 const {GRADES,findCandidate,candidate,fingerprint,generateCandidate}=await import('../js/gem-vault-generator.js');
 const signatures=[];
 for(const grade of GRADES)for(const seed of [12345,987654321,4294967295,19048251]){
  const result=findCandidate(seed,grade,signatures.slice(-20));
  assert.ok(result,grade+': '+seed);
  assert.deepEqual(result.board,candidate(seed,grade,result.attempt));
  assert.ok(!result.board.some(completed));
  assert.ok(solved(replay(result,result.proof,false)));
  const counts=new Map();for(const c of result.board.flat())counts.set(c,(counts.get(c)||0)+1);
  assert.ok([...counts.values()].every(n=>n===4));assert.ok([...counts.keys()].every(c=>GEMS[c]));
  assert.equal(result.board.filter(s=>!s.length).length,['Fiendish','Diabolical'].includes(grade)?1:2);
  assert.equal(counts.size,grade==='Gentle'?4:grade==='Classic'?5:grade==='Diabolical'?9:6+seed%3);
  assert.ok(!signatures.includes(result.signature));signatures.push(result.signature);
  const perm=result.board.map(s=>s.map(c=>(c+4)%9)).reverse();assert.equal(fingerprint(perm),result.signature);
 }
 assert.equal(candidate(0,'Tricky',4096),null);
 const a=findCandidate(555,'Tricky'),b=await generateCandidate(555,'Tricky',[a.signature]);assert.notEqual(a.signature,b.signature,'Recent equivalent layout skipped');
 assert.equal(await generateCandidate(555,'Tricky',[],()=>false),null);
});

test('difficulty rewards and a second paid compartment preserve the verified free solution',async()=>{
 const {candidate,solveCandidate}=await import('../js/gem-vault-generator.js');
 const {winCoins,maxExtraSlots}=await import('../js/gem-vault.js');
 const level={board:candidate(2473196986,'Diabolical',2)};
 const proof=solveCandidate(level.board);
 assert.ok(proof);assert.ok(solved(replay(level,proof)));
 assert.equal(proof.length,28);
 assert.deepEqual(['Gentle','Classic','Tricky','Fiendish','Diabolical'].map(g=>winCoins(g)),[1,1,1,2,5]);
 assert.equal(winCoins('Fiendish',1),1);assert.equal(winCoins('Diabolical',1),1);assert.equal(winCoins('Diabolical',2),1);
 assert.equal(maxExtraSlots('Fiendish'),1);assert.equal(maxExtraSlots('Diabolical'),2);
 const extra=level.board.length+1,moves=[[0,extra]];
 assert.equal(replay(level,moves,0),null);assert.equal(replay(level,moves,1),null);
 assert.equal(replay(level,moves,2).length,12);
 const aided=replay(level,moves,2),rest=solveCandidate(aided);
 assert.ok(rest);assert.ok(solved(replay(level,[...moves,...rest],2)));
});
