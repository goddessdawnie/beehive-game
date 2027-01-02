// Acrostic v1 shares the established cipher alphabet, seeded random generator and
// quote proof; displayed numbers are the 1-based positions of cipher letters.
import {ALPHABET,normalized,rng,substitution,encode,decode,validMessage,validSeed} from './cryptogram.js?v=20270102-kaedoku11';
import {CLUE_POOL} from './acrostic-clues.js?v=20261231-acrostic2';
export const GRADES=Object.freeze(['Gentle','Classic','Tricky','Fiendish']);
const letters=s=>[...new Set(normalized(s).match(/[A-Z]/g)||[])];
const number=c=>ALPHABET.indexOf(c)+1;
export const clueNumber=c=>number(c);
export const numberKey=n=>Number.isInteger(n)&&n>=1&&n<=26?ALPHABET[n-1]:null;
// Numeric labels are unconstrained: unlike alphabetic cryptograms they have
// no meaningful "self" assignment. Use a regular Fisher-Yates shuffle.
export function numberSubstitution(seed){
 const a=[...ALPHABET],r=rng(seed^0x12d8ab29);
 for(let i=25;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
 return Object.fromEntries([...ALPHABET].map((c,i)=>[c,a[i]]));
}
export const encodeNumbers=(line,seed)=>{const map=numberSubstitution(seed);return normalized(line).replace(/[A-Z]/g,c=>map[c]);};
export function checkedGuesses(g){
 if(!g||typeof g!=='object'||Array.isArray(g))return false;
 const pairs=Object.entries(g);return pairs.every(([k,v])=>/^[A-Z]$/.test(k)&&typeof v==='string'&&/^[A-Z]$/.test(v))&&new Set(pairs.map(x=>x[1])).size===pairs.length;
}
export function assign(g,key,plain){
 if(!/^[A-Z]$/.test(key)||!(plain===''||/^[A-Z]$/.test(plain)))return g;
 const next={...g};delete next[key];if(plain){for(const k of Object.keys(next))if(next[k]===plain)delete next[k];next[key]=plain;}return next;
}
export function acrosticClues(line,seed,grade='Classic'){
 if(!validMessage(line)||!validSeed(seed)||!GRADES.includes(grade))throw Error('Invalid acrostic source');
 const random=rng(seed^0x8a6bd42f),target=new Set(letters(line)),uncovered=new Set(target);
 const maxTier={Gentle:1,Classic:2,Tricky:3,Fiendish:3}[grade],minTier={Gentle:1,Classic:1,Tricky:2,Fiendish:3}[grade];
 const pool=CLUE_POOL.filter(x=>x.tier<=maxTier).map(x=>({...x,letters:letters(x.word),tie:random()}));
 const out=[];
 // Rare quote letters get priority. Definitions need not consume the exact
 // multiset; all occurrences of a number in either section remain linked.
 while(uncovered.size){
  const frequencies=Object.fromEntries([...uncovered].map(c=>[c,pool.filter(v=>v.letters.includes(c)).length]));
  const candidates=pool.filter(v=>!out.includes(v)&&v.letters.some(c=>uncovered.has(c))).map(v=>{
   const score=v.letters.filter(c=>uncovered.has(c)).reduce((a,c)=>a+1+8/Math.max(1,frequencies[c]),0);
   return {v,score:score*(v.tier>=minTier?1:.72)+(v.tier>=minTier?.5:0)+v.tie*.7};
  }).sort((a,b)=>b.score-a.score);
  if(!candidates.length)throw Error('Clue pool cannot cover the quote');
  const chosen=candidates[0].v;out.push(chosen);for(const c of chosen.letters)uncovered.delete(c);
 }
 // A moderate set of words gives the player several independent starts;
 // choose connected words and prefer the selected difficulty's vocabulary.
 const minimum={Gentle:9,Classic:8,Tricky:8,Fiendish:8}[grade];
 const known=new Set(out.flatMap(v=>v.letters));
 while(out.length<minimum){
  const options=pool.filter(v=>!out.includes(v)&&v.letters.some(c=>target.has(c)))
   .map(v=>({v,score:(v.tier>=minTier?4:0)+v.letters.filter(c=>known.has(c)).length/4+random()*3}))
   .sort((a,b)=>b.score-a.score);
  if(!options.length)break;
  out.push(options[0].v);for(const c of options[0].v.letters)known.add(c);
 }
 for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
 return out.map(({word,definition,tier})=>({word,definition,tier,cipher:encodeNumbers(word,seed)}));
}
// V1 above remains frozen for already saved puzzles with no explicit word list.
// New boards remember only ten sets of words, not their quotes or answers.
export const CLUE_COOLDOWN=10;
const maxClues=26;
const bank=new Map(CLUE_POOL.map(v=>[v.word,v]));
export function recentClueBoards(value){
 return Array.isArray(value)?value.slice(0,CLUE_COOLDOWN).filter(row=>Array.isArray(row)&&row.length<=maxClues&&row.length>0&&row.every(w=>bank.has(w))).map(row=>[...new Set(row)]):[];
}
export function rememberClueBoard(history,words){
 const recent=recentClueBoards(history);
 if(!Array.isArray(words)||!words.length||words.length>maxClues||words.some(w=>!bank.has(w)))return recent;
 if(JSON.stringify(recent[0])===JSON.stringify(words))return recent;
 return [words.slice(),...recent].slice(0,CLUE_COOLDOWN);
}
export function variedAcrosticClues(line,seed,grade,recent=[]){
 if(!validMessage(line)||!validSeed(seed)||!GRADES.includes(grade))throw Error('Invalid acrostic source');
 const random=rng(seed^0xd86af295),target=new Set(letters(line)),uncovered=new Set(target);
 const maxTier={Gentle:1,Classic:2,Tricky:3,Fiendish:3}[grade],minTier={Gentle:1,Classic:1,Tricky:2,Fiendish:3}[grade];
 const age=new Map();
 recentClueBoards(recent).forEach((row,i)=>row.forEach(w=>{if(!age.has(w))age.set(w,i);}));
 const pool=CLUE_POOL.filter(v=>v.tier<=maxTier&&letters(v.word).some(c=>target.has(c))).map(v=>({...v,letters:letters(v.word),age:age.get(v.word)??CLUE_COOLDOWN}));
 const out=[];
 // Choose the most constrained remaining letter first, then sample a word
 // instead of repeatedly winning a deterministic long-word score contest.
 // Fresh words always outrank cooled words. Relax only for unavoidable
 // letter coverage, preferring the word least recently encountered.
 function pick(options,coverage){
  const oldest=Math.max(...options.map(v=>v.age));
  const eligible=options.filter(v=>v.age===oldest);
  const weights=eligible.map(v=>{
   const n=v.letters.filter(c=>coverage.has(c)).length;
   return (v.tier>=minTier?3:1)*(1+n*n);
  });
  let draw=random()*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<eligible.length;i++){draw-=weights[i];if(draw<0)return eligible[i];}
  return eligible.at(-1);
 }
 while(uncovered.size){
  const options=pool.filter(v=>!out.includes(v)&&v.letters.some(c=>uncovered.has(c)));
  const constrained=[...uncovered].map(c=>({c,options:options.filter(v=>v.letters.includes(c))}));
  constrained.sort((a,b)=>a.options.filter(v=>v.age===CLUE_COOLDOWN).length-b.options.filter(v=>v.age===CLUE_COOLDOWN).length||a.options.length-b.options.length);
  if(!constrained[0].options.length)throw Error('Clue pool cannot cover the quote');
  const v=pick(constrained[0].options,uncovered);out.push(v);for(const c of v.letters)uncovered.delete(c);
 }
 const minimum={Gentle:9,Classic:8,Tricky:8,Fiendish:8}[grade];
 while(out.length<minimum){
  const options=pool.filter(v=>!out.includes(v));
  if(!options.length)break;
  const fresh=options.filter(v=>v.age===CLUE_COOLDOWN);
  // No repeats just to reach the preferred count if coverage is complete.
  if(!fresh.length)break;
  out.push(pick(fresh,new Set()));
 }
 for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
 return out.map(({word,definition,tier})=>({word,definition,tier,cipher:encodeNumbers(word,seed)}));
}
function savedClues(line,seed,grade,words){
 const maxTier={Gentle:1,Classic:2,Tricky:3,Fiendish:3}[grade],target=new Set(letters(line));
 if(!validMessage(line)||!validSeed(seed)||!GRADES.includes(grade)||!Array.isArray(words)||words.length<1||words.length>maxClues||new Set(words).size!==words.length)throw Error('Invalid saved clues');
 const clues=words.map(w=>{
  const v=bank.get(w);
  if(!v||v.tier>maxTier||!letters(w).some(c=>target.has(c)))throw Error('Invalid saved clue word');
  return {...v,cipher:encodeNumbers(w,seed)};
 });
 const covered=new Set(clues.flatMap(v=>letters(v.word)));
 if([...target].some(c=>!covered.has(c)))throw Error('Incomplete saved clues');
 return clues;
}
export function makeAcrostic(line,seed,grade,options){
 const clues=options?.words!==undefined?savedClues(line,seed,grade,options.words):options?variedAcrosticClues(line,seed,grade,options.recent):acrosticClues(line,seed,grade);
 const cipher=encodeNumbers(line,seed);
 const union=[...new Set((cipher+' '+clues.map(c=>c.cipher).join(' ')).match(/[A-Z]/g))];
 return {cipher,clues,used:union};
}
export function acrosticSolved(puzzle,guesses,line){
 return checkedGuesses(guesses)&&decode(puzzle.cipher,guesses)===normalized(line)&&
 puzzle.clues.every(c=>decode(c.cipher,guesses)===c.word);
}
export function acrosticHint(puzzle,guesses,seed,random=Math.random){
 const inverse=Object.fromEntries(Object.entries(numberSubstitution(seed)).map(([p,k])=>[k,p]));
 const wrong=puzzle.used.filter(k=>guesses[k]&&guesses[k]!==inverse[k]);
 if(wrong.length){const next={...guesses};for(const k of wrong)delete next[k];return {guesses:next,removed:wrong,added:null};}
 const free=puzzle.used.filter(k=>!guesses[k]);if(!free.length)return {guesses,removed:[],added:null};
 const k=free[Math.min(free.length-1,Math.floor(random()*free.length))];return {guesses:{...guesses,[k]:inverse[k]},removed:[],added:{cipher:k,plain:inverse[k]}};
}
export function acrosticGivens(puzzle,seed,grade){
 const order=[...puzzle.used],r=rng(seed^0x44ac392);
 for(let i=order.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
 const inverse=Object.fromEntries(Object.entries(numberSubstitution(seed)).map(([plain,cipher])=>[cipher,plain]));
 return Object.fromEntries(order.slice(0,{Gentle:4,Classic:1,Tricky:0,Fiendish:0}[grade]).map(c=>[c,inverse[c]]));
}
// The established endpoint independently verifies the quotation, uses the
// same message fingerprint and pays at most one coin across either game.
export function quoteClaim(state,puzzle){
 if(!acrosticSolved(puzzle,state.guesses,state.line))return null;
 const actual=substitution(state.seed),nums=numberSubstitution(state.seed);
 const guesses=Object.fromEntries(letters(state.line).map(plain=>[actual[plain],state.guesses[nums[plain]]]));
 return {action:'claim',id:state.id,seed:state.seed,cipher:encode(state.line,state.seed),guesses,dynamic:state.dynamic};
}
