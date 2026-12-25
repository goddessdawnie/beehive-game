// Offline, deterministic candidate generation. Output is a reviewable JSON deck;
// never overwrites the production bank or reward catalog.
import {solve,rngFromSeed,sizes} from '../js/kaedoku.js';
import {gradePuzzle} from '../js/kaedoku-logic.js';
import {puzzleBank,puzzleGrades} from '../js/kaedoku-puzzles.js';
import {writeFileSync} from 'node:fs';
const targets={5:{easy:64,medium:56,hard:32,fiendish:8},7:{easy:64,medium:56,hard:32,fiendish:8},9:{easy:128,medium:112,hard:64,fiendish:16}};
const n=Number(process.argv[2]);
if(!sizes.includes(n))throw Error('Specify size');
// Replay the original expansion from stable pre-expansion prefixes, even after release.
const prefix={5:77,7:77,9:82}[n],output=process.argv[3]??`result-${n}.json`;
const rand=rngFromSeed(20261225+n), bank=puzzleBank[n].slice(0,prefix),grades=puzzleGrades[n].slice(0,prefix);
const counts=Object.fromEntries(Object.keys(targets[n]).map(t=>[t,grades.filter(g=>g===t).length]));
const N=n*n,range=Array.from({length:N},(_,i)=>i);
const adjacent=range.map(i=>[i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0&&j<N));
const edges=range.flatMap(i=>adjacent[i].filter(j=>j>i).map(j=>[i,j]));
const transforms=Array.from({length:8},(_,k)=>range.map(i=>{let r=Math.floor(i/n),c=i%n;if(k>=4)c=n-1-c;for(let a=0;a<k%4;a++)[r,c]=[c,n-1-r];return r*n+c;}));
function signature(a,map=range){return edges.map(([i,j])=>a[map[i]]===a[map[j]]?'0':'1').join('');}
const variants=bank.map(b=>transforms.map(m=>signature(b,m)));
const solutions=new Set(bank.map(b=>solve(n,[...b].map(Number))[0].join(',')));
const exact=new Set(bank);
const minDist={5:4,7:7,9:12}[n];
function distant(s){for(const list of variants)for(const v of list){let d=0;for(let i=0;i<s.length&&d<minDist;i++)d+=s[i]!==v[i];if(d<minDist)return false;}return true;}
function pick(a){return a[Math.floor(rand()*a.length)]}
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a}
function placement(){let cols=[];function visit(used){if(cols.length===n)return true;for(let c of shuffle(Array.from({length:n},(_,i)=>i))){if((used&(1<<c))||(cols.length&&Math.abs(c-cols.at(-1))<=1))continue;cols.push(c);if(visit(used|(1<<c)))return true;cols.pop();}return false;}visit(0);return cols.map((c,r)=>r*n+c);}
function grow(){let dragons=placement(),a=Array(N).fill(-1);dragons.forEach((i,r)=>a[i]=r);let strength=pick([0,1,2,3,5,8]),weights=dragons.map(()=>Math.exp(strength*(rand()-.5)));for(let left=N-n;left>0;left--){let options=[],total=0;for(let i of range){if(a[i]<0)continue;for(let j of adjacent[i])if(a[j]<0){total+=weights[a[i]];options.push([j,a[i],total]);}}let roll=rand()*total;let [j,r]=options.find(x=>x[2]>roll)??options.at(-1);a[j]=r;}return a;}
function connected(a,r){let cells=range.filter(i=>a[i]===r);if(!cells.length)return false;let seen=new Set([cells[0]]),q=[cells[0]];for(let i of q)for(let j of adjacent[i])if(a[j]===r&&!seen.has(j)){seen.add(j);q.push(j);}return seen.size===cells.length;}
function mutate(){let missing=['hard','fiendish'].filter(t=>counts[t]<targets[n][t]);let ids=grades.flatMap((t,i)=>missing.includes(t)?[i]:[]);if(!ids.length)return grow();let a=[...bank[pick(ids)]].map(Number);for(let k=0;k<2+Math.floor(rand()*8);k++){let i=pick(range),r=pick(adjacent[i].map(j=>a[j]).filter(r=>r!==a[i]));if(r===undefined)continue;let old=a[i];a[i]=r;if(!connected(a,old))a[i]=old;}return a;}
let attempts=0,start=Date.now(),unique=0,last=0;
while(Object.keys(counts).some(t=>counts[t]<targets[n][t])&&attempts<2000000){
 attempts++;
 let a=(n===5&&counts.easy>=targets[n].easy&&counts.medium>=targets[n].medium&&rand()<.75)?mutate():grow();
 let layout=a.join('');if(exact.has(layout))continue;
 let s=solve(n,a);if(s.length!==1)continue;s=s[0];unique++;
 if(n>=7&&solutions.has(s.join(',')))continue;
 let tier=gradePuzzle(n,a).tier;if(counts[tier]>=targets[n][tier])continue;
 if(!distant(signature(a)))continue;
 bank.push(layout);grades.push(tier);counts[tier]++;exact.add(layout);solutions.add(s.join(','));variants.push(transforms.map(m=>signature(a,m)));
 if(bank.length%10===0||Date.now()-last>10000){console.log(n,attempts,unique,counts,'secs',Math.round((Date.now()-start)/1000));last=Date.now();}
 if(bank.length%5===0)writeFileSync(output,JSON.stringify({bank,grades,counts,attempts}));
}
writeFileSync(output,JSON.stringify({bank,grades,counts,attempts}));console.log('DONE',n,attempts,counts,Date.now()-start);
