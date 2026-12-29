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
export function createPlayTaskExchangeUI({root,prefix,onTask,onCancel,onConfirm}){
 const doc=root.ownerDocument;
 function node(tag,suffix,text='',className=''){
  const n=doc.createElement(tag);n.id=prefix+'-'+suffix;n.textContent=text;
  if(className)n.className=className;
  if(tag==='button')n.type='button';
  return n;
 }
 const offerBox=node('div','task-offer','','play-task-offer');
 const caption=node('small','task-caption','','muted'),title=node('strong','task-title'),taskButton=node('button','task-unlock','I did it · unlock');
 offerBox.append(caption,title,taskButton);
 const confirmBox=node('div','confirm','','play-task-confirm'),confirmText=node('p','confirm-text'),
  cancel=node('button','confirm-cancel','Cancel'),confirm=node('button','confirm-buy','Spend coins');
 confirmBox.append(confirmText,cancel,confirm);root.replaceChildren(offerBox,confirmBox);
 taskButton.onclick=()=>{if(!taskButton.disabled&&!offerBox.hidden)onTask();};
 cancel.onclick=()=>{if(!confirmBox.hidden)onCancel();};
 confirm.onclick=()=>{if(!confirm.disabled&&!confirmBox.hidden)onConfirm();};
 function clear(){
  offerBox.hidden=true;taskButton.disabled=true;caption.textContent='';title.textContent='';
  confirmBox.hidden=true;confirm.disabled=true;confirmText.textContent='';
 }
 function paint({offer,captionText,canUnlock,disabled,confirmation,coinCost,coinAffordable,coinBenefit,taskBenefit,afterUnlock}){
  const offerShown=!!offer&&canUnlock,taskConfirmation=confirmation==='task';
  offerBox.hidden=!offerShown;
  caption.textContent=captionText+' · '+(offer?.difficulty==='medium'?'Medium':'Tiny')+' task';
  title.textContent=offer?.title??'';
  taskButton.disabled=!offerShown||disabled;
  confirmBox.hidden=!confirmation;
  confirmText.textContent=taskConfirmation
   ?'Confirm you completed “'+(offer?.title??'')+'”. Beehive records your task and unlocks '+taskBenefit+'. '+afterUnlock
   :'Spend '+coinCost+' coins for '+coinBenefit+'? '+afterUnlock;
  confirm.textContent=taskConfirmation?'Confirm task done':'Spend '+coinCost+' coins';
  confirm.disabled=disabled||!canUnlock||(taskConfirmation?!offerShown:!coinAffordable);
 }
 clear();
 return {clear,paint};
}
