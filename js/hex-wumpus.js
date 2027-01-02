// Original deterministic hex cave hunt. Axial cells have six actual neighbors.
// Balancing knobs: one place for size, hazard ranges and rare encounter odds.
export const HUNT_TUNING=Object.freeze({radius:7,pits:[8,24],bats:[3,10],minnieChance:.45,ropeChance:.20,minnieStay:[6,14],minnieWander:[2,5],landmarks:[9,15]});
export const LANDMARKS=Object.freeze([
 {icon:'⛲',text:'An ancient fountain bubbles softly. Its stone basin is carved with tiny bees.'},
 {icon:'⛺',text:'An abandoned campsite. Someone forgot their tea kettle.'},
 {icon:'🪨',text:'Loose scree crunches underfoot, like very small bones. Probably just stone.'},
 {icon:'🌿',text:'Velvety moss coats the cavern wall; a little patch glows in the candlelight.'},
 {icon:'💎',text:'A seam of crystals catches the light. Beautiful, but firmly attached.'},
 {icon:'🌀',text:'A mysterious spiral has been scratched into the rock.'},
 {icon:'🍄',text:'A cluster of pale mushrooms thrives in the damp.'},
 {icon:'🪶',text:'A solitary black feather lies on the ground. Kae declines to comment.'},
 {icon:'🏺',text:'A cracked urn sits in a niche. It contains absolutely nothing of consequence.'}
]);
const between=(r,[a,b])=>a+Math.floor(r()*(b-a+1));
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
 const radius=mode==='relaxing'?3:HUNT_TUNING.radius,all=caveCells(radius),random=rng(seed),start='0,0';
 if(mode!=='relaxing'){
  const p=between(random,HUNT_TUNING.pits),b=between(random,HUNT_TUNING.bats),spots=shuffled(all.filter(k=>k!==start),random);
  // No retries based on difficulty or reachability. Draw exactly one cave.
  const cave={radius,pits:spots.slice(0,p),bats:spots.slice(p,p+b),wumpus:spots[p+b],version:2};
  const free=shuffled(spots.slice(p+b+1),random);
  const minnie=random()<HUNT_TUNING.minnieChance?{at:free.pop(),until:null,next:null}:null;
  const ropeAt=random()<HUNT_TUNING.ropeChance?free.pop():null;
  const landmarks=Object.fromEntries(free.slice(0,between(random,HUNT_TUNING.landmarks)).map(k=>[k,Math.floor(random()*LANDMARKS.length)]));
  return {...cave,minnie,ropeAt,rope:false,landmarks,events:[]};
 }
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
function encounters(s,{discover=true}={}){
 if(s.version!==2)return s;
 const random=rng(s.seed^Math.imul(s.turn+1,0x847ac21b)^Math.imul(s.losses+1,0xc2b2ae35));
 let n={...s,events:[]},m=s.minnie?{...s.minnie}:null;
 if(m?.until!==null&&m?.until!==undefined&&n.turn>=m.until){
  const local=neighbors(n.at,n.radius).filter(k=>safe(n,k)),any=caveCells(n.radius).filter(k=>safe(n,k)&&k!==n.at);
  m={at:shuffled(local.length?local:any,random)[0],until:null,next:n.turn+between(random,HUNT_TUNING.minnieWander)};
  n.events.push('minnie-leaves');
 }else if(m?.at&&m.next!==null&&n.turn>=m.next&&m.at!==n.at){
  const nearby=neighbors(m.at,n.radius).filter(k=>safe(n,k)&&k!==n.at);
  if(nearby.length)m.at=shuffled(nearby,random)[0];
  m.next=n.turn+between(random,HUNT_TUNING.minnieWander);
 }
 if(discover&&m?.at===n.at){
  m={at:null,until:n.turn+between(random,HUNT_TUNING.minnieStay),next:null};n.events.push('minnie-found');
 }
 if(discover&&n.ropeAt===n.at){n.rope=true;n.ropeAt=null;n.events.push('rope-found');}
 return {...n,minnie:m};
}
export const hasMinnie=s=>s?.minnie?.until!=null&&s.turn<s.minnie.until;
function lose(s,cause,k){
 return {...s,status:'lost',last:cause,lossAt:k,losses:s.losses+1,revealed:{...s.revealed,...(cause==='pit'||cause==='wumpus'?{[k]:cause}:{})}};
}
export function move(s,to){
 if(s.status!=='playing'||!neighbors(s.at,s.radius).includes(to))return s;
 const n={...s,turn:s.turn+1,last:'move',...(s.version===2?{events:[]}: {})};
 if(s.pits.includes(to)){
  if(!s.rope)return lose(n,'pit',to);
  return encounters({...n,rope:false,last:'rope-save',revealed:{...s.revealed,[to]:'pit'}},{discover:false});
 }
 if(s.wumpus===to)return lose(n,'wumpus',to);
 if(s.bats.includes(to)){
  if(hasMinnie(s))return encounters(visit({...n,last:'minnie-bats',revealed:{...s.revealed,[to]:'bat'}},to));
  const candidates=caveCells(s.radius).filter(k=>safe(s,k)&&k!==s.at);
  const dest=shuffled(candidates,rng(s.seed^Math.imul(n.turn,0xabcddcba)))[0];
  return encounters(visit({...n,last:'bats',revealed:{...s.revealed,[to]:'bat'},batFrom:to},dest));
 }
 return encounters(visit(n,to));
}
export function shoot(s,to){
 if(s.status!=='playing'||s.arrows<1||!neighbors(s.at,s.radius).includes(to))return s;
 const n={...s,turn:s.turn+1,arrows:s.arrows-1,last:'miss',shot:to,...(s.version===2?{events:[]}: {})};
 if(to===s.wumpus)return {...n,status:'won',last:'win',revealed:{...s.revealed,[to]:'wumpus'}};
 return n.arrows?encounters(n,{discover:false}):lose(n,'arrows',s.at);
}
export const rescueInstance=s=>'rescue:'+s.id+':'+s.losses;
// A receipt is checked by the UI first. Keep geography and bat locations,
// discard all historical scent observations; move the beast and player.
export function rescue(s){
 if(s.status!=='lost')return s;
 const all=caveCells(s.radius),random=rng(s.seed^Math.imul(s.losses,0x87562139)^s.turn);
 const places=shuffled(all.filter(k=>!s.pits.includes(k)&&!s.bats.includes(k)&&k!==s.wumpus&&k!==s.lossAt&&k!==s.at),random);
 let chosen;
 if(s.version===2&&places.length>=2)chosen={at:places[0],wumpus:places.slice(1).find(k=>k!==s.ropeAt&&k!==s.minnie?.at)??places[1]};
 else for(const at of places){
  for(const wumpus of shuffled(places.filter(k=>k!==at&&!neighbors(at,s.radius).includes(k)),random)){
   const cave={...s,wumpus};
   if(deduction(cave,at).solvable){chosen={at,wumpus};break;}
  }
  if(chosen)break;
 }
 if(!chosen)throw Error('Kae could not find a safe cavern. The rescue receipt remains available.');
 const visited=Object.fromEntries(Object.entries(s.visited).map(([k,v])=>[k,{...v,smell:null}]));
 const revealed=Object.fromEntries(Object.entries(s.revealed).filter(([,v])=>v!=='wumpus'));
 // Minnie does not get eaten or trapped when Wumpy relocates.
 let renewed={...s,...chosen,visited,revealed,status:'playing',last:'rescue',arrows:s.mode==='relaxing'?4:3,turn:s.turn+1,lossAt:null,shot:null,wounds:s.wounds+1};
 if(s.version===2&&s.minnie?.at===chosen.wumpus)renewed.minnie={...s.minnie,at:shuffled(all.filter(k=>safe(renewed,k)&&k!==chosen.at),random)[0]};
 return encounters(visit(renewed,chosen.at));
}
export function mark(s,k){
 if(s.status!=='playing'||!caveCells(s.radius).includes(k)||s.visited[k]||s.revealed[k])return s;
 const notes={...s.notes};if(notes[k])delete notes[k];else notes[k]=true;return {...s,notes};
}
export function validHunt(s){
 if(!s||!['normal','relaxing'].includes(s.mode)||(s.mode==='relaxing'?s.radius!==3:!(s.radius===4&&s.version!==2||s.radius===HUNT_TUNING.radius&&s.version===2))||!['playing','lost','won'].includes(s.status)||typeof s.id!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(s.id))return false;
 const cells=new Set(caveCells(s.radius)),ints=['seed','turn','losses','arrows','wounds'];
 if(ints.some(k=>!Number.isInteger(s[k])||s[k]<0)||s.arrows>4||!Array.isArray(s.pits)||!Array.isArray(s.bats)||!cells.has(s.at)||!cells.has(s.wumpus))return false;
 const hazards=[...s.pits,...s.bats,s.wumpus];
 return hazards.every(k=>cells.has(k))&&new Set(hazards).size===hazards.length&&!s.pits.includes(s.at)&&s.at!==s.wumpus&&(s.version===2||!s.bats.includes(s.at))&&s.visited&&typeof s.visited==='object'&&Object.entries(s.visited).every(([k,v])=>cells.has(k)&&v&&typeof v.pit==='boolean'&&typeof v.bat==='boolean'&&(v.smell===null||typeof v.smell==='boolean'))&&s.visited[s.at]&&s.notes&&s.revealed&&(s.version!==2||typeof s.rope==='boolean'&&(s.ropeAt===null||cells.has(s.ropeAt))&&s.landmarks&&Object.entries(s.landmarks).every(([k,v])=>cells.has(k)&&Number.isInteger(v)&&v>=0&&v<LANDMARKS.length)&&Array.isArray(s.events)&&(s.minnie===null||s.minnie&&((s.minnie.at===null&&Number.isInteger(s.minnie.until))||(cells.has(s.minnie.at)&&s.minnie.until===null))));
}
