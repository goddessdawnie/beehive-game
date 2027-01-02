import {prepareWordleImage} from './wordle-grid.js?v=20270102-kaedoku11';
import {normalizeRows,candidateWords,lookupInstance} from './wordle-helper.js?v=20270102-kaedoku11';
import {wordleLexicon} from './wordle-lexicon.js?v=20270102-kaedoku11';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20270102-kaedoku11';

const colors={'?':'Unmarked',B:'Gray · absent',Y:'Yellow · wrong position',G:'Green · correct'};
const next={'?':'B',B:'Y',Y:'G',G:'?'};
const empty=()=>({word:'',colors:'?????'});
export function createWordleHelperUI({el,db,taskLocation,requestExchange,refreshRewards=()=>{}}) {
 const rowsRoot=el('wordle-helper-rows'),root=el('wordle-helper'),file=el('wordle-helper-screenshot'),
 status=el('wordle-helper-status'),results=el('wordle-helper-results'),panel=el('wordle-helper-exchange-panel');
 let rows=[empty()],owner=null,epoch=0,busy=false,gate=null,confirmation=null,slot=null,candidates=[];
 const exchange=createPlayTaskExchangeUI({root:el('wordle-helper-exchange'),prefix:'wordle-helper',
  onTask:s=>{slot=s;confirmation='task';paintGate();},onCancel:()=>{slot=null;confirmation=null;paintGate();},
  onReroll:()=>{confirmation='reroll';paintGate();},onConfirm:()=>void submit()});
 const doc=root.ownerDocument;
 function make(tag,text){const e=doc.createElement(tag);e.textContent=text??'';return e;}
 function button(text,handler){const e=make('button',text);e.type='button';e.onclick=handler;return e;}
 function note(text){status.textContent=text;}
 function clearResult(){results.hidden=true;results.replaceChildren();candidates=[];}
 function resetGate(){gate=null;confirmation=null;slot=null;exchange.clear();panel.hidden=true;clearResult();}
 function edit(){if(gate||!results.hidden)resetGate();note('Check every letter and tile color before requesting words.');}
 function renderRows(){
  rowsRoot.replaceChildren(...rows.map((r,i)=>{
   const group=make('div');group.className='wordle-helper-row';
   const label=make('label','Guess '+(i+1)+' ');
   const input=make('input');input.type='text';input.maxLength=5;input.size=5;input.value=r.word;
   input.id='wordle-helper-guess-'+i;input.autocapitalize='characters';input.autocomplete='off';input.spellcheck=false;
   input.setAttribute('aria-label','Guess '+(i+1)+' letters');
   input.oninput=()=>{r.word=input.value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,5);input.value=r.word;edit();updateTiles();};label.append(input);
   const tiles=make('div');tiles.className='wordle-helper-tiles';
   const tileButtons=Array.from({length:5},(_,j)=>{
    const b=button('?',()=>{r.colors=r.colors.slice(0,j)+next[r.colors[j]]+r.colors.slice(j+1);edit();updateTiles();});
    b.className='wordle-helper-tile';tiles.append(b);return b;
   });
   function updateTiles(){tileButtons.forEach((b,j)=>{const c=r.colors[j]??'?';b.dataset.mark=c;b.textContent=(r.word[j]??'·')+' '+(c==='?'?'?':c==='B'?'×':c==='Y'?'↔':'✓');b.setAttribute('aria-label','Guess '+(i+1)+', tile '+(j+1)+', '+(r.word[j]??'blank')+', '+colors[c]+'. Tap to change.');});}
   updateTiles();
   const remove=button('Remove guess',()=>{rows.splice(i,1);if(!rows.length)rows=[empty()];edit();renderRows();paintGate();});
   group.append(label,remove,tiles);return group;
  }));
 }
 function paintGate(){
  panel.hidden=!gate;
  const blocked=busy||!!gate?.uncertain;
  for(const input of rowsRoot.querySelectorAll('button,input'))input.disabled=blocked;
  file.disabled=blocked;el('wordle-helper-add').disabled=blocked||rows.length>=6;
  el('wordle-helper-find').disabled=blocked||!owner;
  el('wordle-helper-buy').hidden=!gate?.data;el('wordle-helper-buy').disabled=blocked||!gate?.data||!!confirmation||gate.data.balance<gate.data.coin_cost;
  el('wordle-helper-retry').hidden=!gate?.error||busy;
  el('wordle-helper-buy').textContent=gate?.data?'Skip · '+gate.data.coin_cost+' 🪙':'Skip';
  if(!gate){exchange.clear();return;}
  const d=gate.data;
  exchange.paint({offers:d?.task_offers??[],selectedSlot:slot,captionText:'Kae proposes',canUnlock:!!d,disabled:blocked,pending:busy,confirmation,
   coinCost:d?.coin_cost,coinAffordable:!!d&&d.balance>=d.coin_cost,coinBenefit:'the matching words',taskBenefit:'the matching words',afterUnlock:'',
   canReroll:!!d,rerollCost:d?.reroll_cost,rerollAffordable:!!d&&d.balance>=d.reroll_cost});
 }
 function reveal(){
  const title=make('h3',candidates.length+' matching word'+(candidates.length===1?'':'s'));
  const hint=make('p','Independent English dictionary, not today’s answer list. Common words first; no official answer guaranteed.');
  const list=make('div');list.className='wordle-helper-candidates';
  for(const w of candidates){const span=make('span',w);list.append(span);}
  results.replaceChildren(title,hint,list);results.hidden=false;
  gate=null;confirmation=null;slot=null;paintGate();note('Unlocked. This exact set of guesses is free to reopen.');
  results.scrollIntoView({block:'nearest',behavior:'auto'});
 }
 async function call(action,extra={}){
  if(!owner||!gate||busy)return;
  const who=owner,run=epoch,instance=gate.instance;busy=true;gate.error=false;paintGate();
  try{
   const d=await requestExchange({owner:who,action,instance,location:gate.location,...extra});
   if(run!==epoch||who!==owner||gate?.instance!==instance)return;
   if(!d||d.instance!==instance||typeof d.granted!=='boolean')throw Error('Receipt unavailable. Retry before changing guesses.');
   gate.uncertain=false;
   if(d.granted||d.charged||d.task_redeemed||d.reroll_charged)void refreshRewards();
   if(d.granted){reveal();return;}
   gate.data={...d,task_offers:playTaskOffers(d.task_offers)};confirmation=null;slot=null;
   note('Complete one of these tasks, or skip with coins. Your usual task reward still applies.');
  }catch(error){
   if(run!==epoch||who!==owner||gate?.instance!==instance)return;
   gate.error=true;confirmation=null;slot=null;
   note((error?.message||'Could not reach Beehive.')+' Retry to check the receipt; no second charge for the same lookup.');
  }finally{if(run===epoch&&owner===who){busy=false;paintGate();}}
 }
 async function find(){
  if(busy||!owner||gate?.uncertain)return;
  const verified=normalizeRows(rows);
  if(!verified){note('Enter 1–6 completed guesses, each with five letters and five colors. A solved, all-green row belongs in Save answer.');return;}
  const words=candidateWords(verified,wordleLexicon);
  if(!words.length){resetGate();note('No words match in our dictionary. Check the letters and colors, especially repeated letters. No task or coins charged.');return;}
  const who=owner,run=epoch;busy=true;paintGate();
  let id;
  try{id=await lookupInstance(verified);}catch{note('Could not identify this board. Nothing charged.');}
  if(run!==epoch||owner!==who)return;
  busy=false;
  if(!id){paintGate();return;}
  candidates=words;results.hidden=true;gate={instance:id,location:taskLocation(),data:null,uncertain:false,error:false};confirmation=null;slot=null;
  note('Preparing your choices…');await call('prepare');
 }
 async function submit(){
  if(!gate?.data||busy||gate.uncertain)return;
  const d=gate.data;
  if(confirmation==='reroll'){
   gate.uncertain=true;
   await call('reroll',{cost:d.reroll_cost,menuVersion:d.menu_version,rerollId:crypto.randomUUID()});
  }else if(confirmation==='task'||confirmation==='coins'){
   gate.uncertain=true;
   await call(confirmation==='task'?'task':'buy',{slot,cost:confirmation==='coins'?d.coin_cost:null,menuVersion:d.menu_version});
  }
 }
 file.onchange=async()=>{
  const image=file.files?.[0];file.value='';if(!image||busy||gate?.uncertain||!owner)return;
  if(!['image/jpeg','image/png','image/webp'].includes(image.type)||image.size>6*1024*1024){note('Choose JPEG, PNG or WebP up to 6 MB.');return;}
  resetGate();const who=owner,run=++epoch;busy=true;paintGate();note('Reading submitted rows…');
  try{
   const {data,error}=await db.functions.invoke('wordle-screenshot',await prepareWordleImage(image,{helper:true}));
   if(run!==epoch||who!==owner)return;
   if(error||!Array.isArray(data?.rows)||data.rows.length<1||data.rows.length>6)throw Error('Could not read the board.');
   rows=data.rows.map(r=>({word:/^[A-Z]{5}$/.test(r?.word??'')?r.word:'',colors:/^[BGY]{5}$/.test(r?.colors??'')?r.colors:'?????'}));
   renderRows();note('Check every detected letter and tile, then tap Find words. Nothing has been charged.');
  }catch(error){if(run===epoch&&who===owner){note('Could not read the screenshot. Enter or correct guesses below; nothing charged.');}}
  finally{if(run===epoch&&who===owner){busy=false;paintGate();}}
 };
 el('wordle-helper-add').onclick=()=>{if(!busy&&!gate?.uncertain&&rows.length<6){rows.push(empty());edit();renderRows();paintGate();}};
 el('wordle-helper-find').onclick=()=>void find();
 el('wordle-helper-buy').onclick=()=>{if(gate&&!busy&&!gate.uncertain){confirmation='coins';paintGate();}};
 el('wordle-helper-retry').onclick=()=>void call('prepare');
 function setOwner(value){if(owner===value)return;owner=value;epoch++;busy=false;rows=[empty()];resetGate();renderRows();paintGate();note('Upload a screenshot or enter guesses.');}
 root.hidden=false;renderRows();paintGate();
 return {setOwner};
}
