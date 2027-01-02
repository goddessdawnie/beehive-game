import assert from 'node:assert/strict';
import {createPuzzleSearch,canonicalLayout,validateGenerated,isFreshLayout,hasBalancedTerritories,classifyChallenge,rewardTier,generationBudgetMs} from '../js/kaedoku-generate.js';
import {solve,decodeLayout} from '../js/kaedoku.js';
import {challengeProfile} from '../js/kaedoku-logic.js';
import {largeSeeds} from '../js/kaedoku-large-seeds.js';
const count=Number(process.argv[2]??60),relaxing=process.argv[3]==='relaxing';
const n=11,recent=[],blocked=[],roots=new Set(largeSeeds.map(x=>x.layout)),stats={};
for(let i=0;i<count;i++){
 const tier=(relaxing?['easy','easy','medium','easy','hard']:['easy','medium','hard','fiendish','nefarious','diabolical'])[i%(relaxing?5:6)];
 const s=createPuzzleSearch(n,tier,20261226+i*32197,recent.slice(-20),blocked),start=performance.now();let b;
 while(!b&&performance.now()-start<generationBudgetMs)b=s.step();
 const ms=performance.now()-start;assert.ok(b,'Failed generation '+i+' '+tier+' after '+ms.toFixed(0)+'ms');
 const a=decodeLayout(b.layout),key=canonicalLayout(n,b.layout),sol=solve(n,a);
 assert.ok(hasBalancedTerritories(n,b.layout));assert.equal(sol.length,1);assert.equal(validateGenerated(n,b.layout,sol[0]).tier,rewardTier(tier));assert.equal(classifyChallenge(n,b.layout,rewardTier(tier)),tier);
 assert.ok(!roots.has(key)&&!blocked.includes(key)&&isFreshLayout(n,b.layout,recent.slice(-20)));
 recent.push(b.layout);blocked.push(key);
 const p=challengeProfile(n,a),rows=stats[tier]??=[];rows.push({ms,proof:p.longestProof,conditional:p.conditionalSteps});
 console.log(i,tier,Math.round(ms),s.attempts);
}
console.log(JSON.stringify(Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,{n:v.length,maxMs:Math.round(Math.max(...v.map(x=>x.ms))),conditional:[Math.min(...v.map(x=>x.conditional)),Math.max(...v.map(x=>x.conditional))],proof:[Math.min(...v.map(x=>x.proof)),Math.max(...v.map(x=>x.proof))]}])),null,2));
