import {paintPicture,paintFrontier,paintInk,paintNeedsContrast,nearestPaintTarget} from './pixel-paint.js?v=20261231-correspondence1';
import {createPicturePoolRefill} from './picture-grid.js?v=20261231-correspondence1';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20261231-correspondence1';
import {playTaskLocation} from './play-task-location.js';

export function createPixelPaintUI({el,request,requestRefill,taskLocation=()=> 'Florence',storage=localStorage}){
 const board=el('pp-board'),doc=board.ownerDocument;
 let owner=null,epoch=0,receipt=null,picture=null,cells=[],selected=null,busy=false,large=false,
  confirmation=null,selectedSlot=null,message='',failed=false,reroll=null,drag=null,suppressClickEl=null,suppressClickUntil=0;
 const refill=createPicturePoolRefill({request:requestRefill});
 const key=()=> 'beehive.pixel-paint.reroll.'+owner;
 const exchange=createPlayTaskExchangeUI({root:el('pp-exchange'),prefix:'pp',
  onTask:slot=>{if(!busy&&receipt?.pending_id){selectedSlot=slot;confirmation='task';paint();}},
  onReroll:()=>{if(!busy&&receipt?.pending_id){confirmation='reroll';selectedSlot=null;paint();}},
  onCancel:()=>{confirmation=null;selectedSlot=null;paint();},
  onConfirm:()=>{
   if(busy||!receipt?.pending_id||!receipt.stuck)return;
   if(confirmation==='task')void sync('task',{slot:selectedSlot});
   else if(confirmation==='coins')void sync('buy',{cost:receipt.coin_cost});
   else if(confirmation==='reroll'){
    if(!reroll||reroll.pending!==receipt.pending_id||reroll.version!==receipt.menu_version){
     reroll={pending:receipt.pending_id,version:receipt.menu_version,id:crypto.randomUUID()};
     try{storage.setItem(key(),JSON.stringify(reroll));}catch{}
    }
    void sync('reroll',{cost:receipt.reroll_cost,rerollId:reroll.id});
   }
  }
 });
 const items=()=>receipt?[...receipt.columns?.map(c=>c[0]).filter(Boolean)??[],...receipt.tray??[],...receipt.overflow??[]]:[];
 const chosen=()=>items().find(b=>b.id===selected);
 const supplyHead=id=>receipt?.columns?.some(c=>c[0]?.id===id);
 const partnerOf=p=>p?.partner?items().find(b=>b.id===p.partner&&supplyHead(b.id)):null;
 const selectable=p=>!!p&&(!p.partner||!!partnerOf(p));
 const picked=()=>{const p=chosen();return p?(p.partner?[p,partnerOf(p)].filter(Boolean):[p]):[];};
 function clearDrag(){if(drag?.ghost)drag.ghost.remove();drag=null;}
 function pourAt(i){
  const p=chosen();
  if(busy||!selectable(p)||receipt?.stuck||receipt?.solved)return;
  if(p.partner){void move('pour',{bucket:p.id,target:i+1});return;}
  const target=nearestPaintTarget(receipt.filled,picture.size,picture.colors,p.color,i);
  if(target<0){message='No accessible square matches this paint yet. Try another bucket or move it to the tray.';paint();return;}
  void move('pour',{bucket:p.id,target:target+1});
 }
 function refreshMatches(){
  const p=chosen(),colors=new Set(picked().map(b=>b.color));
  board.dataset.selected=String(!!p);
  cells.forEach((b,i)=>{b.dataset.match=String(colors.has(picture.colors[i])&&paintFrontier(receipt.filled,picture.size,i));b.disabled=busy||receipt.solved||!!receipt.stuck||(!p&&(receipt.filled[i]||!paintFrontier(receipt.filled,picture.size,i)));});
  for(const n of doc.querySelectorAll('#play-pixel-paint button.pp-bucket[data-bucket]'))n.setAttribute('aria-pressed',String(picked().some(v=>String(v.id)===n.dataset.bucket)));
 }
 function startDrag(e,p,n){
  if(e.button!==0||!e.isPrimary||busy||!selectable(p)||receipt.solved||receipt.stuck)return;
  drag={id:e.pointerId,p,node:n,startX:e.clientX,startY:e.clientY,active:false,ghost:null};
  n.setPointerCapture(e.pointerId);
 }
 function updateDrag(e){
  if(!drag||drag.id!==e.pointerId)return;
  if(!drag.active&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>7){
   drag.active=true;selected=drag.p.id;message='';refreshMatches();
   const ghost=doc.createElement('div');ghost.className='pp-drag-ghost';
   for(const b of picked()){const sw=doc.createElement('span');sw.style.background=picture.palette[b.color];sw.style.color=paintInk(picture.palette[b.color]);sw.textContent=String(b.amount);ghost.append(sw);}
   doc.body.append(ghost);drag.ghost=ghost;
  }
  if(drag.active){e.preventDefault();drag.ghost.style.transform='translate('+e.clientX+'px,'+e.clientY+'px) translate(-50%,-110%)';}
 }
 function endDrag(e,cancel=false){
  if(!drag||drag.id!==e.pointerId)return;
  const was=drag.active,node=drag.node;clearDrag();if(!was)return;
  suppressClickEl=node;suppressClickUntil=Date.now()+450;
  if(cancel){selected=null;paint();return;}
  e.preventDefault();
  const rect=board.getBoundingClientRect(),hit=doc.elementFromPoint(e.clientX,e.clientY),p=chosen();
  if(hit&&board.contains(hit)){
   const x=Math.max(0,Math.min(picture.size-1,Math.floor((e.clientX-rect.left)*picture.size/rect.width)));
   const y=Math.max(0,Math.min(picture.height-1,Math.floor((e.clientY-rect.top)*picture.height/rect.height)));
   pourAt(y*picture.size+x);
  }else if(hit&&el('pp-tray').contains(hit)&&p&&supplyHead(p.id))void move('park',{bucket:p.id});
  else paint();
 }
 function drawLinks(){
  const supply=el('pp-supply');supply.querySelector('.pp-links')?.remove();
  const rect=supply.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('pp-links');svg.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);svg.setAttribute('aria-hidden','true');
  const nodes=[...supply.querySelectorAll('[data-link]')],groups=new Map();
  for(const n of nodes){const key=n.dataset.link;const set=groups.get(key)||[];set.push(n);groups.set(key,set);}
  for(const set of groups.values())if(set.length===2){
   const a=set[0].getBoundingClientRect(),b=set[1].getBoundingClientRect(),line=doc.createElementNS(svg.namespaceURI,'line');
   line.setAttribute('x1',String(a.left+a.width/2-rect.left));line.setAttribute('y1',String(a.top+a.height/2-rect.top));line.setAttribute('x2',String(b.left+b.width/2-rect.left));line.setAttribute('y2',String(b.top+b.height/2-rect.top));svg.append(line);
  }
  supply.prepend(svg);
 }
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>drawLinks()).observe(el('pp-supply'));
 function setOwner(who){
  if(owner===who)return;
  clearDrag();owner=who;epoch++;refill.reset();receipt=null;picture=null;cells=[];selected=null;busy=false;large=false;
  confirmation=null;selectedSlot=null;message='';failed=false;reroll=null;board.replaceChildren();exchange.clear();paint();
  if(who&&!el('play-pixel-paint').classList.contains('hidden'))void open();
 }
 function createBoard(){
  board.replaceChildren();cells=[];
  if(!picture)return;
  board.style.setProperty('--pp-size',picture.size);board.style.setProperty('--pp-height',picture.height);
  for(let i=0;i<picture.colors.length;i++){
   const b=doc.createElement('button');b.type='button';b.className='pp-cell';b.dataset.cell=String(i);
   const pigment=picture.palette[picture.colors[i]];
   b.style.setProperty('--pp-paint',pigment);b.dataset.lowContrast=String(paintNeedsContrast(pigment));b.style.setProperty('--pp-art',picture.palette[picture.artColors[i]]);b.tabIndex=i===picture.colors.length-1?0:-1;
   b.onclick=()=>pourAt(i);
   b.onkeydown=e=>{
    const w=picture.size,x=i%w,y=Math.floor(i/w);
    const j=e.key==='ArrowLeft'&&x?i-1:e.key==='ArrowRight'&&x<w-1?i+1:e.key==='ArrowUp'&&y?i-w:e.key==='ArrowDown'&&y<picture.height-1?i+w:i;
    if(j!==i&&!cells[j].disabled){e.preventDefault();cells[i].tabIndex=-1;cells[j].tabIndex=0;cells[j].focus();}
   };
   cells.push(b);board.append(b);
  }
 }
 function paintBucket(p,active,kind){
  const n=doc.createElement(active?'button':'div');n.className='pp-bucket';
  if(p?.masked){n.classList.add('pp-masked');n.textContent='▤ '+p.count;n.setAttribute('aria-label',p.count+' hidden paint buckets');return n;}
  if(!p){n.classList.add('pp-empty');n.setAttribute('aria-hidden','true');return n;}
  const hex=picture.palette[p.color];
  n.style.setProperty('--pp-ink',paintInk(hex));n.style.setProperty('--pp-paint',hex);
  n.textContent=String(p.amount);n.dataset.bucket=String(p.id);
  if(p.link){n.dataset.link=String(p.link);const label=doc.createElement('span');label.className='pp-link-mark';label.textContent='↔'+p.link;n.append(label);}
  const locked=!!p.partner&&!selectable(p);
  n.setAttribute('aria-label',kind+' paint '+(p.color+1)+', '+p.amount+' pixels'+(p.link?', linked pair '+p.link+(locked?', partner buried':' ready'):''));
  if(active){
   n.type='button';n.disabled=busy||receipt.solved||!!receipt.stuck;n.dataset.locked=String(locked);n.setAttribute('aria-disabled',String(n.disabled||locked));n.setAttribute('aria-pressed',String(picked().some(b=>b.id===p.id)));
   n.onclick=()=>{if((n===suppressClickEl&&Date.now()<suppressClickUntil)||n.disabled)return;if(locked){message='Unbury the linked partner first.';paint();return;}selected=picked().some(b=>b.id===p.id)?null:p.id;message='';paint();};
   n.onpointerdown=e=>startDrag(e,p,n);n.onpointermove=updateDrag;n.onpointerup=e=>endDrag(e);n.onpointercancel=e=>endDrag(e,true);
   n.onlostpointercapture=e=>{if(drag?.id===e.pointerId)endDrag(e,true);};
  }
  return n;
 }
 function paint(){
  const p=chosen();
  el('pp-area').hidden=!picture;
  el('pp-balance').textContent=receipt?receipt.balance+' 🪙':'';
  el('pp-new').hidden=!!picture&&!receipt?.solved;el('pp-new').disabled=busy||!owner;
  el('pp-new').textContent=picture?'Next picture · free':'Start picture · free';
  el('pp-size').disabled=busy||!!picture&&!receipt?.solved;
  el('pp-progress').textContent=picture?(receipt.solved?'Picture complete! '+picture.title:receipt.filled.filter(Boolean).length+' / '+receipt.filled.length+' pixels colored'):'';
  el('pp-seen').textContent=receipt?.catalog_count?receipt.seen_count+' / '+receipt.catalog_count+' pictures visited'+(receipt.seen_count>=receipt.catalog_count?' · Gathering more…':''):'';
  el('pp-status').textContent=busy?'Working…':message;
  el('pp-sync').hidden=!failed;el('pp-sync').disabled=busy;
  el('pp-restart').disabled=!picture||busy||receipt.solved||(!receipt.filled.some(Boolean)&&!receipt.tray.length&&!receipt.stuck);
  el('pp-restart').hidden=!picture||receipt.solved;
  el('pp-zoom').textContent=large?'Fit picture':'Larger pixels';el('pp-zoom').setAttribute('aria-pressed',String(large));
  board.dataset.large=String(large);board.dataset.selected=String(!!p);board.dataset.solved=String(!!receipt?.solved);
  if(!picture){el('pp-rescue').hidden=true;exchange.clear();return;}
  const matchColors=new Set(picked().map(b=>b.color));
  for(let i=0;i<cells.length;i++){
   const b=cells[i],filled=receipt.filled[i],available=paintFrontier(receipt.filled,picture.size,i);
   b.dataset.state=filled?'filled':available?'open':'locked';b.dataset.match=String(available&&matchColors.has(picture.colors[i]));
   b.disabled=busy||receipt.solved||!!receipt.stuck||(!p&&(filled||!available));
   b.setAttribute('aria-label','Row '+(Math.floor(i/picture.size)+1)+', column '+(i%picture.size+1)+', color '+(picture.colors[i]+1)+', '+b.dataset.state);
  }
  if(!cells.some(b=>b.tabIndex===0&&!b.disabled)){cells.forEach(b=>b.tabIndex=-1);const first=cells.find(b=>!b.disabled);if(first)first.tabIndex=0;}
  const tray=el('pp-tray');tray.replaceChildren(...Array.from({length:5},(_,i)=>paintBucket(receipt.tray[i],true,'Tray')));
  const overflow=el('pp-overflow');overflow.hidden=!receipt.overflow.length;
  overflow.replaceChildren(...receipt.overflow.map(b=>paintBucket(b,true,'Temporary')));
  const supply=el('pp-supply');supply.replaceChildren();
  receipt.columns.forEach(column=>{
   const div=doc.createElement('div');div.className='pp-column';
   div.append(...Array.from({length:3},(_,i)=>paintBucket(column[i],i===0,'Supply')));
   supply.append(div);
  });
  drawLinks();
  el('pp-selection').textContent=p?(p.partner?'Linked pair · drag or tap near either matching color.':'Selected '+p.amount+' pixels · drag or tap near a matching outline.'):'Drag a paint bucket to the picture, or tap to select it.';
  const canPark=selectable(p)&&receipt.columns.some(c=>c[0]?.id===p.id)&&!busy&&!receipt.stuck&&!receipt.solved;
  el('pp-park').disabled=!canPark;
  el('pp-rescue').hidden=!receipt.stuck;
  el('pp-overflow-pending').replaceChildren(...(receipt.stuck?[receipt.stuck,...(receipt.stuck.additional??[])].map(b=>paintBucket(b,false,'Waiting')):[]));
  el('pp-rescue-prepare').hidden=!!receipt.pending_id;el('pp-rescue-prepare').disabled=busy;
  el('pp-coins').hidden=!receipt.pending_id;el('pp-coins').disabled=busy||receipt.balance<receipt.coin_cost;
  el('pp-coins').textContent='Rescue · '+receipt.coin_cost+' 🪙';
  if(receipt.pending_id&&receipt.stuck){
   exchange.paint({offers:playTaskOffers(receipt.task_offers,3),selectedSlot,captionText:'Do any one of these tasks',
    canUnlock:true,disabled:busy,pending:busy,confirmation,coinCost:receipt.coin_cost,coinAffordable:receipt.balance>=receipt.coin_cost,
    canReroll:true,rerollCost:receipt.reroll_cost,rerollAffordable:receipt.balance>=receipt.reroll_cost,
    taskBenefit:'a temporary overflow slot',coinBenefit:'a temporary overflow slot',afterUnlock:'The slot disappears when its paint is used.'});
  }else exchange.clear();
 }
 async function sync(action,{bucket=null,target=null,slot=null,cost=null,rerollId=null}={}){
  if(!owner||busy)return false;
  const token=epoch,active=owner,old=receipt;busy=true;failed=false;message='';paint();
  try{
   const data=await request({owner:active,action,instance:old?.instance_id??null,version:old?.version??0,size:el('pp-size').value==='16'?16:32,
    bucket,target,location:action==='prepare'?playTaskLocation(taskLocation()):null,slot,cost,menuVersion:old?.menu_version??0,rerollId});
   if(token!==epoch||owner!==active)return false;
   if(!data||!Number.isInteger(data.version)||!Number.isFinite(data.balance)||!Number.isInteger(data.coin_cost))throw Error('Invalid paint receipt');
   if(data.instance_id){
    if(!picture||old?.instance_id!==data.instance_id||action==='restart'||picture.size!==data.width||picture.colors.length!==data.filled?.length){
     picture=paintPicture(data.picture_grid,data.width,data.colors??null,data.art_colors??null);createBoard();selected=null;
    }
    if(!Array.isArray(data.filled)||data.filled.length!==picture.colors.length||data.filled.some(f=>typeof f!=='boolean')||
     !Array.isArray(data.columns)||data.columns.length!==4||!Array.isArray(data.tray)||data.tray.length>5||!Array.isArray(data.overflow))throw Error('Invalid paint state');
   }else{picture=null;cells=[];board.replaceChildren();}
   if(old?.pending_id!==data.pending_id||old?.menu_version!==data.menu_version){confirmation=null;selectedSlot=null;}
   receipt=data;
   if(!selectable(chosen())||action==='park'||action==='restart'||data.stuck)selected=null;
   if(action==='restart')message='Picture restarted · no charge.';
   if(data.awarded)message='Picture complete · +1 coin!';
   if(data.charged||data.task_redeemed)message='Temporary paint space unlocked.';
   if(data.reroll_charged)message='Fresh choices · 10 coins spent.';
   if(data.pending_id){
    try{const saved=JSON.parse(storage.getItem(key()));if(saved?.pending===data.pending_id&&saved.version===data.menu_version)reroll=saved;}catch{}
   }
   return true;
  }catch(err){if(token===epoch){message=err?.message||'Could not connect. Try again.';failed=true;}return false;}
  finally{if(token===epoch){busy=false;paint();refill.consider({owner,game:'pixel-paint',instance:receipt?.instance_id,visited:receipt?.seen_count,total:receipt?.catalog_count});}}
 }
 async function move(action,params){const ok=await sync(action,params);if(ok&&receipt?.stuck&&!receipt.pending_id)void sync('prepare');}
 el('pp-new').onclick=()=>void sync('new');
 el('pp-park').onclick=()=>{const p=chosen();if(selectable(p))void move('park',{bucket:p.id});};
 el('pp-restart').onclick=()=>{if(!busy&&picture&&!receipt.solved&&globalThis.confirm('Restart this picture for free? Your current paint progress will be lost.'))void sync('restart');};
 el('pp-zoom').onclick=()=>{large=!large;paint();};
 el('pp-rescue-prepare').onclick=()=>void sync('prepare');
 el('pp-coins').onclick=()=>{if(!busy&&receipt?.pending_id){confirmation='coins';selectedSlot=null;paint();}};
 el('pp-sync').onclick=()=>void open();
 async function open(){if(!owner||busy)return;const ok=await sync('status');if(ok&&receipt?.stuck&&!receipt.pending_id)void sync('prepare');}
 paint();
 return {open,setOwner};
}
