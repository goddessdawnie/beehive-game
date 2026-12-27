import {rngFromSeed,solve,sizes} from './kaedoku.js';
import {gradePuzzle} from './kaedoku-logic.js';
const tiers=['easy','medium','hard','fiendish'];
export const tierForDraw=r=>tiers[r<.4?0:r<.75?1:r<.95?2:3];
export function boardGeometry(n){
 const cells=Array.from({length:n*n},(_,i)=>i);
 const neighbors=cells.map(i=>[i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0&&j<n*n));
 const edges=cells.flatMap(i=>neighbors[i].filter(j=>j>i).map(j=>[i,j]));
 const maps=Array.from({length:8},(_,k)=>cells.map(i=>{let r=Math.floor(i/n),c=i%n;if(k>=4)c=n-1-c;for(let a=0;a<k%4;a++)[r,c]=[c,n-1-r];return r*n+c;}));
 return {cells,neighbors,edges,maps};
}
function signature(a,edges,map){return edges.map(([i,j])=>a[map[i]]===a[map[j]]?'0':'1').join('');}
export function canonicalLayout(n,layout){
 const {cells,maps}=boardGeometry(n);
 return maps.map(m=>{const ids=new Map();return cells.map(i=>{const c=layout[m[i]];if(!ids.has(c))ids.set(c,ids.size);return ids.get(c);}).join('');}).sort()[0];
}
export function createPuzzleSearch(n,tier,seed,recent=[],blocked=[]){
 if(!sizes.includes(n)||!tiers.includes(tier))throw Error('Invalid generation parameters');
 const rand=rngFromSeed(seed),{cells,neighbors,edges,maps}=boardGeometry(n),N=n*n,cap=Math.floor(N*.58),minDistance={5:4,7:7,9:12}[n];
 const desired=tiers.indexOf(tier),prior=recent.filter(s=>typeof s==='string'&&s.length===N).map(s=>maps.map(m=>signature(s,edges,m)));
 const forbidden=new Set(blocked),parents=[];let attempts=0;
 const pick=a=>a[Math.floor(rand()*a.length)];
 const shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 function placement(){let cols=[];function visit(used){if(cols.length===n)return true;for(let c of shuffle(Array.from({length:n},(_,i)=>i))){if((used&(1<<c))||(cols.length&&Math.abs(c-cols.at(-1))<=1))continue;cols.push(c);if(visit(used|(1<<c)))return true;cols.pop();}return false;}visit(0);return cols.map((c,r)=>r*n+c);}
 function grow(){
  const a=Array(N).fill(-1),counts=Array(n).fill(1),dragons=placement();dragons.forEach((i,r)=>a[i]=r);
  const strength=pick(desired===0?[2,3,5,8]:[0,1,2,3]),weights=dragons.map(()=>Math.exp(strength*(rand()-.5)));
  for(let left=N-n;left>0;left--){
   let options=[],total=0;
   for(let i of cells)if(a[i]>=0&&counts[a[i]]<cap)for(let j of neighbors[i])if(a[j]<0){total+=weights[a[i]];options.push([j,a[i],total]);}
   if(!options.length)return null;
   const roll=rand()*total,[j,r]=options.find(x=>x[2]>roll)??options.at(-1);a[j]=r;counts[r]++;
  }
  return a;
 }
 function connected(a,r){const start=a.indexOf(r);if(start<0)return false;const seen=new Set([start]),q=[start];for(let i of q)for(let j of neighbors[i])if(a[j]===r&&!seen.has(j)){seen.add(j);q.push(j);}return q.length===a.filter(v=>v===r).length;}
 function mutate(){
  let a=pick(parents).a.slice();const moves=1+Math.floor(rand()*5);
  for(let k=0;k<moves;k++){const i=pick(cells),old=a[i],r=pick(neighbors[i].map(j=>a[j]).filter(v=>v!==old));if(r===undefined||a.filter(v=>v===r).length>=cap)continue;a[i]=r;if(!connected(a,old))a[i]=old;}
  return a;
 }
 function distant(a){const s=signature(a,edges,cells);for(let list of prior)for(let v of list){let d=0;for(let i=0;i<s.length&&d<minDistance;i++)d+=s[i]!==v[i];if(d<minDistance)return false;}return true;}
 function step(){
  attempts++;
  const a=desired>=2&&parents.length&&rand()<.82?mutate():grow();if(!a)return null;
  const counts=Array(n).fill(0);a.forEach(r=>counts[r]++);
  if(Math.max(...counts)>cap||counts.filter(c=>c===1).length>Math.max(2,Math.floor(n/2)))return null;
  const s=solve(n,a);if(s.length!==1)return null;
  const g=gradePuzzle(n,a),level=tiers.indexOf(g.tier);
  if(desired>=2&&level>=desired-1){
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
