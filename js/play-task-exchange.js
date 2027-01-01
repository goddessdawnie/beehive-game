// Add generated choices only before presenting a fresh/reserved menu. The
// server owns source IDs and the menu version; a failed Edge call leaves the
// deterministic receipt intact. No task action or currency debit occurs here.
export async function enrichTaskMenu(data,game,instance,request){
 if(!data||typeof instance!=='string'||!Number.isInteger(data.menu_version)||data.menu_version<0)return data;
 try{
  const next=await request({game,instance,version:data.menu_version});
  if(next&&Number.isInteger(next.menu_version)&&next.menu_version>=data.menu_version&&Array.isArray(next.task_offers))
   return {...data,menu_version:next.menu_version,task_offers:playTaskOffers(next.task_offers)};
 }catch{}
 return data;
}
// Shared presentation only. Authoritative offers, prices and unlock receipts
// belong to each game's server adapter, never to the cached browser state.
export function playTaskOffers(list,limit=16){
 if(!Array.isArray(list))return [];
 const seen=new Set(),offers=[];
 for(const o of list){
  if(!o||!Number.isInteger(o.slot)||o.slot<1||o.slot>limit||seen.has(o.slot)||
    typeof o.title!=='string'||!o.title.trim()||!['tiny','medium'].includes(o.difficulty))continue;
  seen.add(o.slot);offers.push({slot:o.slot,title:o.title,difficulty:o.difficulty,...(typeof o.detail==='string'&&o.detail.trim()?{detail:o.detail.slice(0,240)}:{})});
 }
 return offers;
}
export function createPlayTaskExchangeUI({root,prefix,onTask,onCancel,onConfirm,onReroll}){
 const doc=root.ownerDocument;
 function node(tag,suffix,text='',className=''){
  const n=doc.createElement(tag);n.id=prefix+'-'+suffix;n.textContent=text;
  if(className)n.className=className;
  if(tag==='button')n.type='button';
  return n;
 }
 const offerBox=node('div','task-offer','','play-task-offer');
 const caption=node('small','task-caption','','muted'),list=node('div','task-options','','play-task-options');
 offerBox.append(caption,list);
 const reroll=node('button','task-reroll','Reroll tasks');reroll.className='play-task-reroll';
 reroll.onclick=()=>{if(!reroll.disabled&&!reroll.hidden){trigger=reroll;onReroll?.();}};
 const confirmBox=node('div','confirm','','play-task-confirm'),confirmText=node('p','confirm-text'),
  cancel=node('button','confirm-cancel','Cancel'),confirm=node('button','confirm-buy','Spend coins');
 // Focus the neutral confirmation group, never the action button itself:
 // a repeat tap/Enter on the original offer cannot submit a completion.
 confirmBox.tabIndex=-1;confirmBox.setAttribute('role','group');confirmBox.setAttribute('aria-labelledby',confirmText.id);
 confirmBox.append(confirmText,cancel,confirm);root.replaceChildren(offerBox,reroll,confirmBox);
 let rows=[],signature='',trigger=null,revealedKey=null;
 function placeConfirmation(parent){
  if(confirmBox.parentNode!==parent)parent.append(confirmBox);
 }
 function visible(node){
  return !!node?.isConnected&&node.getClientRects().length>0;
 }
 function focusAndReveal(node){
  if(!visible(node))return false;
  node.focus({preventScroll:true});
  node.scrollIntoView({behavior:'auto',block:'nearest',inline:'nearest'});
  return true;
 }
 function renderOffers(offers){
  const key=JSON.stringify(offers);
  if(signature===key)return;
  signature=key;
  // Keep the single confirmation node alive when the offer menu is replaced.
  placeConfirmation(root);
  rows=offers.map((o,i)=>{
   const suffix=i===0?'':'-slot-'+o.slot;
   const row=node('div','task-choice'+suffix,'','play-task-choice'),title=node('strong','task-title'+suffix,o.title);
   const size=node('small','task-size'+suffix,o.difficulty==='medium'?'Medium task':'Tiny task','muted');
   const button=node('button','task-unlock'+suffix,'I did it · unlock');
   button.dataset.offerSlot=String(o.slot);
   button.setAttribute('aria-label','I completed '+o.title+' · unlock');
   button.setAttribute('aria-controls',confirmBox.id);button.setAttribute('aria-expanded','false');
   // A touch browser may synthesize hover without dispatching the click.
   // Select on a completed stationary touch as well as ordinary click/keyboard.
   // Only selection is handled here; the distinct Confirm button still commits.
   const activate=()=>{
    if(button.disabled||offerBox.hidden||!button.isConnected)return;
    trigger=button;onTask(o.slot);
   };
   let touch=null;
   const nearby=t=>touch&&Math.hypot(t.clientX-touch.x,t.clientY-touch.y)<=10;
   button.addEventListener('touchstart',event=>{
    const t=event.touches[0];
    touch=!button.disabled&&event.touches.length===1?{id:t.identifier,x:t.clientX,y:t.clientY,time:performance.now()}:null;
   },{passive:true});
   button.addEventListener('touchmove',event=>{
    if(!touch)return;
    const t=Array.from(event.touches).find(t=>t.identifier===touch.id);
    if(event.touches.length!==1||!t||!nearby(t))touch=null;
   },{passive:true});
   button.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
   button.addEventListener('touchend',event=>{
    if(!touch)return;
    const t=Array.from(event.changedTouches).find(t=>t.identifier===touch.id);
    const tap=t&&event.touches.length===0&&nearby(t)&&performance.now()-touch.time<700&&
     event.cancelable&&button.contains(doc.elementFromPoint(t.clientX,t.clientY));
    touch=null;
    if(!tap||button.disabled||offerBox.hidden||!button.isConnected)return;
    // Prevent the synthetic click from following the touch onto a newly
    // revealed control. Scrolling, cancelled and multi-touch never select.
    event.preventDefault();activate();
   },{passive:false});
   button.onclick=activate;
   row.append(size,title);if(o.detail)row.append(node('small','task-detail'+suffix,o.detail,'muted'));row.append(button);
   return {row,button,offer:o};
  });
  list.replaceChildren(...rows.map(r=>r.row));
 }
 cancel.onclick=()=>{
  if(confirmBox.hidden||cancel.disabled)return;
  const previous=trigger;
  onCancel();
  // Restore keyboard/screen-reader position only for an explicit cancel.
  // A completed action or a stale menu refresh must not focus an old offer.
  if(previous&&!previous.disabled)focusAndReveal(previous);
 };
 confirm.onclick=()=>{if(!confirm.disabled&&!confirmBox.hidden)onConfirm();};
 function clear(){
  offerBox.hidden=true;placeConfirmation(root);renderOffers([]);caption.textContent='';reroll.hidden=true;reroll.disabled=true;
  confirmBox.hidden=true;confirm.disabled=true;cancel.disabled=true;confirmText.textContent='';trigger=null;revealedKey=null;
 }
 function paint({offer,offers,selectedSlot,captionText,canUnlock,disabled,pending=disabled,confirmation,coinCost,coinAffordable,coinBenefit,taskBenefit,afterUnlock,canReroll=false,rerollCost=10,rerollAffordable=false}){
  // The original single-offer adapter remains supported. New adapters send
  // a choice list and the authoritative selected slot to confirmation.
  const choices=playTaskOffers(offers??(offer?[offer]:[]));
  const selected=choices.find(o=>o.slot===selectedSlot)??(choices.length===1&&!offers?choices[0]:null);
  const offerShown=choices.length>0&&canUnlock,taskConfirmation=confirmation==='task',rerollConfirmation=confirmation==='reroll';
  offerBox.hidden=!offerShown;
  caption.textContent=captionText+(choices.length>1?' · choose one task':'')+(pending?' · updating…':'');
  renderOffers(choices);
  const selectedRow=taskConfirmation&&offerShown&&selected?rows.find(r=>r.offer.slot===selected.slot):null;
  for(const item of rows){
   const active=item===selectedRow;
   item.button.disabled=!offerShown||disabled||!!confirmation;
   item.button.textContent=active?'Selected · confirm below ↓':'I did it · unlock';
   item.button.setAttribute('aria-expanded',String(active));
   item.button.setAttribute('aria-label',active?'Selected '+item.offer.title+'; confirmation below':'I completed '+item.offer.title+' · unlock');
   item.row.dataset.selected=String(active);
  }
  reroll.hidden=!onReroll||!canReroll||!canUnlock;
  reroll.disabled=disabled||!!confirmation||!rerollAffordable;reroll.textContent='Reroll tasks · '+rerollCost+' 🪙';
  // Task confirmation belongs directly after its selected offer, not after
  // the remainder of a tall menu. Coin/reroll confirmation stays at the root.
  placeConfirmation(selectedRow?.row??root);
  confirmBox.hidden=!confirmation;
  const text=taskConfirmation
   ?selectedRow?'Confirm you completed “'+selected.title+'”. Beehive records your task and unlocks '+taskBenefit+'. '+afterUnlock:'This task choice is no longer available. Cancel and choose another.'
   :rerollConfirmation?'Spend '+rerollCost+' coins for different task choices? No charge if no new eligible task is available.'
   :'Spend '+coinCost+' coins for '+coinBenefit+'? '+afterUnlock;
  if(confirmText.textContent!==text)confirmText.textContent=text;
  confirm.textContent=taskConfirmation?'Confirm task done':'Spend '+(rerollConfirmation?rerollCost:coinCost)+' coins';
  confirm.disabled=disabled||!canUnlock||(taskConfirmation?(!offerShown||!selected):rerollConfirmation?(!canReroll||!rerollAffordable):!coinAffordable);
  cancel.disabled=!!pending;
  // Scroll once on opening/changing a confirmation, not every game repaint,
  // busy-state update or retry. Defer focus if the game panel is still hidden.
  if(!confirmation){trigger=null;revealedKey=null;}
  else{
   const key=JSON.stringify([confirmation,taskConfirmation?selected?.slot:null,taskConfirmation?selected?.title:null]);
   if(key!==revealedKey){
    if((!trigger||confirmation==='coins')&&doc.activeElement?.tagName==='BUTTON'&&doc.activeElement!==confirm&&doc.activeElement!==cancel)trigger=doc.activeElement;
    if(focusAndReveal(confirmBox))revealedKey=key;
   }
  }
 }
 clear();
 return {clear,paint};
}
