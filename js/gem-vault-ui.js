import {playTaskLocation} from './play-task-location.js';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20270102-kaedoku11';
import {levels} from './gem-vault-levels.js';
import {GEMS,CAPACITY,completed,solved,replay,replayVisible,transfer,hasMoves,maxExtraSlots,winCoins} from './gem-vault.js';
import {GRADES,candidate,fingerprint,generateCandidate} from './gem-vault-generator.js';

// Group immutable candidate slots by benefit. Slots 1 and 2 remain the
// original high-grade first and second choices for old clients and saves.
export function vaultTaskChoices(list,grade,extra,offerLimit){
 const two=maxExtraSlots(grade)===2;
 const total=Number.isInteger(offerLimit)&&offerLimit>=1&&offerLimit<=16?offerLimit:two?6:3;
 const slots=Array.from({length:total},(_,i)=>i+1);
 const allowed=!two?(extra===0?slots:[]):extra>1?[]:total<=2?[extra+1]:total===4?(extra?[2,4]:[1,3]):extra?[2,5,6,...slots.filter(n=>n>=8&&n%2===0)]:[1,3,4,...slots.filter(n=>n>=7&&n%2===1)];
 return playTaskOffers(list).filter(o=>o.slot<=total&&allowed.includes(o.slot));
}

