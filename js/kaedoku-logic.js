// Logical deduction engine shared by hints and offline difficulty grading.
import {solve,conflicts,isSolved} from './kaedoku.js?v=20270102-kaedoku11';
export const territoryNames=['Pink','Gold','Green','Blue','Lavender','Rose','Teal','Tan','Olive','Orange','Slate blue'];
const label=i=>territoryNames[i];
const range=n=>Array.from({length:n},(_,i)=>i);
const spot=(i,n)=>'row '+(Math.floor(i/n)+1)+', column '+(i%n+1);
const groupName=g=>g.type===2?label(g.id)+' territory':(g.type===0?'row ':'column ')+(g.id+1);
const typeName=t=>['rows','columns','territories'][t];
function names(gs){return gs.map(groupName).join(', ');}
function geometry(n,regions){
 const cells=range(n*n), ids=[cells.map(i=>Math.floor(i/n)),cells.map(i=>i%n),regions];
 const groups=ids.map((map,type)=>range(n).map(id=>({type,id,cells:cells.filter(i=>map[i]===id)})));
 const blocks= cells.map(a=>cells.filter(b=>a!==b&&(ids.some(map=>map[a]===map[b])||(Math.abs(ids[0][a]-ids[0][b])<=1&&Math.abs(ids[1][a]-ids[1][b])<=1))));
 return {n,cells,ids,groups,all:groups.flat(),blocks};
}
const outcome=(level,place,remove,layers,proof={})=>({level,place,remove,layers,proof});
function logicalStep(g,marks,limit=3){
 const {n,cells,groups,all,blocks,ids}=g;
 const placed=cells.filter(i=>marks[i]===2), open=i=>marks[i]===0;
 // Existing dragons directly exclude every conflicting cell.
 for(const a of placed){
  const remove=blocks[a].filter(open);
  if(remove.length)return outcome(0,[],remove,[
   'Look at the dragon in '+spot(a,n)+'.',
   'One dragon per row, column and territory; dragons also cannot touch, even diagonally.',
   'Exclude the remaining cells in that dragon’s row, column, territory and eight neighboring positions.'
  ],{focus:[a],kind:'placed'});
 }
 const pending=all.filter(group=>!group.cells.some(i=>marks[i]===2));
 const options=new Map(pending.map(group=>[group,group.cells.filter(open)]));
 if(pending.some(group=>options.get(group).length===0))return {contradiction:true};
 for(const group of pending){
  const c=options.get(group);
  if(c.length===1)return outcome(0,c,[],[
   'Take another look at '+groupName(group)+'.',
   'Every '+['row','column','territory'][group.type]+' needs exactly one dragon. How many possible cells remain here?',
   'Only '+spot(c[0],n)+' remains possible in '+groupName(group)+'.'
  ],{focus:group.cells,kind:'single'});
 }
 if(limit<1)return null;
 // Every candidate in one group excludes a common cell elsewhere; covers locked lines and adjacency.
 for(const group of pending){
  const c=options.get(group);
  const remove=cells.filter(i=>open(i)&&!c.includes(i)&&c.every(a=>blocks[a].includes(i)));
  if(remove.length){
   const locked=groups.flat().find(h=>h.type!==group.type&&c.every(i=>ids[h.type][i]===h.id)&&remove.some(i=>ids[h.type][i]===h.id));
   if(locked){
    const targets=remove.filter(i=>ids[locked.type][i]===locked.id);
    return outcome(1,[],targets,[
     'Compare '+groupName(group)+' and '+groupName(locked)+'.',
     'Every possible dragon in '+groupName(group)+' lies inside '+groupName(locked)+'. That destination must already belong to this group.',
     'Exclude the other possible cells of '+groupName(locked)+' outside '+groupName(group)+'.'
    ],{focus:c,kind:'locked'});
   }
   return outcome(1,[],remove,[
    'Look at the possible dragon positions in '+groupName(group)+' and the cells around them.',
    'A cell that would conflict with every candidate in this group cannot contain a dragon.',
    'Exclude '+remove.map(i=>spot(i,n)).join('; ')+'. Each is blocked no matter which candidate is chosen.'
   ],{focus:c,kind:'common'});
  }
 }
 if(limit<2)return null;
 // Hall sets: k distinct groups restricted to k groups of another kind reserve those groups.
 for(let a=0;a<3;a++)for(let b=0;b<3;b++){
  if(a===b)continue;
  const src=groups[a].filter(x=>options.has(x)), dest=groups[b];
  const masks=src.map(x=>options.get(x).reduce((m,i)=>m|(1<<ids[b][i]),0));
  const total=1<<src.length,counts=new Uint8Array(total),unions=new Uint32Array(total);
  const byCount=Array.from({length:src.length+1},()=>[]);
  for(let mask=1;mask<total;mask++){
   const low=mask&-mask,rest=mask^low;
   counts[mask]=counts[rest]+1;unions[mask]=unions[rest]|masks[31-Math.clz32(low)];
   byCount[counts[mask]].push(mask);
  }
  for(let k=2;k<=Math.min(src.length-1,n-1);k++){
   for(const mask of byCount[k]){
    const union=unions[mask];
    let countDest=0;for(let bits=union;bits;bits&=bits-1)countDest++;
    if(countDest<k)return {contradiction:true};
    if(countDest!==k)continue;
    const selected=src.filter((_,j)=>mask&(1<<j));
    const from=new Set(selected.map(x=>x.id));
    const remove=cells.filter(i=>open(i)&&(union&(1<<ids[b][i]))&&!from.has(ids[a][i]));
    if(!remove.length)continue;
    const to=dest.filter(x=>union&(1<<x.id));
    return outcome(2,[],remove,[
     'Compare '+names(selected)+' with '+names(to)+'.',
     'These '+k+' '+typeName(a)+' can only use the same '+k+' '+typeName(b)+'. They must reserve all of them.',
     'In '+names(to)+', exclude every candidate outside '+names(selected)+'.'
    ],{focus:selected.flatMap(x=>options.get(x)),kind:'hall'});
   }
  }
 }
 return null;
}
function apply(marks,s){
 for(const i of s.remove)marks[i]=1;
 for(const i of s.place)marks[i]=2;
}
function propagate(g,marks,trace=null){
 for(let k=0;k<g.cells.length*2;k++){
  const bad=conflicts(g.n,g.ids[2],g.cells.filter(i=>marks[i]===2));
  if(bad.size){if(trace)trace.failure={kind:'conflict',cells:[...bad]};return true;}
  const s=logicalStep(g,marks,2);
  if(!s)return false;
  if(s.contradiction){
   if(trace){
    const group=g.all.find(h=>h.cells.every(i=>marks[i]===1));
    trace.failure=group?{kind:'empty',group:groupName(group),cells:group.cells}:{kind:'capacity',cells:[]};
   }
   return true;
  }
  if(trace)trace.steps.push({place:s.place,remove:s.remove,text:s.layers.at(-1),level:s.level});
  apply(marks,s);
 }
 return false;
}
function deepStep(g,marks){
 // Prove a candidate impossible under an assumption, first with deductions.
 const candidates=g.cells.filter(i=>marks[i]===0);
 for(const i of candidates){
  const copy=marks.slice();copy[i]=2;
  if(propagate(g,copy)){
   return outcome(3,[],[i],[
    'Consider the candidates in '+groupName(g.groups[2][g.ids[2][i]])+'. One possible placement leads to a contradiction.',
    'Try a hypothetical dragon in '+spot(i,g.n)+', and follow its forced exclusions and placements. Can all groups still receive one?',
    'That assumption eventually leaves a group impossible or creates a conflict. Exclude '+spot(i,g.n)+'.'
   ],{kind:'deep',focus:[i],assume:i});
  }
 }
 // A complete feasibility proof is a last-resort conditional hint, not an automatic answer.
 const must=g.cells.filter(i=>marks[i]===2),excluded=g.cells.filter(i=>marks[i]===1);
 for(const i of candidates)if(!solve(g.n,g.ids[2],{limit:1,must:[...must,i],excluded}).length){
  return outcome(3,[],[i],[
   'Try conditional reasoning in '+groupName(g.groups[2][g.ids[2][i]])+'.',
   'Assume a dragon at '+spot(i,g.n)+'. Try to complete the remaining groups without breaking any rule.',
   'No valid completion exists under that assumption, so '+spot(i,g.n)+' must be excluded.'
  ],{kind:'deep',focus:[i],assume:i});
 }
 return null;
}
export function gradePuzzle(n,regions){
 const g=geometry(n,regions),marks=Array(n*n).fill(0);let hardest=0,steps=0;
 while(steps<n*n*2&&!isSolved(n,regions,g.cells.filter(i=>marks[i]===2))){
  const s=logicalStep(g,marks,2)??deepStep(g,marks);
  if(!s||s.contradiction)throw Error('Unable to grade uniquely solvable puzzle');
  hardest=Math.max(hardest,s.level);apply(marks,s);steps++;
 }
 if(!isSolved(n,regions,g.cells.filter(i=>marks[i]===2)))throw Error('Grading did not finish');
 return {tier:['easy','medium','hard','fiendish'][hardest],steps};
}
// Measure how hard the *least* costly available contradiction is at each
// logical impasse. Counting only the first candidate would reward arbitrary
// candidate ordering instead of reasoning complexity. No change to legacy
// reward grades or the interactive teaching engine.
export function challengeProfile(n,regions){
 const g=geometry(n,regions),marks=Array(n*n).fill(0);
 let conditionalSteps=0,longestProof=0,searchStalls=0,advancedSteps=0;
 for(let step=0;step<n*n*2&&!isSolved(n,regions,g.cells.filter(i=>marks[i]===2));step++){
  const logical=logicalStep(g,marks,2);
  if(logical?.contradiction)throw Error('Invalid challenge board');
  if(logical){if(logical.level>0)advancedSteps++;apply(marks,logical);continue;}
  let best=null;
  for(const i of g.cells.filter(i=>marks[i]===0)){
   const copy=marks.slice(),trace={steps:[]};copy[i]=2;
   if(!propagate(g,copy,trace))continue;
   // Mechanical exclusions following a placement are not independent deductions.
   const cost=trace.steps.reduce((sum,s)=>sum+(s.place.length?1:s.level>0?s.level:0),0);
   if(!best||cost<best.cost)best={i,cost};
   if(cost===0)break;
  }
  conditionalSteps++;
  if(best){longestProof=Math.max(longestProof,best.cost);marks[best.i]=1;}
  else{
   const proof=deepStep(g,marks);
   if(!proof||proof.contradiction)throw Error('Cannot grade challenge board');
   searchStalls++;apply(marks,proof);
  }
 }
 if(!isSolved(n,regions,g.cells.filter(i=>marks[i]===2)))throw Error('Challenge grading did not finish');
 return {conditionalSteps,longestProof,searchStalls,advancedSteps};
}
// A fully local, inspectable proof. No hypothetical move is committed.
// Direct contradictions take precedence over deeper search because the
// player can see the entire reason without following a hidden solver.
function directContradiction(g,marks){
 const pending=g.all.filter(group=>!group.cells.some(i=>marks[i]===2));
 for(const i of g.cells.filter(i=>marks[i]===0)){
  const blocked=pending.find(group=>!group.cells.includes(i)&&group.cells.some(j=>marks[j]===0)&&group.cells.filter(j=>marks[j]===0).every(j=>g.blocks[i].includes(j)));
  if(blocked){
   const consequences=blocked.cells.filter(j=>marks[j]===0);
   return outcome(3,[],[i],[
    'Imagine a dragon at '+spot(i,g.n)+'.',
    'That placement blocks every remaining candidate in '+groupName(blocked)+'.',
    'Exclude '+spot(i,g.n)+'; '+groupName(blocked)+' still needs a dragon.'
   ],{kind:'contradiction',focus:[i,...consequences],assume:i,consequences,group:groupName(blocked)});
  }
 }
 return null;
}
const voice={
 placed:'A dragon has claimed its territory. Do try to respect the borders.',
 single:'His Lordship sees exactly one suitable residence. How embarrassing for the other squares.',
 locked:'A territorial dispute, apparently. Observe which spaces are already spoken for.',
 common:'Wherever this dragon settles, some neighbors are quite out of luck.',
 hall:'A reservation for several dragons. The other guests will have to sit elsewhere.',
 contradiction:'An excellent spot, if your ambition is to make the entire puzzle impossible.',
 mistake:'An unfortunate little mark. His Lordship suggests reconsidering it.',
 deep:'One of those seemingly promising placements has a rather fatal flaw.'
};
export function teachingHint(n,regions,marks){
 const g=geometry(n,regions),must=g.cells.filter(i=>marks[i]===2),excluded=g.cells.filter(i=>marks[i]===1);
 const bad=conflicts(n,regions,must);
 if(bad.size){
  const a=[...bad][0],solution=solve(n,regions,{limit:1})[0];
  const wrong=must.find(i=>!solution?.includes(i))??a;
  return {kind:'mistake',comment:voice.mistake,focus:[...bad],clear:[wrong],place:[],remove:[],text:'Two dragons conflict. Clear the incorrect dragon at '+spot(wrong,n)+' and check the highlighted row, column, territory or touching cells.'};
 }
 if(!solve(n,regions,{limit:1,must,excluded}).length){
  const solution=solve(n,regions,{limit:1})[0];
  if(!solution)return null;
  const wrong=must.find(i=>!solution.includes(i))??excluded.find(i=>solution.includes(i));
  if(wrong===undefined)return null;
  return {kind:'mistake',comment:voice.mistake,focus:[wrong],clear:[wrong],place:[],remove:[],text:'Something is wrong in the '+label(regions[wrong])+' territory. The mark at '+spot(wrong,n)+' cannot be part of a valid solution. Clear it and reconsider.'};
 }
 if(isSolved(n,regions,must))return null;
 const basic=logicalStep(g,marks,2);
 // A common-cell exclusion is exactly a direct contradiction: give the
 // learner one concrete hypothetical and its exhausted group, rather than
 // an opaque list of Xs. Prefer the simpler ordinary and Hall explanations.
 const step=basic?.proof?.kind==='common'?(directContradiction(g,marks)??basic):(basic??directContradiction(g,marks)??deepStep(g,marks));
 if(!step||step.contradiction)return null;
 let proof=step.proof??{};const kind=proof.kind??'deep';
 let explanation=step.layers.join(' '),traceSteps=[];
 if(kind==='deep'&&Number.isInteger(proof.assume)){
  const copy=marks.slice(),trace={steps:[],failure:null};copy[proof.assume]=2;
  if(propagate(g,copy,trace)&&trace.failure){
   const f=trace.failure;traceSteps=trace.steps.map(s=>s.text);
   if(f.kind==='empty'){
    const gone=f.cells.filter(i=>marks[i]===0);
    proof={...proof,focus:[proof.assume,...f.cells],consequences:gone};
    explanation='Assume a dragon at '+spot(proof.assume,n)+'. After its forced exclusions and '+trace.steps.length+' logical steps, '+f.group+' has no remaining candidate. Therefore exclude the assumed cell.';
   }else if(f.kind==='conflict'){
    proof={...proof,focus:[proof.assume,...f.cells]};
    explanation='Assume a dragon at '+spot(proof.assume,n)+'. Following '+trace.steps.length+' forced deductions creates conflicting dragons. Therefore exclude the assumed cell.';
   }
  }
 }
 const focus=proof.focus??step.remove;
 return {kind,comment:voice[kind]??voice.deep,focus:[...new Set([...focus,...step.remove,...step.place])],
    assume:proof.assume,consequences:proof.consequences??[],clear:[],place:step.place,remove:step.remove,
    text:explanation,layers:step.layers,traceSteps};
}
export function applyTeachingHint(marks,hint){
 const next=marks.slice();
 for(const i of hint.clear??[])next[i]=0;
 for(const i of hint.remove??[])next[i]=1;
 for(const i of hint.place??[])next[i]=2;
 return next;
}
export function hintFor(n,regions,marks){
 const hint=teachingHint(n,regions,marks);
 if(!hint)return ['All dragons settled or no deduction available.'];
 return hint.layers??[hint.text];
}

export const rewardCoins=tier=>tier==='fiendish'?5:tier==='hard'?2:0;
// Draw uniformly from the unseen cards in the size-specific deck. Balanced
// bank composition supplies the 40/35/20/5 mix over a complete cycle.
export function choosePuzzle(grades,seen,random=Math.random){
 const all=grades.map((_,i)=>i),known=new Set(seen);
 const unseen=all.filter(i=>!known.has(i));
 const reset=!unseen.length;
 const recent=seen.at(-1);
 const candidates=reset?(all.length>1?all.filter(i=>i!==recent):all):unseen;
 const tiers=['easy','medium','hard','fiendish'];
 // Tier order makes the cumulative probabilities easy to audit; each card
 // still has equal probability, and exhausted tiers never repeat early.
 const ordered=tiers.flatMap(t=>candidates.filter(i=>grades[i]===t));
 const index=ordered[Math.min(ordered.length-1,Math.floor(random()*ordered.length))];
 return {index,reset,tier:grades[index]};
}
