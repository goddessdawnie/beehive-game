import {caveCells,coords,neighbors,clue,newHunt,move,shoot,mark,rescue,rescueInstance,validHunt} from './hex-wumpus.js?v=20270102-hexhunt';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20270102-hexhunt';
import {readPlayMode,writePlayMode} from './play-preferences.js?v=20270102-hexhunt';

const messages={
 enter:'The entrance seals behind you. Kae advises against screaming.',
 move:'Your footsteps echo into the dark.', bats:'Bats! They carry you away and drop you, quite indignantly, in another chamber.',
 pit:'The ground vanishes beneath your boots. Oh dear.', wumpus:'You walk straight into Wumpy. Wumpy is delighted.',
 arrows:'Your last arrow clatters harmlessly against stone. The hunt is over.', miss:'The arrow strikes stone. Wumpy remains somewhere in the cave.',
 win:'Wumpy is vanquished! Kae insists he was supervising the entire time.',
 rescue:'A rush of wings! Kae deposits you safely, looking deeply inconvenienced. Wumpy has moved; pits and bats have not.'
};
export const huntHaptics={bats:[22,45,32],lost:[65,50,95],won:[30,40,30,45,80],rescue:[30,40,60]};
export function createHexWumpusUI({el,request,taskLocation=()=> 'Florence',storage=localStorage,seed=()=>crypto.getRandomValues(new Uint32Array(1))[0],id=()=>crypto.randomUUID()}){
 const board=el('hex-hunt-board'),doc=board.ownerDocument,root=el('play-hex-wumpus');
 let owner=null,epoch=0,state=null,mode='move',aim=null,gate=null,confirmation=null,slot=null,busy=false,error='',warning='',nodes=new Map(),size=0,timer=null;
 const key=()=> 'beehive.hex-wumpus.v1.'+owner;
 const pulse=pattern=>{try{globalThis.navigator?.vibrate?.(pattern);}catch{}};
 const save=()=>{if(!owner||!state)return;try{storage.setItem(key(),JSON.stringify({state,gate:gate?{location:gate.location,instance:gate.instance}:null}));warning='';}catch{warning='The cave could not be saved on this device.';}};
 const exchange=createPlayTaskExchangeUI({root:el('hex-hunt-exchange'),prefix:'hex-hunt',onTask:s=>{slot=s;confirmation='task';paint();},onCancel:()=>{slot=null;confirmation=null;paint();},onReroll:()=>{confirmation='reroll';paint();},onConfirm:()=>void confirmGate()});
 function position(k){
  const [q,r]=coords(k),rad=state.radius,columns=2*rad+1,rows=1.5*rad+1;
  return {left:50+(q+r/2)*100/columns,top:50+(r*.75)*100/rows,width:100/columns,height:100/rows};
 }
 function draw(){
  board.replaceChildren();nodes.clear();size=state?.radius??0;if(!size)return;
  board.style.aspectRatio=(Math.sqrt(3)*(2*size+1))+'/'+(2*(1.5*size+1));
  for(const k of caveCells(size)){
   const b=doc.createElement('button'),p=position(k);b.type='button';b.className='hex-hunt-cell';b.dataset.cell=k;
   for(const prop of ['left','top','width','height'])b.style[prop]=p[prop]+'%';
   b.onclick=()=>choose(k);board.append(b);nodes.set(k,b);
  }
  const fx=doc.createElement('div');fx.className='hex-hunt-fx';fx.setAttribute('aria-hidden','true');board.append(fx);
 }
 const clueIcons=c=>c?(c.pit?'↯':'')+(c.bat?'🦇':'')+(c.smell===true?'☠':c.smell===null?'?':'')||'·':'';
 const desc=c=>c?[c.pit?'draft':null,c.bat?'bats':null,c.smell===true?'Wumpus scent':c.smell===null?'old scent, recheck':null].filter(Boolean).join(', ')||'quiet':'unexplored';
 function paint(){
  if(!state){el('hex-hunt-area').hidden=true;el('hex-hunt-mode').disabled=!owner||busy;el('hex-hunt-mode').value=owner?readPlayMode(storage,owner):'normal';el('hex-hunt-new').textContent='Enter the cave · free';el('hex-hunt-new').disabled=!owner||busy;el('hex-hunt-message').textContent=error||'Follow the clues, hunt Wumpy, and avoid pits and bats. Enter a fresh cave to begin.';return;}
  el('hex-hunt-area').hidden=false;if(size!==state.radius)draw();
  const c=state.visited[state.at],adj=new Set(neighbors(state.at,state.radius)),ended=state.status!=='playing';
  root.dataset.scent=String(!ended&&c?.smell===true);board.dataset.state=state.status;
  el('hex-hunt-arrows').textContent='➶ '+state.arrows+' arrows · '+Object.keys(state.visited).length+' chambers';
  el('hex-hunt-message').textContent=error||messages[state.last]||messages.move;
  el('hex-hunt-save').textContent=warning;
  el('hex-hunt-clues').textContent=ended?(state.status==='won'?'The cave is yours.':'Kae is accepting rescue petitions.'):c?.pit||c?.bat||c?.smell?[c.pit?'↯ Cold draft (pit nearby)':null,c.bat?'🦇 Fluttering wings (bats nearby)':null,c.smell?'☠ Foul scent (Wumpus nearby)':null].filter(Boolean).join(' · '):'✦ All six neighboring directions are quiet (where chambers exist).';
  el('hex-hunt-new').textContent=ended?'New cave · free':'Abandon cave · free';el('hex-hunt-new').disabled=!owner||busy||!!gate;
  el('hex-hunt-mode').disabled=busy||!!gate;el('hex-hunt-mode').value=owner?readPlayMode(storage,owner):'normal';
  el('hex-hunt-move').disabled=ended||busy;el('hex-hunt-aim').disabled=ended||busy||!state.arrows;el('hex-hunt-mark').disabled=ended||busy;
  for(const m of ['move','aim','mark'])el('hex-hunt-'+m).setAttribute('aria-pressed',String(mode===m));
  el('hex-hunt-fire').hidden=mode!=='aim'||ended;el('hex-hunt-fire').disabled=!aim||!adj.has(aim)||busy||ended;
  el('hex-hunt-fire').textContent=aim?'Fire arrow at selected chamber':'Select an adjacent target';
  for(const [k,b] of nodes){
   const mine=k===state.at,known=state.visited[k],hazard=state.revealed[k];
   b.dataset.visited=String(!!known);b.dataset.adjacent=String(adj.has(k));b.dataset.current=String(mine);b.dataset.target=String(aim===k);
   b.dataset.hazard=hazard??'';b.dataset.note=String(!!state.notes[k]);b.dataset.scent=String(known?.smell===true);
   b.textContent=mine?'🕯':hazard==='pit'?'◉':hazard==='bat'?'🦇':hazard==='wumpus'?'🐾':known?clueIcons(known):state.notes[k]?'⚑':'';
   b.disabled=ended||busy||(mode==='mark'?!!known||!!hazard:!adj.has(k));
   b.setAttribute('aria-label',k+(mine?' current chamber':hazard?' known '+hazard:known?' explored '+desc(known):state.notes[k]?' flagged':' unexplored')+(adj.has(k)?', adjacent':''));
  }
  el('hex-hunt-rescue').hidden=state.status!=='lost'||!!gate;el('hex-hunt-rescue').disabled=busy;
  el('hex-hunt-menu').hidden=!gate;el('hex-hunt-close').disabled=busy||!!gate?.uncertain;el('hex-hunt-retry').hidden=!gate?.error||busy;
  const d=gate?.data;
  el('hex-hunt-buy').hidden=!d;el('hex-hunt-buy').disabled=busy||!!confirmation||!d||d.balance<d.coin_cost||!!gate?.uncertain;
  el('hex-hunt-buy').textContent='Rescue · '+(d?.coin_cost??'—')+' 🪙';
  if(gate)exchange.paint({offers:playTaskOffers(d?.task_offers),captionText:'Appease His Lordship',selectedSlot:slot,canUnlock:!!d,confirmation,disabled:busy||!!gate.uncertain,pending:busy,
   coinCost:d?.coin_cost,coinAffordable:!!d&&d.balance>=d.coin_cost,coinBenefit:'Kae’s rescue',taskBenefit:'Kae’s rescue',afterUnlock:'Pits and bats remain. Wumpy moves; old scent clues are invalid.',
   canReroll:!!d,rerollCost:d?.reroll_cost,rerollAffordable:!!d&&d.balance>=d.reroll_cost});
  else exchange.clear();
 }
 function effect(kind,from,to){
  const fx=board.querySelector('.hex-hunt-fx');if(!fx)return;
  if(timer)clearTimeout(timer);fx.replaceChildren();
  const e=doc.createElement('span');e.className='hex-hunt-effect '+kind;
  e.textContent={arrow:'➶',bats:'🦇',pit:'⋰ ⋮ ⋱',win:'✦ ✧ ✦',rescue:'🐉',eyes:'👀'}[kind]??'';
  if(from&&to){const a=position(from),b=position(to);e.style.left=a.left+'%';e.style.top=a.top+'%';e.style.setProperty('--fly-x',(b.left-a.left)+'cqw');e.style.setProperty('--fly-y',(b.top-a.top)+'cqh');e.style.setProperty('--heading',Math.atan2((b.top-a.top)*board.clientHeight,(b.left-a.left)*board.clientWidth)+'rad');}
  fx.append(e);timer=setTimeout(()=>e.remove(),1100);
 }
 function transition(next,from=null,to=null){
  if(next===state)return;state=next;mode='move';aim=null;error='';save();paint();
  if(from&&to)effect('arrow',from,to);
  else if(state.last==='bats'){effect('bats');pulse(huntHaptics.bats);}
  else if(state.last==='pit')effect('pit');
  else if(state.last==='rescue'){effect('rescue');pulse(huntHaptics.rescue);}
  else if(state.status==='playing'&&state.turn%17===9&&!state.visited[state.at].bat)effect('eyes');
  if(state.status==='lost')pulse(huntHaptics.lost);
  else if(state.status==='won'){pulse(huntHaptics.won);setTimeout(()=>{if(state?.status==='won')effect('win');},450);}
  else if(state.last!=='bats'&&state.visited[state.at]?.bat)pulse(huntHaptics.bats);
 }
 function choose(k){
  if(!state||busy||state.status!=='playing')return;
  if(mode==='mark'){state=mark(state,k);save();paint();return;}
  if(!neighbors(state.at,state.radius).includes(k))return;
  if(mode==='aim'){aim=k;paint();return;}
  transition(move(state,k));
 }
 function fresh(){
  if(!owner||busy||gate)return;
  if(state?.status==='playing'&&state.turn>0&&!globalThis.confirm('Abandon this cave and start another?'))return;
  try{state=newHunt(seed(),readPlayMode(storage,owner),id());error='';mode='move';aim=null;gate=null;size=0;save();paint();}
  catch(e){error=e.message;paint();}
 }
 function setOwner(who){
  if(who===owner)return;if(timer)clearTimeout(timer);owner=who;epoch++;state=null;gate=null;size=0;busy=false;confirmation=null;slot=null;mode='move';aim=null;error='';warning='';board.replaceChildren();
  if(who){try{const saved=JSON.parse(storage.getItem(key()));if(validHunt(saved?.state)){state=saved.state;if(state.status==='lost'&&saved.gate?.instance===rescueInstance(state))gate={...saved.gate,uncertain:true,error:true};}}catch{warning='Could not read your saved cave.';}}
  exchange.clear();paint();
 }
 function open(){paint();if(gate&&!busy&&gate.uncertain)void call('prepare');}
 async function call(action,extra={}){
  if(!owner||!gate||busy||state?.status!=='lost')return;
  const run=epoch,instance=gate.instance,who=owner;busy=true;error='';gate.error=false;paint();
  try{
   const d=await request({owner:who,action,instance,location:gate.location,...extra});
   if(run!==epoch||who!==owner||gate?.instance!==instance)return;
   if(d?.instance!==instance||typeof d.granted!=='boolean')throw Error('Rescue receipt unavailable');
   gate.uncertain=false;
   if(d.granted){const next=rescue(state);gate=null;confirmation=null;slot=null;transition(next);return;}
   gate.data=d;confirmation=null;slot=null;save();
  }catch(e){if(run===epoch&&who===owner&&gate?.instance===instance){gate.error=true;gate.uncertain=true;confirmation=null;slot=null;error='Could not confirm the rescue. Retry to check your receipt; you will not pay twice.';save();}}
  finally{if(run===epoch&&who===owner){busy=false;paint();}}
 }
 async function confirmGate(){
  if(!gate?.data||busy||gate.uncertain)return;const d=gate.data,choice=confirmation;
  gate.uncertain=true;save();
  if(choice==='reroll')await call('reroll',{cost:d.reroll_cost,menuVersion:d.menu_version,rerollId:id()});
  else if(choice==='task'||choice==='coins')await call(choice==='task'?'task':'buy',{slot,cost:choice==='coins'?d.coin_cost:null,menuVersion:d.menu_version});
 }
 el('hex-hunt-new').onclick=fresh;
 el('hex-hunt-mode').onchange=e=>{if(owner){writePlayMode(storage,owner,e.target.value);error='Difficulty applies to the next cave.';paint();}};
 for(const m of ['move','aim','mark'])el('hex-hunt-'+m).onclick=()=>{if(state?.status==='playing'&&!busy){mode=m;aim=null;paint();}};
 el('hex-hunt-fire').onclick=()=>{if(state&&aim&&mode==='aim')transition(shoot(state,aim),state.at,aim);};
 el('hex-hunt-rescue').onclick=()=>{if(state?.status==='lost'&&!gate&&!busy){gate={instance:rescueInstance(state),location:taskLocation(),uncertain:false,error:false};save();void call('prepare');}};
 el('hex-hunt-buy').onclick=()=>{if(gate?.data&&!busy&&!gate.uncertain){confirmation='coins';paint();}};
 el('hex-hunt-close').onclick=()=>{if(!busy&&!gate?.uncertain){gate=null;confirmation=null;slot=null;save();paint();}};
 el('hex-hunt-retry').onclick=()=>void call('prepare');
 paint();return {setOwner,open};
}
