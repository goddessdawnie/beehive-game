import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {solve,generate,conflicts,isSolved,toggleCell,sizes} from '../js/kaedoku.js';
import {puzzleBank,puzzleGrades} from '../js/kaedoku-puzzles.js';
import {gradePuzzle,hintFor,choosePuzzle,rewardCoins} from '../js/kaedoku-logic.js';
test('every original territory board is connected, has exactly one solution and no duplicated layouts',()=>{
 for(const n of sizes){
  assert.ok(puzzleBank[n].length>=16);
  assert.equal(new Set(puzzleBank[n]).size,puzzleBank[n].length);
  for(const layout of puzzleBank[n]){
   const regions=[...layout].map(Number);
   assert.equal(regions.length,n*n);
   for(let region=0;region<n;region++){
    const cells=regions.flatMap((v,i)=>v===region?[i]:[]);
    assert.ok(cells.length);
    const visited=new Set([cells[0]]), queue=[cells[0]];
    for(const i of queue){
     const r=Math.floor(i/n),c=i%n;
     for(const j of [r>0?i-n:-1,r<n-1?i+n:-1,c>0?i-1:-1,c<n-1?i+1:-1]){
      if(regions[j]===region&&!visited.has(j)){visited.add(j);queue.push(j);}
     }
    }
    assert.equal(visited.size,cells.length);
   }
   const result=solve(n,regions);
   assert.equal(result.length,1);
   assert.equal(isSolved(n,regions,result[0]),true);
   assert.equal(solve(n,regions,{excluded:[result[0][0]]}).length,0);
  }
 }
});
test('seeded generation is reproducible and uses independent shapes',()=>{
 assert.deepEqual(generate(5,11),generate(5,11));
 assert.notDeepEqual(generate(5,11).regions,generate(5,12).regions);
});
test('reject all four conflict types and allow toggling exclusion or dragon',()=>{
 const n=5,regions=Array.from({length:25},(_,i)=>i%5);
 for(const pair of [[0,1],[0,5],[0,6]])assert.equal(conflicts(n,regions,pair).size,2);
 const irregular=regions.slice();irregular[13]=irregular[0];
 assert.equal(conflicts(n,irregular,[0,13]).size,2,'same territory');
 assert.equal(isSolved(n,regions,[0,1,7,18,24]),false);
 assert.deepEqual(toggleCell([0,0],0,1),[1,0]);
 assert.deepEqual(toggleCell([1,0],0,2),[2,0]);
 assert.deepEqual(toggleCell([2,0],0,2),[0,0]);
});

test('every puzzle grade is reproducible and all sizes include all four tiers',()=>{
 for(const n of sizes){
  assert.equal(puzzleGrades[n].length,puzzleBank[n].length);
  for(let i=0;i<puzzleBank[n].length;i++)assert.equal(gradePuzzle(n,[...puzzleBank[n][i]].map(Number)).tier,puzzleGrades[n][i]);
  for(const tier of ['easy','medium','hard','fiendish'])assert.ok(puzzleGrades[n].includes(tier));
 }
});
test('mixed selection is weighted, concealed and avoids previously seen puzzles',()=>{
 const grades=['easy','medium','hard','fiendish'];
 for(const [draw,index] of [[0,0],[.41,1],[.8,2],[.98,3]])assert.equal(choosePuzzle(grades,[],()=>draw).index,index);
 assert.equal(choosePuzzle(grades,[0,1,2],()=>.98).index,3);
 assert.equal(choosePuzzle(['easy','easy','hard'],[0],()=>0).index,1);
 assert.equal(choosePuzzle(['easy','easy','hard'],[0,1],()=>0).reset,true);
 assert.equal(choosePuzzle(['easy','easy','hard'],[0,1],()=>0).index,0);
 assert.equal(choosePuzzle(grades,[0,1,2,3],()=>0).tier,'easy','rare tiers do not become mandatory as pools exhaust');
 assert.deepEqual(grades.map(rewardCoins),[0,0,2,5]);
});
test('hints are progressively specific, localize errors and do not mutate marks',()=>{
 const n=9,regions=[...puzzleBank[n][0]].map(Number),marks=Array(n*n).fill(0);
 const layers=hintFor(n,regions,marks);
 assert.ok(layers.length>=2);assert.ok(marks.every(x=>x===0));
 const solution=solve(n,regions)[0];marks[solution[0]]=1;
 const before=marks.slice();assert.match(hintFor(n,regions,marks)[0],/wrong in the .* territory/);
 assert.deepEqual(marks,before);
});

test('the server achievement catalog exactly matches all rewarded puzzle IDs and solutions',()=>{
 const dir=new URL('../supabase/migrations/',import.meta.url);
 const migration=readdirSync(dir).find(x=>x.endsWith('_kaedoku_achievements.sql'));
 const text=readFileSync(new URL(migration,dir),'utf8');
 const rows=[...text.matchAll(/\('([0-9]+:[0-9]+)',ARRAY\[([0-9,]+)\],([25])\)/g)].map(m=>[m[1],m[2].split(',').map(Number),Number(m[3])]);
 const expected=sizes.flatMap(n=>puzzleBank[n].flatMap((layout,i)=>rewardCoins(puzzleGrades[n][i])?[[n+':'+i,solve(n,[...layout].map(Number))[0],rewardCoins(puzzleGrades[n][i])]]:[]));
 assert.deepEqual(rows,expected);
});
