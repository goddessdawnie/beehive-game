// Reproduce the sequential 9×9 difficulty calibration without AI, network,
// production state or changing the ten-second browser watchdog.
import {createPuzzleSearch,canonicalLayout,hasBalancedTerritories,tierFromProfile,validateGenerated,isFreshLayout,generationBudgetMs} from '../js/kaedoku-generate.js';
import {puzzleBank} from '../js/kaedoku-puzzles.js';
import {challengeProfile} from '../js/kaedoku-logic.js';
import {solve} from '../js/kaedoku.js';
import {deepSeeds} from '../js/kaedoku-deep-seeds.js';
const blocked=puzzleBank[9].map(b=>canonicalLayout(9,b)),recent=[],results=[];
const sequence=['hard','nefarious','hard','fiendish','medium','nefarious','hard','diabolical','fiendish','hard'];
const rootKeys=new Set(deepSeeds.map(s=>s.layout));
for(let i=0;i<100;i++){
 const tier=sequence[i%sequence.length],start=performance.now();
 const search=createPuzzleSearch(9,tier,321445+i*83819,recent,blocked);let b;
 while(!b&&performance.now()-start<generationBudgetMs)b=search.step();
 const ms=Math.round(performance.now()-start);
 if(!b){results.push({tier,ms,failed:true});continue;}
 const key=canonicalLayout(9,b.layout),sol=solve(9,[...b.layout].map(Number)),proof=['fiendish','nefarious','diabolical'].includes(tier)?challengeProfile(9,[...key].map(Number)):null;
 if(!hasBalancedTerritories(9,b.layout)||!isFreshLayout(9,b.layout,recent)||blocked.includes(key)||rootKeys.has(key)||sol.length!==1||!validateGenerated(9,b.layout,sol[0])||proof&&tierFromProfile(proof)!==tier)throw Error('Invalid benchmark board: '+i);
 results.push({tier,ms,attempts:b.attempts,proof});recent.push(b.layout);if(recent.length>20)recent.shift();blocked.push(key);
}
const range=a=>a.length?[Math.min(...a),Math.max(...a)]:null;
for(const tier of new Set(sequence)){
 const a=results.filter(x=>x.tier===tier),ok=a.filter(x=>!x.failed),times=ok.map(x=>x.ms).sort((a,b)=>a-b);
 console.log(JSON.stringify({tier,generated:ok.length,total:a.length,medianMs:times[Math.floor(times.length/2)],maxMs:Math.max(...times),conditionalSteps:range(ok.map(x=>x.proof?.conditionalSteps).filter(x=>x!==undefined)),longestProof:range(ok.map(x=>x.proof?.longestProof).filter(x=>x!==undefined))}));
}
if(results.some(x=>x.failed))process.exitCode=1;
