import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {solve,generate,conflicts,isSolved,toggleCell,sizes} from '../js/kaedoku.js';
import {puzzleBank,puzzleGrades} from '../js/kaedoku-puzzles.js';
import {gradePuzzle,hintFor,choosePuzzle,rewardCoins} from '../js/kaedoku-logic.js';
test('every original territory board is connected, has exactly one solution and no duplicated layouts',()=>{
 for(const n of Object.keys(puzzleBank).map(Number)){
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
 for(const n of Object.keys(puzzleBank).map(Number)){
  assert.equal(puzzleGrades[n].length,puzzleBank[n].length);
  for(let i=0;i<puzzleBank[n].length;i++)assert.equal(gradePuzzle(n,[...puzzleBank[n][i]].map(Number)).tier,puzzleGrades[n][i]);
  for(const tier of ['easy','medium','hard','fiendish'])assert.ok(puzzleGrades[n].includes(tier));
 }
});
test('the whole size-specific deck is exhausted before any repeat, preserving the intended mix',()=>{
 const tiers=['easy','medium','hard','fiendish'];
 for(const n of Object.keys(puzzleBank).map(Number)){
  const grades=puzzleGrades[n],target=n===9?320:160;
  assert.equal(grades.length,target);
  assert.deepEqual(tiers.map(t=>grades.filter(g=>g===t).length),[.4,.35,.2,.05].map(w=>target*w));
  for(const [draw,tier] of [[0,'easy'],[.41,'medium'],[.8,'hard'],[.98,'fiendish']])assert.equal(choosePuzzle(grades,[],()=>draw).tier,tier);
  let seen=[];
  for(let cycle=0;cycle<3;cycle++){
   for(let i=0;i<grades.length;i++){
    const previous=seen.at(-1),draw=choosePuzzle(grades,seen,()=>0);
    assert.equal(draw.reset,cycle>0&&i===0);
    if(draw.reset){assert.notEqual(draw.index,previous,'No immediate repeat at a deck boundary');seen=[];}
    assert.ok(!seen.includes(draw.index),'No repeats within a cycle');seen.push(draw.index);
   }
   assert.equal(seen.length,grades.length);
  }
  const almost=grades.flatMap((t,i)=>t==='fiendish'?[]:[i]);
  assert.equal(choosePuzzle(grades,almost,()=>0).tier,'fiendish','Exhausted easy and medium pools cannot repeat before unseen rare cards');
 }
 assert.equal(choosePuzzle(['easy','easy','hard'],[0,1],()=>0).index,2);
 assert.equal(choosePuzzle(['easy','easy','hard'],[0,1],()=>0).reset,false);
 assert.deepEqual(tiers.map(rewardCoins),[0,0,2,5]);
});
test('new layouts differ from earlier boards even after color relabeling, rotation or reflection',()=>{
 const originals={5:77,7:77,9:82},minDistance={5:4,7:7,9:12};
 for(const n of Object.keys(puzzleBank).map(Number)){
  const cells=Array.from({length:n*n},(_,i)=>i);
  const edges=cells.flatMap(i=>[i%n<n-1?[i,i+1]:null,i+n<n*n?[i,i+n]:null].filter(Boolean));
  const transforms=Array.from({length:8},(_,k)=>cells.map(i=>{
   let r=Math.floor(i/n),c=i%n;if(k>=4)c=n-1-c;
   for(let a=0;a<k%4;a++)[r,c]=[c,n-1-r];return r*n+c;
  }));
  const signature=(layout,map)=>edges.map(([a,b])=>layout[map[a]]===layout[map[b]]?'0':'1').join('');
  const prior=[],solutions=new Set();
  for(let i=0;i<puzzleBank[n].length;i++){
   const layout=puzzleBank[n][i],sig=signature(layout,cells),sol=solve(n,[...layout].map(Number))[0].join(',');
   if(i>=originals[n]){
    for(const v of prior){let d=0;for(let j=0;j<sig.length&&d<minDistance[n];j++)d+=sig[j]!==v[j];assert.ok(d>=minDistance[n],n+':'+i+' too similar to an earlier board');}
    if(n>=7)assert.ok(!solutions.has(sol),n+':'+i+' reused a prior dragon solution');
   }
   solutions.add(sol);prior.push(...transforms.map(m=>signature(layout,m)));
  }
 }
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
 const migrations=readdirSync(dir).filter(x=>/_kaedoku_(achievements|deck_expansion)\.sql$/.test(x));
 const text=migrations.map(m=>readFileSync(new URL(m,dir),'utf8')).join('\n');
 const rows=[...text.matchAll(/\('([0-9]+:[0-9]+)',ARRAY\[([0-9,]+)\],([25])\)/g)].map(m=>[m[1],m[2].split(',').map(Number),Number(m[3])]);
 const expected=Object.keys(puzzleBank).map(Number).flatMap(n=>puzzleBank[n].flatMap((layout,i)=>rewardCoins(puzzleGrades[n][i])?[[n+':'+i,solve(n,[...layout].map(Number))[0],rewardCoins(puzzleGrades[n][i])]]:[]));
 assert.deepEqual(rows.sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})),expected.sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})));
});
