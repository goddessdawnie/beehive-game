import {levels} from './gem-vault-levels.js';
import {GEMS,CAPACITY,completed,solved,replay,transfer,hasMoves} from './gem-vault.js';

export function createGemVaultUI({el,request,storage=localStorage}){
 const grid=el('vault-board'), levelSelect=el('vault-level');
 let owner=null, generation=0, state=null, selected=-1, nodes=[], serverKnown=false;
 let balance=null, busy=false, confirmation=false, message='', warning='', opened=false;
 const byId=new Map(levels.map((level,index)=>[level.id,index]));
 levels.forEach((level,index)=>{
  const option=document.createElement('option');option.value=String(index);option.textContent='Vault '+(index+1)+' · '+level.grade;
  levelSelect.append(option);
 });
 const key=()=> 'beehive.gem-vault.v1.'+owner;
 const level=()=>levels[state.index];
 const run=()=>state.runs[level().id]??[];
 const board=()=>replay(level(),run(),state.boosted.includes(level().id));
 const fresh=()=>({index:0,runs:{},pending:{},won:[],boosted:[]});
 const ids=list=>Array.isArray(list)?[...new Set(list.filter(id=>byId.has(id)))]:[];
 function restore(){
  const s=fresh();
  try{
   const raw=JSON.parse(storage.getItem(key()));
   if(!raw)return s;
   s.index=Number.isInteger(raw.index)&&levels[raw.index]?raw.index:0;
   s.won=ids(raw.won);s.boosted=ids(raw.boosted);
   for(const [id,moves] of Object.entries(raw.runs??{})){
    if(byId.has(id)&&replay(levels[byId.get(id)],moves,s.boosted.includes(id)))s.runs[id]=moves;
   }
   for(const [id,moves] of Object.entries(raw.pending??{})){
    const restored=byId.has(id)&&replay(levels[byId.get(id)],moves,s.boosted.includes(id));
    if(restored&&solved(restored)&&!s.won.includes(id))s.pending[id]=moves;
   }
  }catch{warning='Local progress could not be loaded.';}
  return s;
 }
 function save(){
  if(!owner||!state)return;
  try{storage.setItem(key(),JSON.stringify(state));warning='';}
  catch{warning='Progress could not be saved on this device.';}
 }
 function setOwner(who){
  if(owner===who)return;
  generation++;owner=who;state=null;selected=-1;nodes=[];serverKnown=false;balance=null;
  busy=false;confirmation=false;message='';warning='';opened=false;
  grid.replaceChildren();el('vault-status').textContent='';el('vault-reward').textContent='';
  el('vault-progress').textContent='';el('vault-balance').textContent='';
  if(!who)return;
  state=restore();
  if(!el('play-gem-vault').classList.contains('hidden'))open();
 }
 function ensureNodes(count){
  if(nodes.length===count)return;
  nodes=Array.from({length:count},(_,index)=>{
   const button=document.createElement('button');button.type='button';button.className='vault-compartment';button.dataset.stack=index;
   const top=document.createElement('span');top.className='vault-compartment-top';top.setAttribute('aria-hidden','true');button.append(top);
   const slots=Array.from({length:CAPACITY},(_,slot)=>{
    const cell=document.createElement('span');cell.className='vault-slot';cell.dataset.slot=slot;button.append(cell);
    const gem=document.createElement('span');gem.className='vault-gem';gem.setAttribute('aria-hidden','true');cell.append(gem);return {cell,gem};
   });
   button.addEventListener('click',()=>tap(index));return {button,top,slots};
  });
  grid.replaceChildren(...nodes.map(n=>n.button));
 }
 function setGem(gem,color){
  const g=GEMS[color];gem.hidden=!g;
  if(!g)return;
  gem.dataset.shape=g.shape;gem.style.setProperty('--gem-color',g.hex);gem.style.setProperty('--gem-shade',g.shade);gem.style.setProperty('--gem-light',g.light);
 }
 function paint(){
  if(!state)return;
  const b=board(),current=level(),finished=solved(b),boost=state.boosted.includes(current.id),won=state.won.includes(current.id);
  ensureNodes(b.length);
  if(selected>=b.length||selected>=0&&(!b[selected].length||completed(b[selected])))selected=-1;
  b.forEach((stack,index)=>{
   const {button,top,slots}=nodes[index],done=completed(stack),active=selected===index,legal=selected>=0&&!!transfer(b,selected,index);
   button.dataset.complete=String(done);button.dataset.selected=String(active);button.dataset.destination=String(legal);
   button.dataset.extra=String(boost&&index===b.length-1);button.setAttribute('aria-pressed',String(active));
   button.setAttribute('aria-label','Compartment '+(index+1)+(done?', complete':stack.length?', bottom to top '+stack.map(c=>GEMS[c].name).join(', '):', empty')+(legal?', matching destination':''));
   top.textContent=done?'✓':boost&&index===b.length-1?'＋':'';
   let run=1;while(run<stack.length&&stack[stack.length-1-run]===stack.at(-1))run++;
   slots.forEach(({cell,gem},slot)=>{
    setGem(gem,stack[slot]);cell.dataset.exposed=String(active&&slot>=stack.length-run&&slot<stack.length);
   });
  });
  const n=b.filter(completed).length, colors=current.board.filter(stack=>stack.length).length;
  el('vault-progress').textContent=finished?'Vault sorted!':n+' / '+colors+' sets complete';
  el('vault-meter').max=colors;el('vault-meter').value=n;
  levelSelect.value=String(state.index);
  Array.from(levelSelect.options).forEach((option,i)=>{option.textContent='Vault '+(i+1)+' · '+levels[i].grade+(state.won.includes(levels[i].id)?' ✓':'');});
  el('vault-undo').disabled=!run().length;
  el('vault-restart').disabled=!run().length;
  el('vault-next').hidden=!finished;
  el('vault-next').disabled=state.index===levels.length-1&&state.won.length===levels.length;
  el('vault-next').textContent=state.index===levels.length-1?'Choose next unsolved vault':'Next vault';
  el('vault-balance').textContent=balance===null?'Coins unavailable':balance+' 🪙 available';
  el('vault-boost').disabled=busy||!serverKnown||boost||won||finished||balance<5;
  el('vault-boost').textContent=boost?'Extra space unlocked':won?'Reward already earned':'Extra space · 5 🪙';
  el('vault-confirm').hidden=!confirmation;
  el('vault-confirm-buy').disabled=busy||!serverKnown||balance<5||boost||won||finished;
  const pending=Object.keys(state.pending).length;
  el('vault-retry').hidden=!pending||busy;
  el('vault-reward').textContent=won?'Reward earned · +1 🪙':finished?(pending?'Win saved; coin '+(busy?'recording…':'pending sync'):'Vault sorted!'):'Win a new vault · +1 🪙';
  el('vault-status').textContent=finished?'His Lordship approves.':message||(!hasMoves(b)?'No useful moves remain. Undo, restart, or add space.':'Tap a compartment, then a matching or empty one.');
  el('vault-save').textContent=warning;
 }
 function fly(from,to,b,result){
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const locations=Array.from({length:result.count},(_,i)=>{
   const src=nodes[from].slots[b[from].length-result.count+i].gem;
   const dst=nodes[to].slots[b[to].length+i].cell;
   return {clone:src.cloneNode(true),source:src.getBoundingClientRect(),dest:dst.getBoundingClientRect()};
  });
  locations.forEach(({clone,source,dest},i)=>{
   clone.classList.add('vault-flight');Object.assign(clone.style,{position:'fixed',left:source.left+'px',top:source.top+'px',width:source.width+'px',height:source.height+'px',zIndex:'2147483646',pointerEvents:'none',margin:'0'});
   document.body.append(clone);
   const animation=clone.animate([{transform:'translate(0,0) scale(1.08)',opacity:1},{transform:'translate('+(dest.left+(dest.width-source.width)/2-source.left)+'px,'+(dest.top+(dest.height-source.height)/2-source.top)+'px) scale(1)',opacity:1}],{duration:270+i*35,easing:'cubic-bezier(.2,.75,.24,1)',fill:'both'});
   animation.finished.catch(()=>{}).finally(()=>clone.remove());
  });
 }
 function tap(index){
  if(!state||solved(board()))return;
  confirmation=false;
  const b=board();
  if(selected===index){selected=-1;message='Selection cleared.';paint();return;}
  const result=selected>=0?transfer(b,selected,index):null;
  if(result){
   const from=selected;fly(from,index,b,result);
   state.runs[level().id]=[...run(),[from,index]];
   selected=-1;message=completed(result.board[index])?'A matching set is complete!':'Moved '+result.count+' '+(result.count===1?'gem':'gems')+'.';
   const finished=solved(result.board);
   if(!finished&&!hasMoves(result.board))message='No useful moves remain. Undo, restart, or add space.';
   if(finished&&!state.won.includes(level().id))state.pending[level().id]=run().map(m=>m.slice());
   save();paint();
   if(completed(result.board[index])){
    const node=nodes[index].button;node.classList.remove('vault-celebrate');void node.offsetWidth;node.classList.add('vault-celebrate');
   }
   if(finished)void drain();
  }else if(b[index].length&&!completed(b[index])){
   selected=index;message=b.some((_,to)=>transfer(b,index,to))?'Tap a highlighted compartment.':'No available matching space for these gems. Try another compartment.';paint();
  }else if(b[index].length===0){message='Select gems first.';paint();}
 }
 function choose(index){
  if(!state||!levels[index])return;
  state.index=index;selected=-1;confirmation=false;message='';save();paint();
 }
 async function sync(action='status',id=null,moves=null){
  if(!owner||!state||busy)return false;
  const who=owner, epoch=generation;busy=true;paint();
  let success=false;
  try{
   const data=await request({owner:who,action,id,moves});
   if(epoch!==generation)return false;
   if(!data||!Array.isArray(data.won)||!Array.isArray(data.boosted)||!Number.isFinite(Number(data.balance)))throw Error('Invalid vault receipt');
   state.won=ids(data.won);
   const boosts=ids(data.boosted);
   // Confirmed server receipts are authoritative. Keep a valid pre-boost run
   // even if a tampered local save asserted a nonexistent paid compartment.
   for(const [id,path] of Object.entries(state.runs))if(!replay(levels[byId.get(id)],path,boosts.includes(id)))delete state.runs[id];
   state.boosted=boosts;
   for(const id of Object.keys(state.pending)){
    const b=replay(levels[byId.get(id)],state.pending[id],boosts.includes(id));
    if(state.won.includes(id)||!b||!solved(b))delete state.pending[id];
   }
   balance=Number(data.balance);serverKnown=true;
   if(action==='buy'){
    if(!state.boosted.includes(id))throw Error('Extra space was not confirmed');
    confirmation=false;message=data.charged?'One extra compartment added.':'Extra compartment restored without a second charge.';
   }
   save();success=true;
  }catch(error){
   if(epoch!==generation)return false;
   if(action==='buy'){message='Extra space not confirmed: '+(error.message||'try again')+'. Retrying cannot double-charge.';confirmation=false;}
   else if(action==='claim')message='Win is saved; coin sync failed. Retry when connected.';
   else {serverKnown=false;balance=null;warning='Coin service unavailable. You can still sort, undo and restart.';}
  }finally{
   if(epoch===generation){busy=false;paint();}
  }
  return success;
 }
 async function drain(){
  if(!state||busy)return;
  const id=Object.keys(state.pending).find(id=>!state.won.includes(id));
  if(id&&await sync('claim',id,state.pending[id]))void drain();
 }
 async function refresh(){
  if(await sync())void drain();
 }
 function open(){
  if(!owner||!state)return;
  opened=true;paint();void refresh();
 }
 levelSelect.onchange=()=>choose(Number(levelSelect.value));
 el('vault-undo').onclick=()=>{if(!run().length)return;state.runs[level().id]=run().slice(0,-1);selected=-1;confirmation=false;message='Last move undone.';save();paint();};
 el('vault-restart').onclick=()=>{if(!state)return;state.runs[level().id]=[];selected=-1;confirmation=false;message='Vault reset. Any purchased extra space remains.';save();paint();};
 el('vault-next').onclick=()=>{
  if(!state)return;
  const next=state.index+1<levels.length?state.index+1:levels.findIndex(l=>!state.won.includes(l.id));
  if(next>=0)choose(next);
 };
 el('vault-boost').onclick=()=>{if(!state||el('vault-boost').disabled)return;confirmation=true;paint();};
 el('vault-confirm-cancel').onclick=()=>{confirmation=false;paint();};
 el('vault-confirm-buy').onclick=()=>{if(!state||!confirmation||el('vault-confirm-buy').disabled)return;const id=level().id;void sync('buy',id).then(ok=>{if(ok)void drain();});};
 el('vault-retry').onclick=()=>void refresh();
 window.addEventListener('online',()=>{if(opened)void refresh();});
 return {setOwner,open};
}
