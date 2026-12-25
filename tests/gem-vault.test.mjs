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
