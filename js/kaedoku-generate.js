import {rngFromSeed,solve,sizes} from './kaedoku.js';
import {puzzleBank,puzzleGrades} from './kaedoku-puzzles.js';
import {gradePuzzle} from './kaedoku-logic.js';
const tiers=['easy','medium','hard','fiendish'];
// One tunable distribution for all board sizes. Integer cumulative thresholds
// avoid float accumulation at the boundaries.
export const difficultyWeights=Object.freeze({easy:5,medium:15,hard:45,fiendish:35});
export function tierForDraw(r){
 let cumulative=0;for(const tier of tiers){cumulative+=difficultyWeights[tier];if(r<cumulative/100)return tier;}return tiers.at(-1);
}
export const generationBudgetMs=9000;
export const generationWatchdogMs=10000;
const minBoundaryDistance={5:4,7:9,9:20};
export function boardGeometry(n){
 const cells=Array.from({length:n*n},(_,i)=>i);
 const neighbors=cells.map(i=>[i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0&&j<n*n));
 const edges=cells.flatMap(i=>neighbors[i].filter(j=>j>i).map(j=>[i,j]));
 const maps=Array.from({length:8},(_,k)=>cells.map(i=>{let r=Math.floor(i/n),c=i%n;if(k>=4)c=n-1-c;for(let a=0;a<k%4;a++)[r,c]=[c,n-1-r];return r*n+c;}));
 return {cells,neighbors,edges,maps};
}
function signature(a,edges,map){return edges.map(([i,j])=>a[map[i]]===a[map[j]]?'0':'1').join('');}
function referenceSignatures(recent,edges,maps,N){
 return recent.filter(s=>typeof s==='string'&&s.length===N).flatMap(s=>maps.map(m=>signature(s,edges,m)));
}
function distantFrom(sig,references,minDistance){
 for(const v of references){let d=0;for(let i=0;i<sig.length&&d<minDistance;i++)d+=sig[i]!==v[i];if(d<minDistance)return false;}return true;
}
export function isFreshLayout(n,layout,recent){
 const {cells,edges,maps}=boardGeometry(n);
 return distantFrom(signature(layout,edges,cells),referenceSignatures(recent,edges,maps,n*n),minBoundaryDistance[n]);
}
// Emergency bank only, never a lower tier. Prefer unseen safe layouts; then
// allow older, sufficiently different saved layouts. Returning null means
// retain the current puzzle instead of running the same one again.
export function selectFallback(n,tier,recent,seen,random=Math.random){
 const {cells,edges,maps}=boardGeometry(n),references=referenceSignatures(recent,edges,maps,n*n);
 const desired=tiers.indexOf(tier),known=new Set(seen);
 const safe=puzzleBank[n].flatMap((layout,index)=>{
  const level=tiers.indexOf(puzzleGrades[n][index]);
  return level>=desired&&hasBalancedTerritories(n,layout)&&distantFrom(signature(layout,edges,cells),references,minBoundaryDistance[n])?[{index,level}]:[];
 });
 for(const unseenOnly of [true,false]){
  for(let level=desired;level<tiers.length;level++){
   const candidates=safe.filter(x=>x.level===level&&(!unseenOnly||!known.has(x.index)));
   if(candidates.length)return candidates[Math.min(candidates.length-1,Math.floor(random()*candidates.length))].index;
  }
 }
 return null;
}
export function canonicalLayout(n,layout){
 const {cells,maps}=boardGeometry(n);
 return maps.map(m=>{const ids=new Map();return cells.map(i=>{const c=layout[m[i]];if(!ids.has(c))ids.set(c,ids.size);return ids.get(c);}).join('');}).sort()[0];
}
// A single cap is not enough: two huge regions can leave almost every other
// dragon predetermined. Apply these distribution checks to new draws only,
// never to validation of previously issued boards or reward receipts.
export function hasBalancedTerritories(n,layout){
 if(!sizes.includes(n)||!layout||layout.length!==n*n)return false;
 const counts=Array(n).fill(0);for(const c of layout){const r=Number(c);if(!Number.isInteger(r)||r<0||r>=n)return false;counts[r]++;}
 if(counts.some(c=>!c))return false;
 counts.sort((a,b)=>b-a);
 return counts[0]<=3*n&&counts[0]+counts[1]<=Math.floor(n*n*({5:.60,7:.50,9:.45}[n]))
  &&counts.filter(c=>c===1).length<=2&&counts.filter(c=>c<=2).length<=Math.floor(n/2);
}
export function createPuzzleSearch(n,tier,seed,recent=[],blocked=[]){
 if(!sizes.includes(n)||!tiers.includes(tier))throw Error('Invalid generation parameters');
 const rand=rngFromSeed(seed),{cells,neighbors,edges,maps}=boardGeometry(n),N=n*n,cap=Math.min(3*n,Math.floor(N*.58)),minDistance=minBoundaryDistance[n];
 const desired=tiers.indexOf(tier),prior=referenceSignatures(recent,edges,maps,N);
 const forbidden=new Set(blocked),parents=[];let attempts=0;
 // Seed a secondary evolutionary search with well-distributed legacy shapes.
 // They are not outputs: we still require a fresh canonical key, unique
 // solution, actual difficulty, and meaningful boundary distance.
 const templates=puzzleBank[n].flatMap((layout,i)=>hasBalancedTerritories(n,layout)?[{layout,level:tiers.indexOf(puzzleGrades[n][i])}]:[]);
 const references=[...prior,...referenceSignatures(templates.map(x=>x.layout),edges,maps,N)];
 const pick=a=>a[Math.floor(rand()*a.length)];
 const shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 function placement(){let cols=[];function visit(used){if(cols.length===n)return true;for(let c of shuffle(Array.from({length:n},(_,i)=>i))){if((used&(1<<c))||(cols.length&&Math.abs(c-cols.at(-1))<=1))continue;cols.push(c);if(visit(used|(1<<c)))return true;cols.pop();}return false;}visit(0);return cols.map((c,r)=>r*n+c);}
 function grow(){
  const a=Array(N).fill(-1),counts=Array(n).fill(1),dragons=placement();dragons.forEach((i,r)=>a[i]=r);
  // Choose a territory first, not a frontier edge: otherwise a growing
  // territory gets more tickets in the lottery merely for being bigger.
  // Vary the growth targets independently of the requested deduction tier.
  const spread=pick([1,2,3]),targets=dragons.map(()=>Math.exp(spread*(rand()-.5)));
  const pressure=pick([.35,.7,1.2]);
  // A few forced starts make Easy feasible without starving most regions.
  const starterCount=desired===0?pick([1,1,2,2,0]):desired===1?pick([0,1,1,2]):pick([0,1,1,2]);
  const order=shuffle(Array.from({length:n},(_,i)=>i));
  const starters=new Set(order.slice(0,starterCount));
  const pairs=new Set(order.slice(starterCount,starterCount+(desired<=1&&n===9?pick([0,1,2]):0)));
  for(let left=N-n;left>0;left--){
   const frontier=Array.from({length:n},()=>[]);
   for(let i of cells)if(a[i]>=0&&!starters.has(a[i])&&counts[a[i]]<(pairs.has(a[i])?2:cap))for(let j of neighbors[i])if(a[j]<0)frontier[a[i]].push(j);
   let options=[],total=0;
   for(let r=0;r<n;r++)if(frontier[r].length){
    total+=targets[r]/Math.pow(counts[r],pressure);options.push([r,total]);
   }
   if(!options.length)return null;
   const roll=rand()*total,[r]=options.find(x=>x[1]>roll)??options.at(-1);
   a[pick(frontier[r])]=r;counts[r]++;
  }
  return a;
 }
 function connected(a,r){const start=a.indexOf(r);if(start<0)return false;const seen=new Set([start]),q=[start];for(let i of q)for(let j of neighbors[i])if(a[j]===r&&!seen.has(j)){seen.add(j);q.push(j);}return q.length===a.filter(v=>v===r).length;}
 function mutate(){
  const delta=Math.min(...parents.map(p=>Math.abs(p.level-desired)));
  let a=pick(rand()<.75?parents.filter(p=>Math.abs(p.level-desired)===delta):parents).a.slice();
  const moves=1+Math.floor(rand()*8);
  for(let k=0;k<moves;k++){const i=pick(cells),old=a[i],r=pick(neighbors[i].map(j=>a[j]).filter(v=>v!==old));if(r===undefined||a.filter(v=>v===r).length>=cap)continue;a[i]=r;if(!connected(a,old))a[i]=old;}
  return a;
 }
 function distant(a){return distantFrom(signature(a,edges,cells),references,minDistance);}
 function step(){
  attempts++;
  if(attempts===256){
   for(const {layout,level} of templates){
    const a=pick(maps).map(i=>Number(layout[i]));parents.push({a,key:a.join(''),level});
   }
  }
  const a=parents.length&&rand()<.82?mutate():grow();if(!a)return null;
  if(!hasBalancedTerritories(n,a))return null;
  const s=solve(n,a);if(s.length!==1)return null;
  const g=gradePuzzle(n,a),level=tiers.indexOf(g.tier);
  {
   const key=a.join('');
   if(!parents.some(p=>p.key===key)){
    parents.push({a,key,level});if(parents.length>30)parents.splice(Math.floor(rand()*parents.length),1);
   }
  }
  if(g.tier!==tier||!distant(a))return null;
  const layout=a.join(''),canonical=canonicalLayout(n,layout);
  if(forbidden.has(canonical)||gradePuzzle(n,[...canonical].map(Number)).tier!==tier)return null;
  return {n,layout,tier,attempts};
 }
 return {step,get attempts(){return attempts;}};
}
export function validateGenerated(n,layout,solution){
 if(!sizes.includes(n)||typeof layout!=='string'||layout.length!==n*n||[...layout].some(x=>!/[0-8]/.test(x)||Number(x)>=n))return null;
 const a=[...layout].map(Number),{neighbors}=boardGeometry(n),counts=Array(n).fill(0);a.forEach(r=>counts[r]++);
 if(Math.min(...counts)<1||Math.max(...counts)>Math.floor(n*n*.58)||counts.filter(c=>c===1).length>Math.max(2,Math.floor(n/2)))return null;
 for(let r=0;r<n;r++){
  const start=a.indexOf(r),seen=new Set([start]),q=[start];
  for(const i of q)for(const j of neighbors[i])if(a[j]===r&&!seen.has(j)){seen.add(j);q.push(j);}
  if(q.length!==counts[r])return null;
 }
 const solved=solve(n,a);
 if(solved.length!==1||!Array.isArray(solution)||solution.length!==n||!solution.every((v,i)=>v===solved[0][i]))return null;
 const canonical=canonicalLayout(n,layout),tier=gradePuzzle(n,[...canonical].map(Number)).tier;
 if(gradePuzzle(n,a).tier!==tier)return null;
 return {id:'g1:'+n+':'+canonical,tier,solution:solve(n,[...canonical].map(Number))[0]};
}

