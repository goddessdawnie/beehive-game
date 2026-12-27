import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solve} from '../js/kaedoku.js';
import {puzzleBank} from '../js/kaedoku-puzzles.js';
import {canonicalLayout,createPuzzleSearch,validateGenerated,tierForDraw} from '../js/kaedoku-generate.js';

function draw(n,tier,seed,recent=[],blocked=[]){
 const search=createPuzzleSearch(n,tier,seed,recent,blocked);
 let result=null;
 for(let i=0;i<60000&&!result;i++)result=search.step();
 assert.ok(result,n+' '+tier+' seed '+seed+' did not generate');return result;
}
test('generated puzzles are deterministic, unique, connected, graded, balanced, and not old layouts',()=>{
 for(const n of [5,7,9]){
  const blocked=puzzleBank[n].map(s=>canonicalLayout(n,s));
  for(const tier of ['easy','medium','hard','fiendish']){
   const b=draw(n,tier,20261226,[],blocked),solution=solve(n,[...b.layout].map(Number))[0];
   const v=validateGenerated(n,b.layout,solution);
   assert.ok(v);assert.equal(v.tier,tier);assert.ok(!blocked.includes(canonicalLayout(n,b.layout)));
   if(tier==='easy'){
    assert.deepEqual(b,draw(n,tier,20261226,[],blocked));
    const next=draw(n,tier,20261226,[b.layout],[...blocked,canonicalLayout(n,b.layout)]);
    assert.notEqual(canonicalLayout(n,next.layout),canonicalLayout(n,b.layout));
   }
   assert.equal(validateGenerated(n,b.layout,solution.slice(1)),null);
   const reflected=b.layout.match(new RegExp('.{'+n+'}','g')).map(s=>[...s].reverse().join('')).join('');
   assert.equal(canonicalLayout(n,b.layout),canonicalLayout(n,reflected));
  }
 }
 assert.deepEqual([0,.40,.75,.95].map(tierForDraw),['easy','medium','hard','fiendish']);
 assert.equal(validateGenerated(9,'0'.repeat(81),Array.from({length:9},(_,i)=>i)),null);
});
