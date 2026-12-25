import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solve,generate,conflicts,isSolved,toggleCell,sizes} from '../js/kaedoku.js';
import {puzzleBank} from '../js/kaedoku-puzzles.js';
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
