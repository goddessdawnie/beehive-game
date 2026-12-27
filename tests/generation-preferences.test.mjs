import test from 'node:test';
import assert from 'node:assert/strict';
import {DRAW_WEIGHTS,shuffledDraws,seedForKind,drawKindFor,stockFormula,repeatedPhrase} from '../js/cryptogram.js';
import {violatesCreativePreference,purposefulSuggestion,threeModes} from '../supabase/functions/three-things/suggestion-guard.js';
import {validateQuest} from '../supabase/functions/cryptogram/creative-quest.js';
test('weighted draw bags retain exact probabilities and seed-compatible reward proofs',()=>{
 for(let i=0;i<30;i++){
  const bag=shuffledDraws(i),counts={};assert.equal(bag.length,100);
  for(const kind of bag){counts[kind]=(counts[kind]||0)+1;assert.equal(drawKindFor(seedForKind(i,kind))??'quote',kind);}
  assert.deepEqual(counts,DRAW_WEIGHTS);
 }
 assert.notDeepEqual(shuffledDraws(1),shuffledDraws(2));
});
test('stock formula and short repeated fragments rejected but independent jokes survive',()=>{
 for(const line of ['By royal decree, my socks are sovereign.','The cat is innocent. You may thank me later.','No dragon has ever misplaced anything, merely concealed it strategically.'])assert.ok(stockFormula(line));
 assert.ok(repeatedPhrase('I find the cupboard suspiciously polished. Cats are innocent.', ['The cupboard suspiciously polished itself yesterday.']));
 assert.ok(repeatedPhrase('My exquisite cushion is now under formal protection.', ['My exquisite cushion has a dedicated guard.']));
 assert.ok(!repeatedPhrase('A hedgehog can look very stern in a small hat.',['The cupboard suspiciously polished itself yesterday.']));
});
test('negative preference applies to both titles and details without banning all creative hobbies',()=>{
 for(const title of ['Compose a two-line song to the faucet','Write a poem about the cat','Make up a silly jingle','Draft a haiku','Invent a limerick','Serenade the desk','Pen an ode to dust'])assert.ok(violatesCreativePreference({title}),title);
 assert.ok(violatesCreativePreference({title:'A little challenge',detail:'Write a ballad about the teaspoons.'}));
 for(const title of ['Listen to a song','Read a poem','Draw a dragon','Write a shopping list','Scrub the kitchen faucet'])assert.ok(!violatesCreativePreference({title}),title);
 const quest=(title,category)=>({suggestion:{title,detail:'The estate will benefit.',category,difficulty:'tiny'}});
 assert.equal(validateQuest(quest('Write a six-word estate listing','creative')),null);
 assert.equal(validateQuest(quest('Compose a two-line song','creative')),null);
 assert.ok(validateQuest(quest('Scrub the kitchen faucet','cleaning')));
 assert.ok(!purposefulSuggestion({title:'Organize an imaginary party',category:'household'}));
});
test('Three Things rotates across single replaces and batches at 40/30/30',()=>{
 const got=[...threeModes(0,3),...threeModes(3,1),...threeModes(4,3),...threeModes(7,3)];
 const counts={};for(const m of got)counts[m]=(counts[m]||0)+1;
 assert.deepEqual(counts,{existing:4,purposeful:3,playful:3});
});
