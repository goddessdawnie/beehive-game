import test from 'node:test';
import assert from 'node:assert/strict';
import {ALPHABET,GRADES,categoryFor,localMessage,validMessage,substitution,encode,decode,clues,assign,proof,solved,normalized,fingerprint,taskMessage} from '../js/cryptogram.js';
test('seeded ciphers are bijective derangements, preserve punctuation and verify exact solutions',async()=>{
 const distinct=new Set(),texts=new Set(),counts={};
 for(let seed=0;seed<2000;seed++){
  const key=substitution(seed),inverse=Object.fromEntries(Object.entries(key).map(([a,b])=>[b,a]));
  assert.equal(new Set(Object.values(key)).size,26);
  assert.ok([...ALPHABET].every(c=>key[c]!==c));
  const msg=localMessage(seed);assert.deepEqual(msg,localMessage(seed));assert.ok(validMessage(msg.line),msg.line);
  const cipher=encode(msg.line,seed);assert.equal(cipher.replace(/[A-Z]/g,''),normalized(msg.line).replace(/[A-Z]/g,''));
  assert.equal(decode(cipher,inverse),normalized(msg.line));assert.equal(proof(seed,cipher,inverse),normalized(msg.line));assert.ok(solved(cipher,inverse,msg.line));
  assert.equal(proof(seed,cipher,{}),null);
  distinct.add(Object.values(key).join(''));texts.add(msg.line);
  const category=categoryFor(seed);counts[category]=(counts[category]||0)+1;
  for(const grade of GRADES){const given=clues(msg.line,seed,grade);assert.equal(Object.keys(given).length,{Gentle:5,Classic:3,Tricky:1,Fiendish:0}[grade]);assert.ok(Object.entries(given).every(([c,p])=>inverse[c]===p));}
 }
 assert.equal(distinct.size,2000);assert.ok(texts.size>300, String(texts.size));
 assert.ok(counts.task>200&&counts.task<280,JSON.stringify(counts));
 assert.ok(counts.personal>250&&counts.personal<350,JSON.stringify(counts));
 assert.equal(await fingerprint('HELLO'),await fingerprint('hello'));
});
test('guess replacement is one-to-one, global, undo-friendly and rejects self mappings',()=>{
 const a=assign({},'X','A'),b=assign(a,'Q','A');
 assert.deepEqual(a,{X:'A'});assert.deepEqual(b,{Q:'A'});assert.equal(decode('QQX Q!',b),'AA_ A!');
 assert.deepEqual(assign(b,'Q',''),{});assert.equal(assign(b,'Q','Q'),b);
 assert.equal(proof(2,'AAAA',{A:'B',C:'B'}),null);
 const quest=taskMessage('Clear the kitchen counter',77);assert.match(quest,/Clear the kitchen counter/);assert.ok(validMessage(quest));
});

test('Hint audits the whole board before revealing one random missing letter',async()=>{
 const {applyHint,creativeQuestFor}=await import('../js/cryptogram.js');
 const seed=77,cipher=encode('The dragon guards his glittering treasure.',seed);
 const letters=[...new Set(cipher.match(/[A-Z]/g))],inverse=Object.fromEntries(Object.entries(substitution(seed)).map(([p,c])=>[c,p]));
 const [a,b,c]=letters,wrong={ [a]:inverse[a],[b]:inverse[c],[c]:inverse[b] };
 const result=applyHint(cipher,wrong,seed,()=>{throw Error('Must not choose a new letter');});
 assert.deepEqual(result,{guesses:{[a]:inverse[a]},removed:[b,c],added:null});
 assert.deepEqual(wrong,{[a]:inverse[a],[b]:inverse[c],[c]:inverse[b]});
 const first=applyHint(cipher,result.guesses,seed,()=>0),last=applyHint(cipher,result.guesses,seed,()=>0.99999);
 assert.deepEqual(first.added,{cipher:b,plain:inverse[b]});
 assert.deepEqual(last.added,{cipher:letters.at(-1),plain:inverse[letters.at(-1)]});
 assert.equal(Object.keys(first.guesses).length,2);assert.equal(first.guesses[a],inverse[a]);
 let tasks=0,creative=0;
 for(let s=0;s<20000;s++){if(categoryFor(s)==='task')tasks++;if(creativeQuestFor(s)){assert.equal(categoryFor(s),'task');creative++;}}
 assert.ok(creative/tasks>0.45&&creative/tasks<0.55,String(creative/tasks));
});
