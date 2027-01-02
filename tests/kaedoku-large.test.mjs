import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solve,encodeLayout,decodeLayout,isSolved,sizes} from '../js/kaedoku.js';
import {gradePuzzle,challengeProfile,teachingHint,applyTeachingHint,territoryNames} from '../js/kaedoku-logic.js';
import {canonicalLayout,createPuzzleSearch,validateGenerated,tierForDraw,hasBalancedTerritories,isFreshLayout,selectFallback,classifyChallenge,rewardTier} from '../js/kaedoku-generate.js';
import {largeSeeds} from '../js/kaedoku-large-seeds.js';
const tiers=['easy','medium','hard','fiendish','nefarious','diabolical'];
test('11×11 codec preserves old IDs and carries the eleventh region unambiguously',()=>{
 assert.deepEqual(sizes,[5,7,9,11]);assert.equal(encodeLayout([0,4,8,9,10]),'0489a');assert.deepEqual(decodeLayout('0489a'),[0,4,8,9,10]);
 assert.equal(territoryNames.length,11);
 assert.equal(validateGenerated(9,'a'.repeat(81),[]),null);assert.equal(validateGenerated(11,'b'.repeat(121),[]),null);assert.equal(validateGenerated(11,'A'.repeat(121),[]),null);
 assert.equal(selectFallback(11,'hard',[],[],()=>0),null);assert.equal(selectFallback(11,'easy',[],[],()=>0,'relaxing'),null);
 assert.deepEqual([0,.05,.20,.65,.80,.95].map(x=>tierForDraw(x,11)),tiers);
 assert.deepEqual([0,.6,.95].map(x=>tierForDraw(x,11,'relaxing')),tiers.slice(0,3));
});
test('11×11 all tiers generate fresh, valid, distinct, teachable boards with existing reward semantics',()=>{
 const recent=[],blocked=[],seedKeys=new Set(largeSeeds.map(s=>s.layout));
 for(let i=0;i<12;i++){
  const tier=tiers[i%6],seed=20261226+i*32197,search=createPuzzleSearch(11,tier,seed,recent,blocked);let b;
  for(let j=0;j<300&&!b;j++)b=search.step();assert.ok(b,tier);
  const a=decodeLayout(b.layout),key=canonicalLayout(11,b.layout),sol=solve(11,a);
  assert.ok(hasBalancedTerritories(11,b.layout));assert.equal(sol.length,1);assert.ok(a.includes(10));assert.ok(isFreshLayout(11,b.layout,recent));
  const v=validateGenerated(11,b.layout,sol[0]);assert.ok(v);assert.equal(v.tier,rewardTier(tier));assert.equal(v.id,'g1:11:'+key);
  assert.equal(classifyChallenge(11,b.layout,v.tier),tier);assert.ok(!seedKeys.has(key)&&!blocked.includes(key));
  const reflected=b.layout.match(/.{11}/g).map(x=>[...x].reverse().join('')).join('');assert.equal(canonicalLayout(11,reflected),key);assert.equal(validateGenerated(11,b.layout,sol[0].slice(1)),null);
  if(i===4||i===5){let marks=Array(121).fill(0),steps=0;while(!isSolved(11,a,marks.flatMap((m,j)=>m===2?[j]:[]))&&steps++<242){const h=teachingHint(11,a,marks);assert.ok(h);assert.ok(h.place.every(j=>sol[0].includes(j)));assert.ok(h.remove.every(j=>!sol[0].includes(j)));marks=applyTeachingHint(marks,h);}assert.ok(isSolved(11,a,marks.flatMap((m,j)=>m===2?[j]:[])));}
  recent.push(b.layout);blocked.push(key);
 }
});
