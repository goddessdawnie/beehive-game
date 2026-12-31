import {paintPicture,paintFrontier,paintInk,nearestPaintTarget} from './pixel-paint.js?v=20261231-pixel-paint2';
import {createPicturePoolRefill} from './picture-grid.js?v=20261231-pixel-paint2';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20261231-pixel-paint2';
import {playTaskLocation} from './play-task-location.js';

export function createPixelPaintUI({el,request,requestRefill,taskLocation=()=> 'Florence',storage=localStorage}){
 const board=el('pp-board'),doc=board.ownerDocument;
 let owner=null,epoch=0,receipt=null,picture=null,cells=[],selected=null,busy=false,large=false,
  confirmation=null,selectedSlot=null,message='',failed=false,reroll=null;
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
 function setOwner(who){
  if(owner===who)return;
  owner=who;epoch++;refill.reset();receipt=null;picture=null;cells=[];selected=null;busy=false;large=false;
  confirmation=null;selectedSlot=null;message='';failed=false;reroll=null;board.replaceChildren();exchange.clear();paint();
  if(who&&!el('play-pixel-paint').classList.contains('hidden'))void open();
 }
 function createBoard(){
  board.replaceChildren();cells=[];
  if(!picture)return;
  board.style.setProperty('--pp-size',picture.size);
  for(let i=0;i<picture.colors.length;i++){
   const b=doc.createElement('button');b.type='button';b.className='pp-cell';b.dataset.cell=String(i);
   b.style.setProperty('--pp-paint',picture.palette[picture.colors[i]]);b.tabIndex=i===picture.colors.length-1?0:-1;
   b.onclick=()=>{
    const p=chosen();
    if(busy||!p||receipt?.stuck||receipt?.solved)return;
    const target=nearestPaintTarget(receipt.filled,picture.size,picture.colors,p.color,i);
    if(target<0){
     message='No accessible square matches this paint yet. Try another bucket or move it to the tray.';paint();return;
    }
    void move('pour',{bucket:p.id,target:target+1});
   };
   b.onkeydown=e=>{
    const w=picture.size,x=i%w,y=Math.floor(i/w);
    const j=e.key==='ArrowLeft'&&x?i-1:e.key==='ArrowRight'&&x<w-1?i+1:e.key==='ArrowUp'&&y?i-w:e.key==='ArrowDown'&&y<w-1?i+w:i;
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
  n.setAttribute('aria-label',kind+' paint '+(p.color+1)+', '+p.amount+' pixels');
  if(active){
   n.type='button';n.disabled=busy||receipt.solved||!!receipt.stuck;n.setAttribute('aria-pressed',String(selected===p.id));
   n.onclick=()=>{if(!n.disabled){selected=selected===p.id?null:p.id;message='';paint();}};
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
  board.dataset.large=String(large);board.dataset.selected=String(!!p);
  if(!picture){el('pp-rescue').hidden=true;exchange.clear();return;}
  for(let i=0;i<cells.length;i++){
   const b=cells[i],filled=receipt.filled[i],available=paintFrontier(receipt.filled,picture.size,i);
   b.dataset.state=filled?'filled':available?'open':'locked';b.dataset.match=String(!!p&&available&&picture.colors[i]===p.color);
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
  el('pp-selection').textContent=p?'Selected '+p.amount+' pixels · tap near a matching outline.':'Select a paint bucket, then a matching outlined square.';
  const canPark=!!p&&receipt.columns.some(c=>c[0]?.id===p.id)&&!busy&&!receipt.stuck&&!receipt.solved;
  el('pp-park').disabled=!canPark;
  el('pp-rescue').hidden=!receipt.stuck;
  el('pp-overflow-pending').replaceChildren(...(receipt.stuck?[paintBucket(receipt.stuck,false,'Waiting')]:[]));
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
    if(!picture||old?.instance_id!==data.instance_id){
     picture=paintPicture(data.picture_grid,data.width);createBoard();selected=null;
    }
    if(!Array.isArray(data.filled)||data.filled.length!==picture.colors.length||data.filled.some(f=>typeof f!=='boolean')||
     !Array.isArray(data.columns)||data.columns.length!==4||!Array.isArray(data.tray)||data.tray.length>5||!Array.isArray(data.overflow))throw Error('Invalid paint state');
   }else{picture=null;cells=[];board.replaceChildren();}
   if(old?.pending_id!==data.pending_id||old?.menu_version!==data.menu_version){confirmation=null;selectedSlot=null;}
   receipt=data;
   if(!chosen()||action==='park'||action==='restart'||data.stuck)selected=null;
   if(action==='restart')message='Picture restarted. Same supply, no charge.';
   if(data.awarded)message='Picture complete · +1 coin!';
   if(data.charged||data.task_redeemed)message='Temporary slot unlocked.';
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
 el('pp-park').onclick=()=>{const p=chosen();if(p)void move('park',{bucket:p.id});};
 el('pp-restart').onclick=()=>{if(!busy&&picture&&!receipt.solved&&globalThis.confirm('Restart this picture for free? Your current paint progress will be lost.'))void sync('restart');};
 el('pp-zoom').onclick=()=>{large=!large;paint();};
 el('pp-rescue-prepare').onclick=()=>void sync('prepare');
 el('pp-coins').onclick=()=>{if(!busy&&receipt?.pending_id){confirmation='coins';selectedSlot=null;paint();}};
 el('pp-sync').onclick=()=>void open();
 async function open(){if(!owner||busy)return;const ok=await sync('status');if(ok&&receipt?.stuck&&!receipt.pending_id)void sync('prepare');}
 paint();
 return {open,setOwner};
}
