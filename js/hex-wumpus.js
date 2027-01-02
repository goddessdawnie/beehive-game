// Original deterministic hex cave hunt. Axial cells have six actual neighbors.
export const DIRECTIONS=Object.freeze([[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]]);
export const cellKey=(q,r)=>q+','+r;
export const coords=k=>k.split(',').map(Number);
export function caveCells(radius){
 const out=[];for(let r=-radius;r<=radius;r++)for(let q=-radius;q<=radius;q++)if(Math.abs(q+r)<=radius)out.push(cellKey(q,r));return out;
}
export function neighbors(k,radius){
 const [q,r]=coords(k);return DIRECTIONS.map(([a,b])=>[q+a,r+b]).filter(([a,b])=>Math.max(Math.abs(a),Math.abs(b),Math.abs(a+b))<=radius).map(([a,b])=>cellKey(a,b));
}
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)|0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
function shuffled(list,random){const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function clue(cave,at){
 const near=neighbors(at,cave.radius);
 return {pit:near.some(k=>cave.pits.includes(k)),bat:near.some(k=>cave.bats.includes(k)),smell:near.includes(cave.wumpus)};
}
function safe(cave,k){return !cave.pits.includes(k)&&!cave.bats.includes(k)&&k!==cave.wumpus;}
function visit(state,k){
 return {...state,at:k,visited:{...state.visited,[k]:clue(state,k)}};
}
// The generation check uses only the observable information: a negative
// clue rules out that hazard in all adjacent chambers, and positive smells
// intersect to narrow the single Wumpus. Never consult hidden occupants when
// choosing a move. Exploring every reachable certified safe cell is enough.
export function deduction(cave,start){
 let seen={[start]:clue(cave,start)},safeCells=new Set([start]);
 const all=caveCells(cave.radius);
 for(let i=0;i<all.length;i++){
  const entries=Object.entries(seen);
  const negative=kind=>new Set(entries.filter(([,v])=>v[kind]===false).flatMap(([k])=>neighbors(k,cave.radius)));
  const noPit=negative('pit'),noBat=negative('bat'),noWumpus=negative('smell');
  const yes=entries.filter(([,v])=>v.smell);
  const possible=all.filter(k=>!seen[k]&&!noWumpus.has(k)&&yes.every(([from])=>neighbors(from,cave.radius).includes(k)));
  if(possible.length===1&&entries.some(([k])=>neighbors(k,cave.radius).includes(possible[0])))return {solvable:true,explored:entries.length};
  const frontier=new Set(entries.flatMap(([k])=>neighbors(k,cave.radius)).filter(k=>!seen[k]));
  for(const k of frontier)if(noPit.has(k)&&noBat.has(k)&&(noWumpus.has(k)||!possible.includes(k)))safeCells.add(k);
  const next=[...safeCells].filter(k=>!seen[k]);if(!next.length)break;
  for(const k of next){if(!safe(cave,k))throw Error('Invalid deduction');seen[k]=clue(cave,k);}
 }
 return {solvable:false,explored:Object.keys(seen).length};
}
export function makeCave(seed,mode='normal'){
 const radius=mode==='relaxing'?3:4,all=caveCells(radius),random=rng(seed),start='0,0';
 for(let attempt=0;attempt<900;attempt++){
  const spots=shuffled(all.filter(k=>k!==start),random);
  const pitCount=mode==='relaxing'?4:9,batCount=mode==='relaxing'?2:4;
  const cave={radius,pits:spots.slice(0,pitCount),bats:spots.slice(pitCount,pitCount+batCount),wumpus:spots[pitCount+batCount]};
  if(neighbors(start,radius).includes(cave.wumpus))continue;
  const p=deduction(cave,start);
  if(p.solvable&&p.explored>=(mode==='relaxing'?3:7))return cave;
 }
 throw Error('The cave is still settling. Try another seed.');
}
export function newHunt(seed,mode='normal',id='local'){
 const cave=makeCave(seed,mode);
 return visit({...cave,seed:seed>>>0,mode,id,at:'0,0',visited:{},notes:{},revealed:{},arrows:mode==='relaxing'?4:3,turn:0,losses:0,status:'playing',last:'enter',wounds:0},'0,0');
}
function lose(s,cause,k){
 return {...s,status:'lost',last:cause,lossAt:k,losses:s.losses+1,revealed:{...s.revealed,...(cause==='pit'||cause==='wumpus'?{[k]:cause}:{})}};
}
export function move(s,to){
 if(s.status!=='playing'||!neighbors(s.at,s.radius).includes(to))return s;
 const n={...s,turn:s.turn+1,last:'move'};
 if(s.pits.includes(to))return lose(n,'pit',to);
 if(s.wumpus===to)return lose(n,'wumpus',to);
 if(s.bats.includes(to)){
  const candidates=caveCells(s.radius).filter(k=>safe(s,k)&&k!==s.at);
  const dest=shuffled(candidates,rng(s.seed^Math.imul(n.turn,0xabcddcba)))[0];
  return visit({...n,last:'bats',revealed:{...s.revealed,[to]:'bat'},batFrom:to},dest);
 }
 return visit(n,to);
}
export function shoot(s,to){
 if(s.status!=='playing'||s.arrows<1||!neighbors(s.at,s.radius).includes(to))return s;
 const n={...s,turn:s.turn+1,arrows:s.arrows-1,last:'miss',shot:to};
 if(to===s.wumpus)return {...n,status:'won',last:'win',revealed:{...s.revealed,[to]:'wumpus'}};
 return n.arrows? n:lose(n,'arrows',s.at);
}
export const rescueInstance=s=>'rescue:'+s.id+':'+s.losses;
// A receipt is checked by the UI first. Keep geography and bat locations,
// discard all historical scent observations; move the beast and player.
export function rescue(s){
 if(s.status!=='lost')return s;
 const all=caveCells(s.radius),random=rng(s.seed^Math.imul(s.losses,0x87562139)^s.turn);
 const places=shuffled(all.filter(k=>!s.pits.includes(k)&&!s.bats.includes(k)&&k!==s.wumpus&&k!==s.lossAt&&k!==s.at),random);
 let chosen;
 for(const at of places){
  for(const wumpus of shuffled(places.filter(k=>k!==at&&!neighbors(at,s.radius).includes(k)),random)){
   const cave={...s,wumpus};
   if(deduction(cave,at).solvable){chosen={at,wumpus};break;}
  }
  if(chosen)break;
 }
 if(!chosen)throw Error('Kae could not find a safe cavern. The rescue receipt remains available.');
 const visited=Object.fromEntries(Object.entries(s.visited).map(([k,v])=>[k,{...v,smell:null}]));
 const revealed=Object.fromEntries(Object.entries(s.revealed).filter(([,v])=>v!=='wumpus'));
 return visit({...s,...chosen,visited,revealed,status:'playing',last:'rescue',arrows:s.mode==='relaxing'?4:3,turn:s.turn+1,lossAt:null,shot:null,wounds:s.wounds+1},chosen.at);
}
export function mark(s,k){
 if(s.status!=='playing'||!caveCells(s.radius).includes(k)||s.visited[k]||s.revealed[k])return s;
 const notes={...s.notes};if(notes[k])delete notes[k];else notes[k]=true;return {...s,notes};
}
export function validHunt(s){
 if(!s||!['normal','relaxing'].includes(s.mode)||s.radius!==(s.mode==='relaxing'?3:4)||!['playing','lost','won'].includes(s.status)||typeof s.id!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(s.id))return false;
 const cells=new Set(caveCells(s.radius)),ints=['seed','turn','losses','arrows','wounds'];
 if(ints.some(k=>!Number.isInteger(s[k])||s[k]<0)||s.arrows>4||!Array.isArray(s.pits)||!Array.isArray(s.bats)||!cells.has(s.at)||!cells.has(s.wumpus))return false;
 const hazards=[...s.pits,...s.bats,s.wumpus];
 return hazards.every(k=>cells.has(k))&&new Set(hazards).size===hazards.length&&safe(s,s.at)&&s.visited&&typeof s.visited==='object'&&Object.entries(s.visited).every(([k,v])=>cells.has(k)&&v&&typeof v.pit==='boolean'&&typeof v.bat==='boolean'&&(v.smell===null||typeof v.smell==='boolean'))&&s.visited[s.at]&&s.notes&&s.revealed;
}
