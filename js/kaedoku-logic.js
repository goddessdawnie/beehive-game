// Logical deduction engine shared by hints and offline difficulty grading.
import {solve,conflicts,isSolved} from './kaedoku.js';
export const territoryNames=['Pink','Gold','Green','Blue','Lavender','Rose','Teal','Tan','Olive'];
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
const outcome=(level,place,remove,layers)=>({level,place,remove,layers});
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
  ]);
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
  ]);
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
    ]);
   }
   return outcome(1,[],remove,[
    'Look at the possible dragon positions in '+groupName(group)+' and the cells around them.',
    'A cell that would conflict with every candidate in this group cannot contain a dragon.',
    'Exclude '+remove.map(i=>spot(i,n)).join('; ')+'. Each is blocked no matter which candidate is chosen.'
   ]);
  }
 }
 if(limit<2)return null;
 // Hall sets: k distinct groups restricted to k groups of another kind reserve those groups.
 for(let a=0;a<3;a++)for(let b=0;b<3;b++){
  if(a===b)continue;
  const src=groups[a].filter(x=>options.has(x)), dest=groups[b];
  const masks=src.map(x=>options.get(x).reduce((m,i)=>m|(1<<ids[b][i]),0));
  for(let k=2;k<=Math.min(src.length-1,n-1);k++){
   for(let mask=1;mask<(1<<src.length);mask++){
    let count=0,union=0;const selected=[];
    for(let j=0;j<src.length;j++)if(mask&(1<<j)){count++;union|=masks[j];selected.push(src[j]);}
    if(count!==k)continue;
    let countDest=0;for(let j=0;j<n;j++)if(union&(1<<j))countDest++;
    if(countDest<k)return {contradiction:true};
    if(countDest!==k)continue;
    const from=new Set(selected.map(x=>x.id));
    const remove=cells.filter(i=>open(i)&&(union&(1<<ids[b][i]))&&!from.has(ids[a][i]));
    if(!remove.length)continue;
    const to=dest.filter(x=>union&(1<<x.id));
    return outcome(2,[],remove,[
     'Compare '+names(selected)+' with '+names(to)+'.',
     'These '+k+' '+typeName(a)+' can only use the same '+k+' '+typeName(b)+'. They must reserve all of them.',
     'In '+names(to)+', exclude every candidate outside '+names(selected)+'.'
    ]);
   }
  }
 }
 return null;
}
function apply(marks,s){
 for(const i of s.remove)marks[i]=1;
 for(const i of s.place)marks[i]=2;
}
function propagate(g,marks){
 for(let k=0;k<g.cells.length*2;k++){
  if(conflicts(g.n,g.ids[2],g.cells.filter(i=>marks[i]===2)).size)return true;
  const s=logicalStep(g,marks,2);
  if(!s)return false;
  if(s.contradiction)return true;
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
   ]);
  }
 }
 // A complete feasibility proof is a last-resort conditional hint, not an automatic answer.
 const must=g.cells.filter(i=>marks[i]===2),excluded=g.cells.filter(i=>marks[i]===1);
 for(const i of candidates)if(!solve(g.n,g.ids[2],{limit:1,must:[...must,i],excluded}).length){
  return outcome(3,[],[i],[
   'Try conditional reasoning in '+groupName(g.groups[2][g.ids[2][i]])+'.',
   'Assume a dragon at '+spot(i,g.n)+'. Try to complete the remaining groups without breaking any rule.',
   'No valid completion exists under that assumption, so '+spot(i,g.n)+' must be excluded.'
  ]);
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
export function hintFor(n,regions,marks){
 const g=geometry(n,regions),must=g.cells.filter(i=>marks[i]===2),excluded=g.cells.filter(i=>marks[i]===1);
 if(conflicts(n,regions,must).size){
  const a=[...conflicts(n,regions,must)][0];
  return ['Recheck '+groupName(g.groups[2][regions[a]])+'. Two dragons conflict.',
   'Look at the dragon in '+spot(a,n)+'. Remember the row, column, territory and no-touch rules.'];
 }
 if(!solve(n,regions,{limit:1,must,excluded}).length){
  // Identify an actual inconsistent mark against the unique solution; do not reveal it at first.
  const solution=solve(n,regions,{limit:1})[0];
  if(!solution)return ['This board has no valid solution.'];
  const wrong=must.find(i=>!solution.includes(i))??excluded.find(i=>solution.includes(i));
  return wrong===undefined?['Reconsider your existing marks. They cannot all be correct.']:[
   'Something is wrong in the '+label(regions[wrong])+' territory. Reconsider your marks there.',
   'Check '+spot(wrong,n)+'. Its current mark cannot be part of a valid solution.'
  ];
 }
 if(isSolved(n,regions,must))return ['All dragons settled.'];
 return (logicalStep(g,marks,2)??deepStep(g,marks))?.layers??['Review the one-dragon-per-row, column and territory rule.'];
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
