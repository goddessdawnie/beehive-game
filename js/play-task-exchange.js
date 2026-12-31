// Shared presentation only. Authoritative offers, prices and unlock receipts
// belong to each game's server adapter, never to the cached browser state.
export function playTaskOffers(list,limit=16){
 if(!Array.isArray(list))return [];
 const seen=new Set(),offers=[];
 for(const o of list){
  if(!o||!Number.isInteger(o.slot)||o.slot<1||o.slot>limit||seen.has(o.slot)||
    typeof o.title!=='string'||!o.title.trim()||!['tiny','medium'].includes(o.difficulty))continue;
  seen.add(o.slot);offers.push({slot:o.slot,title:o.title,difficulty:o.difficulty});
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
 reroll.onclick=()=>{if(!reroll.disabled&&!reroll.hidden)onReroll?.();};
 const confirmBox=node('div','confirm','','play-task-confirm'),confirmText=node('p','confirm-text'),
  cancel=node('button','confirm-cancel','Cancel'),confirm=node('button','confirm-buy','Spend coins');
 confirmBox.append(confirmText,cancel,confirm);root.replaceChildren(offerBox,reroll,confirmBox);
 let rows=[],signature='';
 function renderOffers(offers){
  const key=JSON.stringify(offers);
  if(signature===key)return;
  signature=key;
  rows=offers.map((o,i)=>{
   const suffix=i===0?'':'-slot-'+o.slot;
   const row=node('div','task-choice'+suffix,'','play-task-choice'),title=node('strong','task-title'+suffix,o.title);
   const size=node('small','task-size'+suffix,o.difficulty==='medium'?'Medium task':'Tiny task','muted');
   const button=node('button','task-unlock'+suffix,'I did it · unlock');
   button.dataset.offerSlot=String(o.slot);
   button.setAttribute('aria-label','I completed '+o.title+' · unlock');
   button.onclick=()=>{if(!button.disabled&&!offerBox.hidden)onTask(o.slot);};
   row.append(size,title,button);
   return {row,button};
  });
  list.replaceChildren(...rows.map(r=>r.row));
 }
 cancel.onclick=()=>{if(!confirmBox.hidden)onCancel();};
 confirm.onclick=()=>{if(!confirm.disabled&&!confirmBox.hidden)onConfirm();};
 function clear(){
  offerBox.hidden=true;renderOffers([]);caption.textContent='';reroll.hidden=true;reroll.disabled=true;
  confirmBox.hidden=true;confirm.disabled=true;confirmText.textContent='';
 }
 function paint({offer,offers,selectedSlot,captionText,canUnlock,disabled,confirmation,coinCost,coinAffordable,coinBenefit,taskBenefit,afterUnlock,canReroll=false,rerollCost=10,rerollAffordable=false}){
  // The original single-offer adapter remains supported. New adapters send
  // a choice list and the authoritative selected slot to confirmation.
  const choices=playTaskOffers(offers??(offer?[offer]:[]));
  const selected=choices.find(o=>o.slot===selectedSlot)??(choices.length===1&&!offers?choices[0]:null);
  const offerShown=choices.length>0&&canUnlock,taskConfirmation=confirmation==='task',rerollConfirmation=confirmation==='reroll';
  offerBox.hidden=!offerShown;
  caption.textContent=captionText+(choices.length>1?' · choose one task':'');
  renderOffers(choices);
  for(const {button} of rows)button.disabled=!offerShown||disabled||!!confirmation;
  reroll.hidden=!onReroll||!canReroll||!canUnlock;
  reroll.disabled=disabled||!!confirmation||!rerollAffordable;reroll.textContent='Reroll tasks · '+rerollCost+' 🪙';
  confirmBox.hidden=!confirmation;
  confirmText.textContent=taskConfirmation
   ?'Confirm you completed “'+(selected?.title??'')+'”. Beehive records your task and unlocks '+taskBenefit+'. '+afterUnlock
   :rerollConfirmation?'Spend '+rerollCost+' coins for different task choices? No charge if no new eligible task is available.'
   :'Spend '+coinCost+' coins for '+coinBenefit+'? '+afterUnlock;
  confirm.textContent=taskConfirmation?'Confirm task done':'Spend '+(rerollConfirmation?rerollCost:coinCost)+' coins';
  confirm.disabled=disabled||!canUnlock||(taskConfirmation?(!offerShown||!selected):rerollConfirmation?(!canReroll||!rerollAffordable):!coinAffordable);
 }
 clear();
 return {clear,paint};
}
