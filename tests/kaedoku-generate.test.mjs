import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solve} from '../js/kaedoku.js';
import {puzzleBank,puzzleGrades} from '../js/kaedoku-puzzles.js';
import {canonicalLayout,createPuzzleSearch,validateGenerated,tierForDraw,hasBalancedTerritories,boardGeometry,selectFallback,isFreshLayout,difficultyWeights,generationBudgetMs,generationWatchdogMs} from '../js/kaedoku-generate.js';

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
   assert.ok(v);assert.ok(hasBalancedTerritories(n,b.layout));assert.equal(v.tier,tier);assert.ok(!blocked.includes(canonicalLayout(n,b.layout)));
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
 assert.deepEqual([0,.05,.20,.65].map(tierForDraw),['easy','medium','hard','fiendish']);
 assert.equal(validateGenerated(9,'0'.repeat(81),Array.from({length:9},(_,i)=>i)),null);
});


test('new draws reject both single-region monopolies and two-region loopholes, without invalidating old saves',()=>{
 const legacy='220555111225555111222555511222355511422555551225555577225555677555555677555558777';
 assert.equal(hasBalancedTerritories(9,legacy),false);
 assert.ok(validateGenerated(9,legacy,solve(9,[...legacy].map(Number))[0]),'Existing generated board remains valid');
 const shape=counts=>counts.map((count,r)=>String(r).repeat(count)).join('');
 assert.equal(hasBalancedTerritories(9,shape([40,31,2,2,2,1,1,1,1])),false);
 assert.equal(hasBalancedTerritories(9,shape([12,12,12,12,12,10,9,1,1])),true);
 assert.equal(hasBalancedTerritories(9,shape([15,15,15,15,12,6,1,1,1])),false);
 for(const n of [5,7,9])for(const tier of ['easy','medium','hard','fiendish'])
  assert.ok(puzzleBank[n].some((b,i)=>puzzleGrades[n][i]===tier&&hasBalancedTerritories(n,b)),'balanced fallback for '+n+' '+tier);
});
test('consecutive 9x9 draws are balanced and meaningfully different even under symmetry',()=>{
 const n=9,blocked=puzzleBank[n].map(s=>canonicalLayout(n,s)),recent=[];
 const {cells,edges,maps}=boardGeometry(n);
 const signature=(layout,map)=>edges.map(([a,b])=>layout[map[a]]===layout[map[b]]);
 const templates=puzzleBank[n].filter(b=>hasBalancedTerritories(n,b));
 for(let i=0;i<16;i++){
  const tier=['easy','medium','hard','fiendish'][i%4];
  const b=draw(n,tier,(i+1)*2027,recent,blocked);
  assert.ok(hasBalancedTerritories(n,b.layout));
  const sig=signature(b.layout,cells);
  for(const other of [...recent,...templates])for(const map of maps){
   const prev=signature(other,map);
   assert.ok(sig.reduce((d,x,j)=>d+(x!==prev[j]),0)>=20);
  }
  const key=canonicalLayout(n,b.layout);assert.ok(!blocked.includes(key));blocked.push(key);recent.push(b.layout);
 }
});

test('new difficulty distribution is exactly 5/15/45/35, with a bounded ten-second search',()=>{
 const counts={};for(let i=0;i<10000;i++){const t=tierForDraw((i+.5)/10000);counts[t]=(counts[t]??0)+1;}
 assert.deepEqual(counts,{easy:500,medium:1500,hard:4500,fiendish:3500});
 assert.equal(Object.values(difficultyWeights).reduce((a,b)=>a+b,0),100);
 assert.equal(generationWatchdogMs,10000);assert.ok(generationBudgetMs<generationWatchdogMs);
});
test('fallback is diverse under rotation/reflection/relabeling; never downgrades or repeats recent boards',()=>{
 for(const n of [5,7,9]){
  const all=puzzleBank[n],grades=puzzleGrades[n];
  const candidates=all.flatMap((b,i)=>grades[i]==='fiendish'&&hasBalancedTerritories(n,b)?[i]:[]);
  const first=selectFallback(n,'fiendish',[],[],()=>0);
  assert.ok(candidates.includes(first));
  const reflected=all[first].match(new RegExp('.{'+n+'}','g')).map(s=>[...s].reverse().join('')).join('');
  assert.equal(isFreshLayout(n,all[first],[reflected]),false);
  const second=selectFallback(n,'fiendish',[reflected],[first],()=>0);
  if(second!==null){assert.notEqual(second,first);assert.ok(candidates.includes(second));assert.ok(isFreshLayout(n,all[second],[reflected]));}
  assert.equal(selectFallback(n,'fiendish',candidates.map(i=>all[i]),candidates,()=>0),null);
  // The same tier is preferred to unseen harder cards, and no easier card
  // can take the place of an exhausted, too-similar hard/fiendish pool.
  const hard=selectFallback(n,'hard',[],[],()=>0);
  assert.equal(grades[hard],'hard');
  const prior=all.filter((b,i)=>['hard','fiendish'].includes(grades[i])&&hasBalancedTerritories(n,b));
  assert.equal(selectFallback(n,'hard',prior,[],()=>0),null);
  assert.equal(selectFallback(n,'hard',[],all.map((_,i)=>i),()=>0),hard);
 }
});