export function createGemVaultUI({el,request,requestDraw,taskLocation=()=>'Florence',storage=localStorage}){
 const grid=el('vault-board'), levelSelect=el('vault-level');
 let owner=null, generation=0, state=null, selected=-1, nodes=[], serverKnown=false;
 let balance=null, coinCost=null, rerollCost=null, busy=false, generating=false, confirmation=false, selectedOfferSlot=null, message='', warning='', opened=false;
 const originals=new Map(levels.map(level=>[level.id,level]));
 const allLevels=(s=state)=>s?.generated?[...levels,s.generated]:levels;
 const lookup=(id,s=state)=>originals.get(id)||(s?.generated?.id===id?s.generated:null);
 const taskOffers=list=>playTaskOffers(list);
 const offersFor=(current,extra)=>vaultTaskChoices(current.task_offers,current.grade,extra,current.offer_limit);
 const isTaskAction=action=>action==='task1'||action==='task2';
 const exchange=createPlayTaskExchangeUI({root:el('vault-exchange'),prefix:'vault',
  onTask:slot=>{if(state){selectedOfferSlot=slot;confirmation=slotCount(level().id)?'task2':'task1';paint();}},
  onCancel:()=>{confirmation=false;paint();},
  onReroll:()=>{if(state){confirmation='reroll';paint();}},
  onConfirm:()=>{if(state&&confirmation){const id=level().id;void sync(confirmation,id).then(ok=>{if(ok)void drain();});}}
 });
 const drawId=id=>typeof id==='string'&&/^draw-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
 function validGenerated(g){
  if(!g||!drawId(g.id)||!GRADES.includes(g.grade)||![0,1,2].includes(g.veil??0))return false;
  const b=candidate(g.seed,g.grade,g.attempt);return b&&!b.some(completed)&&JSON.stringify(b)===JSON.stringify(g.board);
 }
 levels.forEach((level,index)=>{
  const option=document.createElement('option');option.value=String(index);option.textContent='Vault '+(index+1)+' · '+level.grade;
  levelSelect.append(option);
 });
 const key=()=> 'beehive.gem-vault.v1.'+owner;
 const level=()=>allLevels()[state.index];
 const run=()=>state.runs[level().id]??[];
 const slotCount=(id,s=state)=>Number(s.boosted.includes(id))+Number(s.secondBoosted.includes(id));
 const board=()=>replay(level(),run(),slotCount(level().id));
 const fresh=()=>({index:0,runs:{},pending:{},won:[],boosted:[],secondBoosted:[],rewards:{},generated:null,draft:null,rerollDraft:null,recent:[],drawGrade:'Tricky'});
 const ids=(list,s=state)=>Array.isArray(list)?[...new Set(list.filter(id=>lookup(id,s)))]:[];
 function restore(){
  const s=fresh();
  try{
   const raw=JSON.parse(storage.getItem(key()));
   if(!raw)return s;
   s.generated=validGenerated(raw.generated)?raw.generated:null;
   if(s.generated)s.generated.menu_version=Number.isSafeInteger(s.generated.menu_version)&&s.generated.menu_version>=0?s.generated.menu_version:0;
   const rd=raw.rerollDraft;
   if(s.generated&&rd?.id===s.generated.id&&drawId('draw-'+rd.request)&&[0,1].includes(rd.extra)&&
    Number.isSafeInteger(rd.version)&&rd.version>=0&&Number.isSafeInteger(rd.cost)&&rd.cost>0)s.rerollDraft=rd;
   s.index=Number.isInteger(raw.index)&&allLevels(s)[raw.index]?raw.index:0;
   s.recent=Array.isArray(raw.recent)?raw.recent.filter(f=>typeof f==='string'&&f.length<1000).slice(-20):[];
   s.drawGrade=GRADES.includes(raw.drawGrade)?raw.drawGrade:'Tricky';
   s.draft=raw.draft&&drawId('draw-'+raw.draft.id)&&GRADES.includes(raw.draft.grade)?{...raw.draft,location:playTaskLocation(raw.draft.location)}:null;
   s.won=ids(raw.won,s);s.boosted=ids(raw.boosted,s);
   s.secondBoosted=ids(raw.secondBoosted,s).filter(id=>s.boosted.includes(id)&&maxExtraSlots(lookup(id,s).grade)===2);
   for(const id of s.won){const reward=raw.rewards?.[id];s.rewards[id]=[1,2,5].includes(reward)?reward:1;}
   for(const [id,moves] of Object.entries(raw.runs??{})){
    if(lookup(id,s)&&replay(lookup(id,s),moves,slotCount(id,s)))s.runs[id]=moves;
   }
   for(const [id,moves] of Object.entries(raw.pending??{})){
    const restored=lookup(id,s)&&replay(lookup(id,s),moves,slotCount(id,s));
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
  generation++;owner=who;state=null;selected=-1;nodes=[];serverKnown=false;balance=null;coinCost=null;rerollCost=null;
  busy=false;generating=false;confirmation=false;selectedOfferSlot=null;message='';warning='';opened=false;
  exchange.clear();grid.replaceChildren();el('vault-status').textContent='';el('vault-reward').textContent='';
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
 function setGem(gem,color,concealed=false){
  const g=GEMS[color];gem.hidden=!g;gem.dataset.concealed=String(concealed&&!!g);
  if(!g||concealed){
   delete gem.dataset.shape;
   for(const property of ['--gem-color','--gem-shade','--gem-light'])gem.style.removeProperty(property);
   return;
  }
  gem.dataset.shape=g.shape;gem.style.setProperty('--gem-color',g.hex);gem.style.setProperty('--gem-shade',g.shade);gem.style.setProperty('--gem-light',g.light);
 }
 function paint(){
  if(!state)return;
  const current=level(),{board:b,visible}=replayVisible(current,run(),slotCount(current.id)),finished=solved(b),extra=slotCount(current.id),maxExtra=maxExtraSlots(current.grade),won=state.won.includes(current.id);
  grid.dataset.wide=String(b.length>=9);grid.dataset.large=String(b.length>=12);
  ensureNodes(b.length);
  if(selected>=b.length||selected>=0&&(!b[selected].length||completed(b[selected])))selected=-1;
  b.forEach((stack,index)=>{
   const {button,top,slots}=nodes[index],done=completed(stack),active=selected===index,legal=selected>=0&&!!transfer(b,selected,index);
   button.dataset.complete=String(done);button.dataset.selected=String(active);button.dataset.destination=String(legal);
   button.dataset.extra=String(index>=current.board.length);button.setAttribute('aria-pressed',String(active));
   button.setAttribute('aria-label','Compartment '+(index+1)+(done?', complete':stack.length?', bottom to top '+stack.map((c,i)=>visible[index][i]?GEMS[c].name:'unknown gem').join(', '):', empty')+(legal?', matching destination':''));
   top.textContent=done?'✓':index>=current.board.length?'＋':'';
   let run=1;while(run<stack.length&&visible[index][stack.length-1-run]&&stack[stack.length-1-run]===stack.at(-1))run++;
   slots.forEach(({cell,gem},slot)=>{
    setGem(gem,stack[slot],!visible[index][slot]);cell.dataset.exposed=String(active&&!!visible[index][slot]&&slot>=stack.length-run&&slot<stack.length);
   });
  });
  const n=b.filter(completed).length, colors=current.board.filter(stack=>stack.length).length;
  el('vault-instructions').textContent=current.veil?'Tap a stack, then a matching or empty compartment. Hidden gems reveal as you uncover them; matching gems move together.':'Tap a stack, then a matching or empty compartment. Matching gems move together; complete sets lock.';
  el('vault-progress').textContent=finished?'Vault sorted!':n+' / '+colors+' sets complete';
  el('vault-meter').max=colors;el('vault-meter').value=n;
  const available=allLevels();
  if(levelSelect.options.length!==available.length){
   while(levelSelect.options.length>levels.length)levelSelect.remove(levels.length);
   if(state.generated){const option=document.createElement('option');option.value=String(levels.length);levelSelect.append(option);}
  }
  levelSelect.value=String(state.index);levelSelect.disabled=generating;
  Array.from(levelSelect.options).forEach((option,i)=>{const l=available[i];option.textContent=(i<levels.length?'Vault '+(i+1):'Fresh vault')+' · '+l.grade+(state.won.includes(l.id)?' ✓':'');});
  el('vault-new-grade').value=state.draft?.grade??state.drawGrade;
  el('vault-new-grade').disabled=generating||!!state.draft;
  el('vault-new').disabled=generating||busy||Object.keys(state.pending).length>0;
  el('vault-new').textContent=generating?'Finding a solvable vault…':state.draft?'Resume new vault':'New vault';
  el('vault-undo').disabled=generating||!run().length;
  el('vault-restart').disabled=generating||!run().length;
  el('vault-next').hidden=!finished;
  el('vault-next').disabled=generating||busy||Object.keys(state.pending).length>0;
  el('vault-next').textContent=state.index>=levels.length-1?'New vault':'Next vault';
  el('vault-balance').textContent=balance===null?'Coins unavailable':balance+' 🪙 available';
  el('vault-boost').disabled=generating||busy||!serverKnown||extra>=maxExtra||won||finished||coinCost===null||balance<coinCost;
  el('vault-boost').textContent=extra>=maxExtra?(maxExtra===2?'2 extra slots unlocked':'Extra space unlocked'):won?'Reward already earned':(extra?'2nd extra slot':'Extra space')+(coinCost===null?'':' · '+coinCost+' 🪙');
  exchange.paint({
   offers:offersFor(current,extra),selectedSlot:selectedOfferSlot,captionText:extra?'Second extra compartment':'Or earn extra space',
   canUnlock:extra<maxExtra&&!won&&!finished,disabled:generating||busy||!serverKnown,pending:busy,
   confirmation:confirmation?(isTaskAction(confirmation)?'task':confirmation==='reroll'?'reroll':'coins'):null,coinCost,coinAffordable:coinCost!==null&&balance>=coinCost,
   canReroll:drawId(current.id)&&rerollCost!==null,rerollCost,
   rerollAffordable:rerollCost!==null&&(balance>=rerollCost||state.rerollDraft?.id===current.id&&state.rerollDraft.extra===extra),
   taskBenefit:(extra?'the second':'one')+' extra compartment',
   coinBenefit:(confirmation==='buy2'?'a second':'one')+' extra compartment in this vault',
   afterUnlock:(isTaskAction(confirmation)?'':'It stays after restart. ')+'Assisted wins earn 1 coin.'
  });
  const pending=Object.keys(state.pending).length;
  el('vault-retry').hidden=!pending||busy;
  el('vault-reward').textContent=won?'Reward earned · +'+(state.rewards[current.id]??1)+' 🪙':finished?(pending?'Win saved; coin '+(busy?'recording…':'pending sync'):'Vault sorted!'):'Win a new vault · +'+winCoins(current.grade,extra)+' 🪙';
  el('vault-status').textContent=generating?'Finding a verified, free-to-solve layout…':finished?(message||'His Lordship approves.'):message||(!hasMoves(b)?'No useful moves remain. Undo, restart, or add space.':'Tap a compartment, then a matching or empty one.');
  el('vault-save').textContent=warning;
 }
 function fly(from,to,b,result){
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const locations=Array.from({length:result.count},(_,i)=>{
   const src=nodes[from].slots[b[from].length-result.count+i].gem;
   const dst=nodes[to].slots[b[to].length+i].cell;
   const clone=src.cloneNode(true);setGem(clone,result.color);return {clone,source:src.getBoundingClientRect(),dest:dst.getBoundingClientRect()};
  });
  locations.forEach(({clone,source,dest},i)=>{
   clone.classList.add('vault-flight');Object.assign(clone.style,{position:'fixed',left:source.left+'px',top:source.top+'px',width:source.width+'px',height:source.height+'px',zIndex:'2147483646',pointerEvents:'none',margin:'0'});
   document.body.append(clone);
   const animation=clone.animate([{transform:'translate(0,0) scale(1.08)',opacity:1},{transform:'translate('+(dest.left+(dest.width-source.width)/2-source.left)+'px,'+(dest.top+(dest.height-source.height)/2-source.top)+'px) scale(1)',opacity:1}],{duration:270+i*35,easing:'cubic-bezier(.2,.75,.24,1)',fill:'both'});
   animation.finished.catch(()=>{}).finally(()=>clone.remove());
  });
 }
 function tap(index){
  if(!state||generating||solved(board()))return;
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
  if(!state||generating||!allLevels()[index])return;
  state.index=index;selected=-1;confirmation=false;message='';save();paint();
 }
 async function sync(action='status',id=null,moves=null){
  if(!owner||!state||busy||generating)return false;
  if(action==='status')id=state.generated?.id??null;
  const who=owner, epoch=generation;
  let rd=null;
  if(action==='reroll'){
   const extra=slotCount(id),version=state.generated?.menu_version??0;
   if(!drawId(id)||rerollCost===null)return false;
   rd=state.rerollDraft;
   if(rd?.id!==id||rd.extra!==extra){
    rd={id,extra,version,cost:rerollCost,request:crypto.randomUUID()};state.rerollDraft=rd;save();
   }
  }
  busy=true;paint();
  let success=false,refreshQuote=false;
  try{
   const data=await request({owner:who,action,id,moves,expectedCost:rd?rd.cost:action==='buy'||action==='buy2'?coinCost:undefined,
    offerSlot:isTaskAction(action)?selectedOfferSlot:undefined,
    menuVersion:rd?rd.version:isTaskAction(action)?state.generated?.menu_version??0:undefined,
    rerollRequest:rd?.request});
   if(epoch!==generation)return false;
   if(!data||!Array.isArray(data.won)||!Array.isArray(data.boosted)||!Number.isFinite(Number(data.balance)))throw Error('Invalid vault receipt');
   // Server returns the bounded original receipts plus the requested
   // generated receipt. Preserve cached current-generated state when an
   // original level was the target of a buy/claim.
   const gen=state.generated?.id;
   const retain=(before,after)=>ids([...after,...(gen&&id!==gen&&before.includes(gen)?[gen]:[])]);
   state.won=retain(state.won,data.won);
   state.boosted=retain(state.boosted,data.boosted);
   state.secondBoosted=retain(state.secondBoosted,data.second_boosted??[]).filter(id=>state.boosted.includes(id)&&maxExtraSlots(lookup(id).grade)===2);
   const rewards={};
   for(const wonId of state.won){
    const reward=wonId===gen&&id!==gen?state.rewards[wonId]:data.rewards?.[wonId];
    rewards[wonId]=[1,2,5].includes(reward)?reward:1;
   }
   state.rewards=rewards;
   // Confirmed server receipts are authoritative. Keep a valid pre-boost run
   // even if a tampered local save asserted a nonexistent paid compartment.
   for(const [id,path] of Object.entries(state.runs))if(!replay(lookup(id),path,slotCount(id)))delete state.runs[id];
   for(const id of Object.keys(state.pending)){
    const b=replay(lookup(id),state.pending[id],slotCount(id));
    if(state.won.includes(id)||!b||!solved(b))delete state.pending[id];
   }
   if(gen&&id===gen&&Array.isArray(data.task_offers)){
    const previous=state.generated.menu_version??0,next=Number.isSafeInteger(data.menu_version)&&data.menu_version>=0?data.menu_version:0;
    state.generated.task_offers=taskOffers(data.task_offers);state.generated.offer_limit=data.offer_limit??state.generated.offer_limit;state.generated.menu_version=next;
    if(next!==previous&&action==='status'){state.rerollDraft=null;if(isTaskAction(confirmation)||confirmation==='reroll'){confirmation=false;message='Task menu updated; choose your task again.';}}
   }
   balance=Number(data.balance);coinCost=Number.isSafeInteger(data.coin_cost)&&data.coin_cost>0?data.coin_cost:null;rerollCost=Number.isSafeInteger(data.reroll_cost)&&data.reroll_cost>0?data.reroll_cost:null;serverKnown=true;
   if(isTaskAction(action)){
    if(slotCount(id)<(action==='task2'?2:1))throw Error('Extra space was not confirmed');
    state.rerollDraft=null;confirmation=false;message=data.task_redeemed?'Task completed · extra compartment unlocked!':'Extra compartment already unlocked.';
   }
   if(action==='buy'||action==='buy2'){
    if(slotCount(id)<(action==='buy2'?2:1))throw Error('Extra space was not confirmed');
    state.rerollDraft=null;confirmation=false;message=data.charged?(action==='buy2'?'Second extra compartment added.':'One extra compartment added.'):'Extra compartment restored without a second charge.';
   }
   if(action==='reroll'){
    state.rerollDraft=null;confirmation=false;message=data.reroll_charged?'Task choices refreshed · −'+rd.cost+' coins.':'Task choices restored without another charge.';
   }
   save();success=true;
  }catch(error){
   if(epoch!==generation)return false;
   if(isTaskAction(action)){message='Task unlock not confirmed: '+(error.message||'try again')+'.';confirmation=false;refreshQuote=/Task menu changed/i.test(error.message||'');}
   else if(action==='reroll'){
    const details=error.message||'try again';message='Task reroll not confirmed: '+details+'.';confirmation=false;
    if(/No new eligible tasks|Task menu changed|Coin price changed|Not enough coins|No extra compartment remains|No task menu was reserved/i.test(details)){
     state.rerollDraft=null;save();refreshQuote=/Task menu changed|Coin price changed/i.test(details);
    }else message+=' Retry to recover the same reroll; no double charge.';
   }
   else if(action==='buy'||action==='buy2'){message='Extra space not confirmed: '+(error.message||'try again')+'. Retrying cannot double-charge.';confirmation=false;refreshQuote=/Coin price changed/i.test(error.message||'');if(refreshQuote)coinCost=null;}
   else if(action==='claim')message='Win is saved; coin sync failed. Retry when connected.';
   else {serverKnown=false;balance=null;coinCost=null;rerollCost=null;warning='Coin service unavailable. You can still sort, undo and restart.';}
  }finally{
   if(epoch===generation){busy=false;paint();}
  }
  if(refreshQuote&&epoch===generation)void refresh();
  return success;
 }
 async function drain(){
  if(!state||busy||generating)return;
  const id=Object.keys(state.pending).find(id=>!state.won.includes(id));
  if(id&&await sync('claim',id,state.pending[id]))void drain();
 }
 async function refresh(){
  if(await sync())void drain();
 }
 async function newVault(){
  if(!state||busy||generating||Object.keys(state.pending).length)return;
  if(!state.draft){
   const old=state.generated;
   if(old&&!state.won.includes(old.id)&&((state.runs[old.id]?.length??0)>0||state.boosted.includes(old.id))&&
    !window.confirm('Replace this unfinished fresh vault? Its progress and any extra space will not carry over. Original vaults stay saved.'))return;
   state.draft={id:crypto.randomUUID(),grade:state.drawGrade,location:playTaskLocation(taskLocation())};save();
  }
  const draft=state.draft,who=owner,epoch=generation;generating=true;selected=-1;confirmation=false;message='';paint();
  try{
   let data=await requestDraw({owner:who,id:draft.id,grade:draft.grade,location:draft.location});
   if(epoch!==generation)return;
   if(data?.id!=='draw-'+draft.id||data.grade!==draft.grade)throw Error('Invalid vault reservation');
   if(!data.board){
    const result=await generateCandidate(data.seed,draft.grade,state.recent,()=>epoch===generation);
    if(epoch!==generation)return;
    if(!result){state.draft=null;save();throw Error('No verified layout in this draw; try a new vault');}
    data=await requestDraw({owner:who,id:draft.id,grade:draft.grade,location:draft.location,attempt:result.attempt,moves:result.proof});
   }
   if(epoch!==generation)return;
   if(data?.id!=='draw-'+draft.id||data.grade!==draft.grade||!validGenerated(data))throw Error('Vault was not verified');
   const old=state.generated?.id;
   if(old){delete state.runs[old];delete state.pending[old];state.won=state.won.filter(id=>id!==old);state.boosted=state.boosted.filter(id=>id!==old);state.secondBoosted=state.secondBoosted.filter(id=>id!==old);delete state.rewards[old];}
   state.generated={id:data.id,grade:data.grade,seed:data.seed,attempt:data.attempt,board:data.board,veil:data.veil??0,task_offers:taskOffers(data.task_offers),offer_limit:data.offer_limit,menu_version:Number.isSafeInteger(data.menu_version)&&data.menu_version>=0?data.menu_version:0};
   const signature=fingerprint(data.board);
   state.recent=[...state.recent.filter(f=>f!==signature),signature].slice(-20);
   state.draft=null;state.rerollDraft=null;state.index=levels.length;message='';selected=-1;save();
  }catch(error){
   if(epoch!==generation)return;
   message='New vault unavailable: '+(error.message||'try again')+'.';warning=message;
  }finally{
   if(epoch===generation){generating=false;paint();void refresh();}
  }
 }
 function open(){
  if(!owner||!state)return;
  opened=true;paint();void refresh();
 }
 levelSelect.onchange=()=>choose(Number(levelSelect.value));
 el('vault-undo').onclick=()=>{if(!state||generating||!run().length)return;state.runs[level().id]=run().slice(0,-1);selected=-1;confirmation=false;message='Last move undone.';save();paint();};
 el('vault-restart').onclick=()=>{if(!state||generating)return;state.runs[level().id]=[];selected=-1;confirmation=false;message='Vault reset. Any unlocked extra space remains.';save();paint();};
 el('vault-next').onclick=()=>{
  if(!state||generating||el('vault-next').disabled)return;
  if(state.index+1<levels.length)choose(state.index+1);else void newVault();
 };
 el('vault-new-grade').onchange=()=>{if(!state||generating||state.draft)return;state.drawGrade=el('vault-new-grade').value;save();};
 el('vault-new').onclick=()=>void newVault();
 el('vault-boost').onclick=()=>{if(!state||el('vault-boost').disabled)return;confirmation=slotCount(level().id)?'buy2':'buy';paint();};
 el('vault-retry').onclick=()=>void refresh();
 window.addEventListener('online',()=>{if(opened)void refresh();});
 return {setOwner,open};
}
