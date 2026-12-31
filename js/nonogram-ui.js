import {loadPictureGrids,PICTURE_GRID_CATEGORIES,validatePictureGrid,createPicturePoolRefill} from './picture-grid.js?v=20261231-picture-refill1';
import {nonogramPuzzle,nonogramMarkColor,validMarks,proofFor,nonogramSolved,setMark,strokeValue,strokeCells,nonogramClueProgress,autoCrossNonogram,restoreAssistedNonogram} from './nonogram.js?v=20261231-picture-refill1';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20261231-picture-refill1';
import {playTaskLocation} from './play-task-location.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createNonogramUI({el,request,requestRefill,taskLocation=()=> 'Florence',storage=localStorage,loadGrids=loadPictureGrids}){
 const grid=el('nonogram-board'), doc=grid.ownerDocument;
 let owner=null,generation=0,receipt=null,puzzle=null,marks='',baseline='',history=[],mode=1,large=false,
  busy=false,opened=false,menu=false,confirmation=null,selectedSlot=null,nodes=[],rowClueNodes=[],columnClueNodes=[],stroke=null,
  message='',warning='',rerollRequest=null,syncFailed=false;
 const cache=new Map();
 const refill=createPicturePoolRefill({request:requestRefill});
 const maybeRefill=()=>refill.consider({owner,game:'nonogram',instance:receipt?.instance_id,visited:receipt?.seen_count,total:receipt?.catalog_count});
 const key=()=> 'beehive.nonogram.v1.'+owner;
 const exchange=createPlayTaskExchangeUI({root:el('nonogram-exchange'),prefix:'nonogram',
  onTask:slot=>{if(!busy&&receipt?.pending_id){selectedSlot=slot;confirmation='task';paint();}},
  onReroll:()=>{if(!busy&&receipt?.pending_id){confirmation='reroll';selectedSlot=null;paint();}},
  onCancel:()=>{confirmation=null;selectedSlot=null;paint();},
  onConfirm:()=>{
   if(busy||!menu||!receipt?.pending_id)return;
   if(confirmation==='task')void sync('task',{instance:receipt.pending_id,slot:selectedSlot});
   else if(confirmation==='reroll'){
    if(!rerollRequest||rerollRequest.pending!==receipt.pending_id||rerollRequest.version!==receipt.menu_version){
     rerollRequest={pending:receipt.pending_id,version:receipt.menu_version,id:crypto.randomUUID()};save();
    }
    void sync('reroll',{instance:receipt.pending_id,cost:receipt.reroll_cost,rerollId:rerollRequest.id});
   }else if(confirmation==='coins')void sync('buy',{instance:receipt.pending_id,cost:receipt.coin_cost});
  }
 });
 function loadSave(){
  try{return JSON.parse(storage.getItem(key()));}catch{warning='Local progress could not be read.';return null;}
 }
 function save(){
  if(!owner||!puzzle||!receipt?.instance_id)return;
  try{storage.setItem(key(),JSON.stringify({instance:receipt.instance_id,marks,history,mode,large,rerollRequest}));warning='';}
  catch{warning='Progress could not be saved on this device.';}
 }
 function setOwner(who){
  if(owner===who)return;
  generation++;refill.reset();owner=who;receipt=null;puzzle=null;marks='';baseline='';history=[];mode=1;large=false;
  busy=false;opened=false;menu=false;confirmation=null;selectedSlot=null;nodes=[];rowClueNodes=[];columnClueNodes=[];stroke=null;
  message='';warning='';rerollRequest=null;syncFailed=false;grid.replaceChildren();exchange.clear();paint();
  if(who&&!el('play-nonogram').classList.contains('hidden'))void open();
 }
 async function getPuzzle(data){
  const cat=data.category;
  if(!UUID.test(data.instance_id)||!PICTURE_GRID_CATEGORIES.includes(cat)||typeof data.picture_id!=='string')throw Error('Invalid picture receipt');
  if(data.picture_grid){
   const g=validatePictureGrid(data.picture_grid);
   if(g.id!==data.picture_id||g.category!==cat||g.width!==16||g.height!==16||g.binaryNonogram!=='solved')throw Error('Invalid stored picture');
   return nonogramPuzzle(g);
  }
  if(!cache.has(cat))cache.set(cat,loadGrids({categories:[cat]}).catch(e=>{cache.delete(cat);throw e;}));
  const chosen=(await cache.get(cat)).find(g=>g.id===data.picture_id);
  if(!chosen||chosen.width!==16||chosen.height!==16||chosen.binaryNonogram!=='solved')throw Error('Picture data unavailable; try refreshing.');
  return nonogramPuzzle(chosen);
 }
 function createBoard(){
  grid.replaceChildren();nodes=[];rowClueNodes=[];columnClueNodes=[];
  if(!puzzle)return;
  const maxRows=Math.max(1,...puzzle.clues.rows.map(a=>a.length)),maxCols=Math.max(1,...puzzle.clues.columns.map(a=>a.length));
  grid.style.setProperty('--ng-width',puzzle.width);
  grid.style.setProperty('--ng-left',maxRows);
  grid.style.setProperty('--ng-top',maxCols);
  grid.style.gridTemplateColumns='repeat('+maxRows+',var(--ng-clue)) repeat('+puzzle.width+',var(--ng-cell))';
  grid.style.gridTemplateRows='repeat('+maxCols+',var(--ng-clue)) repeat('+puzzle.height+',var(--ng-cell))';
  function clue(v,row,col,edge,axis,line,run){
   const n=doc.createElement('span');n.className='ng-clue'+(edge?' ng-clue-edge':'');n.textContent=v===undefined?'':String(v);
   n.style.gridRow=String(row);n.style.gridColumn=String(col);n.setAttribute('aria-hidden','true');
   n.dataset.axis=axis;n.dataset.line=String(line);n.dataset.run=String(run);grid.append(n);return n;
  }
  puzzle.clues.columns.forEach((values,x)=>{
   const a=values.length?values:[0];
   columnClueNodes[x]=a.map((v,i)=>clue(v,maxCols-a.length+i+1,maxRows+x+1,i===a.length-1,'column',x,i));
  });
  puzzle.clues.rows.forEach((values,y)=>{
   const a=values.length?values:[0];
   rowClueNodes[y]=a.map((v,i)=>clue(v,maxCols+y+1,maxRows-a.length+i+1,i===a.length-1,'row',y,i));
  });
  for(let y=0;y<puzzle.height;y++)for(let x=0;x<puzzle.width;x++){
   const i=y*puzzle.width+x,b=doc.createElement('button');b.type='button';b.className='ng-cell';b.dataset.cell=String(i);
   b.style.gridRow=String(maxCols+y+1);b.style.gridColumn=String(maxRows+x+1);
   if((x+1)%5===0&&x!==puzzle.width-1)b.classList.add('ng-divider-right');
   if((y+1)%5===0&&y!==puzzle.height-1)b.classList.add('ng-divider-bottom');
   b.tabIndex=i===0?0:-1;
   b.onclick=e=>{if(e.detail===0)single(i);};
   b.onkeydown=e=>{
    let next;
    if(e.key==='ArrowLeft')next=x?i-1:i;
    else if(e.key==='ArrowRight')next=x<puzzle.width-1?i+1:i;
    else if(e.key==='ArrowUp')next=y?i-puzzle.width:i;
    else if(e.key==='ArrowDown')next=y<puzzle.height-1?i+puzzle.width:i;
    else return;
    e.preventDefault();nodes.forEach((n,j)=>n.tabIndex=j===next?0:-1);nodes[next]?.focus();
   };
   grid.append(b);nodes.push(b);
  }
 }
 function updateCells(indices=null){
  if(!puzzle)return;
  const finished=nonogramSolved(puzzle,marks)||receipt?.solved;
  grid.dataset.reveal=String(!!finished);
  const progress=nonogramClueProgress(puzzle,marks);
  // Keep the numerals full size and underline confirmed runs; cell labels
  // expose the same per-clue status to screen readers without relying on color.
  for(const [groups,lines] of [[rowClueNodes,progress.rows],[columnClueNodes,progress.columns]])
   groups.forEach((group,line)=>group.forEach((n,i)=>n.dataset.complete=String(lines[line].matches[i])));
  const clueLabel=(values,line)=>(values.length?values:[0]).map((n,i)=>n+(line.matches[i]?' confirmed':'')).join(', ');
  for(const i of indices??nodes.keys()){
   const b=nodes[i],v=Number(marks[i]),x=i%puzzle.width,y=Math.floor(i/puzzle.width);
   b.dataset.mark=String(v);b.textContent=finished?'':v===2?'×':'';
   b.disabled=!!finished||busy;
   const color=nonogramMarkColor(puzzle,i,v,finished);
   if(color)b.style.setProperty('--ng-color',color);
   else b.style.removeProperty('--ng-color');
   b.setAttribute('aria-label','Row '+(y+1)+' ('+clueLabel(puzzle.clues.rows[y],progress.rows[y])+'), column '+(x+1)+' ('+clueLabel(puzzle.clues.columns[x],progress.columns[x])+'): '+(finished?(puzzle.colors[i]?'filled':'empty'):['unknown','filled','crossed out'][v]));
  }
 }
 function paint(){
  const finished=!!(puzzle&&(receipt?.solved||nonogramSolved(puzzle,marks)));
  const pending=!!receipt?.pending_id,played=!!puzzle&&marks!==baseline;
  el('nonogram-playarea').hidden=!puzzle;
  el('nonogram-balance').textContent=receipt?receipt.balance+' 🪙 available':'';
  el('nonogram-new').disabled=!owner||busy||(!receipt&&opened)||finished&&!receipt?.solved;
  el('nonogram-new').textContent=!receipt?.instance_id?'Start first picture · free':pending?'Unlock next picture':finished?'Unlock next picture':'Unlock a different picture';
  el('nonogram-new').hidden=menu;
  el('nonogram-menu').hidden=!menu||!pending;
  el('nonogram-close-menu').disabled=busy;
  el('nonogram-coins').disabled=busy||receipt?.balance<receipt?.coin_cost||!pending;
  el('nonogram-coins').textContent='Unlock · '+(receipt?.coin_cost??'—')+' 🪙';
  el('nonogram-offer-empty').hidden=!!playTaskOffers(receipt?.task_offers,3).length;
  el('nonogram-replace-warning').textContent=!finished&&played?'Your current puzzle stays here unless you confirm another picture.':'A new picture, not a hint.';
  if(menu&&pending)exchange.paint({offers:playTaskOffers(receipt.task_offers,3),selectedSlot,
   captionText:'Do any one of these tasks',canUnlock:true,disabled:busy,pending:busy,confirmation,
   coinCost:receipt.coin_cost,coinAffordable:receipt.balance>=receipt.coin_cost,
   canReroll:true,rerollCost:receipt.reroll_cost,rerollAffordable:receipt.balance>=receipt.reroll_cost,
   taskBenefit:'the next picture',coinBenefit:'the next picture',
   afterUnlock:!finished&&played?'This replaces the current unfinished puzzle.':'Restarting the same picture is always free.'});
  else exchange.clear();
  el('nonogram-title').textContent=finished?puzzle.title:'';
  el('nonogram-title').hidden=!finished;
  el('nonogram-progress').textContent=puzzle?(finished?'Picture complete!':Array.from(marks).filter((m,i)=>m!=='0'&&m!==baseline[i]).length+' / '+marks.length+' cells marked'):'';
  el('nonogram-seen').textContent=receipt?.catalog_count?receipt.seen_count+' / '+receipt.catalog_count+' pictures visited'+(receipt.seen_count>=receipt.catalog_count?' · Gathering more pictures…':''):'';
  el('nonogram-reward').textContent=finished?(receipt?.solved?(message||'Picture revealed!'):'Picture revealed · reward sync pending'):'';
  el('nonogram-undo').disabled=!history.length||busy||finished;
  el('nonogram-restart').disabled=!puzzle||busy||finished||!played;
  el('nonogram-sync').hidden=!(finished&&!receipt?.solved)&&!!receipt&&!syncFailed;
  el('nonogram-sync').disabled=busy||!owner;
  el('nonogram-sync').textContent=finished?'Retry completion':'Retry connection';
  el('nonogram-status').textContent=busy?'Working…':message;
  el('nonogram-save').textContent=warning;
  grid.dataset.large=String(large);grid.dataset.mode=String(mode);
  for(const b of el('nonogram-modes').querySelectorAll('button[data-mode]')){
   b.setAttribute('aria-pressed',String(Number(b.dataset.mode)===mode));b.disabled=busy||finished;
  }
  el('nonogram-size').textContent=large?'Fit board':'Larger cells';
  el('nonogram-size').setAttribute('aria-pressed',String(large));
  updateCells();
 }
 async function sync(action,params={}){
  if(!owner||busy)return false;
  const activeOwner=owner,token=generation;
  busy=true;message='';paint();
  try{
   const data=await request({owner:activeOwner,action,instance:params.instance??null,
    location:action==='prepare'?playTaskLocation(taskLocation()):null,
    slot:params.slot??null,cost:params.cost??null,marks:params.marks??null,
    menuVersion:action==='task'||action==='reroll'?receipt?.menu_version??null:null,rerollId:params.rerollId??null});
   if(token!==generation||activeOwner!==owner)return false;
   if(!data||!Number.isInteger(data.coin_cost)||data.coin_cost<=0||!Number.isFinite(data.balance)||
     !Number.isInteger(data.menu_version)||data.menu_version<0||!Number.isInteger(data.reroll_cost)||data.reroll_cost<=0||
     (data.pending_id!==null&&!UUID.test(data.pending_id)))throw Error('Invalid server response');
   const changed=data.instance_id!==receipt?.instance_id;
   if(data.instance_id&&(!puzzle||changed)){
    const candidate=await getPuzzle(data);
    if(token!==generation||activeOwner!==owner)return false;
    const raw=loadSave(),restored=restoreAssistedNonogram(raw,data.instance_id,candidate);
    puzzle=candidate;marks=restored.marks;baseline=restored.baseline;history=restored.history;
    if(raw?.instance===data.instance_id){
     if([0,1,2,3].includes(raw.mode))mode=raw.mode;large=!!raw.large;
     if(raw.rerollRequest?.pending===data.pending_id&&raw.rerollRequest?.version===data.menu_version&&UUID.test(raw.rerollRequest?.id))rerollRequest=raw.rerollRequest;
    }
    createBoard();
   }else if(!data.instance_id){puzzle=null;marks='';baseline='';history=[];nodes=[];rowClueNodes=[];columnClueNodes=[];grid.replaceChildren();}
   if(receipt?.menu_version!==data.menu_version||receipt?.pending_id!==data.pending_id){confirmation=null;selectedSlot=null;}
   receipt=data;
   if(rerollRequest&&(rerollRequest.pending!==data.pending_id||rerollRequest.version!==data.menu_version))rerollRequest=null;
   if(data.solved&&puzzle){marks=puzzle.proof.replace(/0/g,'2');history=[];}
   if(action==='prepare')menu=!!data.pending_id;
   else if(action==='status')menu=!!data.pending_id&&(menu||changed);
   else if(action==='buy'||action==='task'){menu=false;confirmation=null;selectedSlot=null;message='New picture unlocked.';}
   if(action==='reroll'){menu=!!data.pending_id;confirmation=null;selectedSlot=null;message=data.reroll_charged?'Fresh choices · 10 coins spent.':'Task choices refreshed.';}
   if(action==='claim')message=data.awarded?'Picture complete · +1 coin!':'Picture complete · no repeat coin reward.';
   if(!data.pending_id){menu=false;confirmation=null;selectedSlot=null;}
   syncFailed=false;save();return true;
  }catch(err){if(token===generation){syncFailed=true;message=err?.message||'Could not connect. Try again.';}return false;}
  finally{if(token===generation){busy=false;paint();maybeRefill();}}
 }
 async function claim(){
  if(!puzzle||busy||receipt?.solved||!nonogramSolved(puzzle,marks))return;
  await sync('claim',{instance:receipt.instance_id,marks:proofFor(marks)});
 }
 function finish(){
  if(!stroke)return;
  const before=stroke.before;stroke=null;
  // Finish the entire gesture before applying deduced crosses. One undo
  // restores both the initiating move and every newly added automatic X.
  marks=autoCrossNonogram(puzzle,marks);
  if(before!==marks){history.push(before);history=history.slice(-100);save();}
  paint();void claim();
 }
 function single(i){
  if(!puzzle||busy||receipt?.solved||mode===3||nonogramSolved(puzzle,marks))return;
  stroke={before:marks,last:i,value:strokeValue(marks,i,mode)};
  marks=setMark(marks,i,stroke.value);finish();
 }
 function hit(target){
  const n=target?.closest?.('button.ng-cell');
  return n&&grid.contains(n)?Number(n.dataset.cell):null;
 }
 grid.addEventListener('pointerdown',event=>{
  if(!puzzle||busy||receipt?.solved||mode===3||nonogramSolved(puzzle,marks)||event.button!==0||stroke)return;
  const index=hit(event.target);if(index===null)return;
  event.preventDefault();stroke={before:marks,last:index,value:strokeValue(marks,index,mode),pointer:event.pointerId};
  marks=setMark(marks,index,stroke.value);updateCells([index]);
  try{grid.setPointerCapture(event.pointerId);}catch{}
 });
 grid.addEventListener('pointermove',event=>{
  if(!stroke||stroke.pointer!==event.pointerId)return;
  const index=hit(doc.elementFromPoint(event.clientX,event.clientY));if(index===null)return;
  const path=strokeCells(stroke.last,index,puzzle.width);
  for(const cell of path)marks=setMark(marks,cell,stroke.value);
  stroke.last=index;updateCells(path);
 });
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])grid.addEventListener(evt,event=>{
  if(stroke?.pointer===event.pointerId)finish();
 });
 grid.addEventListener('contextmenu',event=>{if(hit(event.target)!==null)event.preventDefault();});
 el('nonogram-modes').addEventListener('click',e=>{
  const b=e.target.closest('button[data-mode]');if(!b||b.disabled)return;
  mode=Number(b.dataset.mode);if(mode===3&&!large)large=true;save();paint();
 });
 el('nonogram-size').onclick=()=>{large=!large;if(!large&&mode===3)mode=1;save();paint();};
 el('nonogram-undo').onclick=()=>{if(!history.length||busy||receipt?.solved)return;marks=history.pop();save();paint();};
 el('nonogram-restart').onclick=()=>{
  if(!puzzle||busy||receipt?.solved||nonogramSolved(puzzle,marks)||marks===baseline)return;
  history.push(marks);history=history.slice(-100);marks=baseline;save();paint();
 };
 el('nonogram-new').onclick=async()=>{
  if(busy||!owner)return;
  if(receipt?.pending_id){menu=true;confirmation=null;selectedSlot=null;paint();return;}
  await sync('prepare',{instance:receipt?.instance_id});
 };
 el('nonogram-close-menu').onclick=()=>{menu=false;confirmation=null;selectedSlot=null;paint();};
 el('nonogram-coins').onclick=()=>{if(!busy&&receipt?.pending_id){confirmation='coins';selectedSlot=null;paint();}};
 el('nonogram-sync').onclick=()=>{if(nonogramSolved(puzzle,marks))void claim();else void open();};
 async function open(){
  if(!owner||busy)return;
  opened=true;const ok=await sync('status');if(ok)await claim();
 }
 paint();
 return {open,setOwner};
}
