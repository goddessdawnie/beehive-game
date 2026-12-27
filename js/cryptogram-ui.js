import {ALPHABET,GRADES,LABELS,rng,categoryFor,drawKindFor,repeatedPhrase,stockFormula,shuffledDraws,seedForKind,DRAW_WEIGHTS,recentPromptLines,localMessage,validMessage,encode,clues,assign,checkedGuesses,solved,applyHint,fingerprint,validSeed} from './cryptogram.js';
const PREFIX='beehive.cryptogram.v1.';
const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const safeGet=k=>{try{return JSON.parse(localStorage.getItem(k));}catch{return null;}};
const safeSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}};
// Widths are measured from the actual tiles (including punctuation). Compact
// only the overlong word; if it still cannot fit, preserve normal-size tiles
// and reserve space for explicit continuation arrows on both sides of a break.
export function planWordLayout(widths,letters,available,gap=2,marker=16,minTile=21){
 const natural=widths.reduce((n,w)=>n+w,0)+gap*Math.max(0,widths.length-1);
 if(natural<=available+0.01)return {tile:null,segments:null};
 const n=letters.filter(Boolean).length;
 const punctuation=widths.reduce((sum,w,i)=>sum+(letters[i]?0:w),0);
 const tile=n?Math.floor((available-punctuation-gap*(widths.length-1))/n*10)/10:0;
 if(tile>=minTile)return {tile,segments:null};
 const segments=[];
 for(let start=0;start<widths.length;){
  let end=start,used=start?marker+gap:0;
  while(end<widths.length){
   const next=used+(end>start?gap:0)+widths[end],tail=end+1<widths.length?marker+gap:0;
   if(end>start&&next+tail>available+0.01)break;
   used=next;end++;
  }
  segments.push([start,end]);start=end;
 }
 return {tile:null,segments};
}
// Navigate real character positions, not the list of distinct cipher letters.
// Punctuation and spaces are never selectable; a complete mapping has no next blank.
export function nextTileIndex(cipher,guesses,from=-1,step=1,skipFilled=true){
 for(let distance=1;distance<=cipher.length;distance++){
  const at=((from+step*distance)%cipher.length+cipher.length)%cipher.length;
  const c=cipher[at];
  if(ALPHABET.includes(c)&&(!skipFilled||!guesses[c]))return at;
 }
 return -1;
}
export function createCryptogramUI({el,request,seed=randomSeed,uuid=()=>crypto.randomUUID(),confirmAction=message=>window.confirm(message)}){
 let owner=null,epoch=0,state=null,recent=[],phrases=[],busy=false,selectedAt=-1,error='',ready=false,lastBoardWidth=0;
 const by=k=>el('crypto-'+k),panel=el('play-cryptogram');
 const text=(k,v)=>by(k).textContent=v;
 const persist=()=>{if(owner&&state&&!safeSet(PREFIX+owner,state))error='This device could not save progress.';};
 const addPhrase=content=>{phrases=[{category:content.category,line:content.line},...phrases.filter(x=>x.line!==content.line)].slice(0,60);};
 const remember=async(content)=>{const who=owner,e=epoch;const hash=await fingerprint(content.line);if(e!==epoch||who!==owner)return;recent=[hash,...recent.filter(h=>h!==hash)].slice(0,100);addPhrase(content);safeSet(PREFIX+owner+'.recent',recent);safeSet(PREFIX+owner+'.phrases',phrases);};
 const avoidPhrase=line=>repeatedPhrase(line,phrases.filter(x=>x.category!=='task').map(x=>x.line));
 const completed=()=>!!state&&solved(state.cipher,state.guesses,state.line);
 const keys=()=>[...new Set(state?.cipher.match(/[A-Z]/g)||[])];
 const selectedLetter=()=>state?.cipher[selectedAt]||'';
 const initialTile=()=>{const blank=nextTileIndex(state.cipher,state.guesses);return blank>=0?blank:nextTileIndex(state.cipher,state.guesses,-1,1,false);};
 const validState=s=>!!s&&/^[0-9a-f-]{36}$/i.test(s.id)&&validSeed(s.seed)&&GRADES.includes(s.grade)&&validMessage(s.line)&&Object.hasOwn(LABELS,s.category)&&s.cipher===encode(s.line,s.seed)&&checkedGuesses(s.guesses)&&Array.isArray(s.history)&&s.history.every(checkedGuesses)&&Object.entries(clues(s.line,s.seed,s.grade)).every(([c,p])=>s.guesses[c]===p);
 function setOwner(next){
  if(next===owner)return;epoch++;owner=next;busy=false;ready=false;state=null;selectedAt=-1;error='';text('copy-status','');
  if(owner){const stored=safeGet(PREFIX+owner);if(validState(stored)){state=stored;selectedAt=initialTile();by('grade').value=state.grade;}
   recent=(safeGet(PREFIX+owner+'.recent')||[]);if(!Array.isArray(recent))recent=[];
   const savedHistory=safeGet(PREFIX+owner+'.phrases');
   phrases=Array.isArray(savedHistory)?savedHistory.filter(x=>x&&Object.hasOwn(LABELS,x.category)&&validMessage(x.line)).slice(0,60):[];
   // Saved V1 boards were issued before phrase history existed.
   if(state&&!phrases.some(x=>x.line===state.line))addPhrase(state);}
  else {recent=[];phrases=[];}
  render();
 }
 function button(label,cls,onClick){
  const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.onclick=onClick;return b;
 }
 function select(at){if(!state||completed()||!Number.isInteger(at)||at<0||at>=state.cipher.length||!ALPHABET.includes(state.cipher[at]))return;selectedAt=at;render();}
 function layoutWords(board){
  const style=getComputedStyle(board);
  const available=board.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  lastBoardWidth=board.clientWidth;
  if(available<=0)return;
  // Read all measurements before writing any styles to avoid per-word reflow.
  const plans=[...board.children].map(word=>{
   const nodes=[...word.children],widths=nodes.map(n=>n.getBoundingClientRect().width);
   const letters=nodes.map(n=>n.classList.contains('crypto-letter'));
   return {word,nodes,...planWordLayout(widths,letters,available,parseFloat(getComputedStyle(word).columnGap)||2)};
  });
  function marker(start){
   const m=document.createElement('span');m.className='crypto-continuation';m.textContent=start?'↳':'↴';
   m.setAttribute('aria-hidden','true');m.title=start?'Continued word':'Word continues';return m;
  }
  for(const {word,nodes,tile,segments} of plans){
   if(tile!==null)word.style.setProperty('--crypto-letter-size',tile+'px');
   if(!segments)continue;
   word.classList.add('crypto-word--continued');word.replaceChildren();
   for(const [i,[start,end]] of segments.entries()){
    const row=document.createElement('span');row.className='crypto-segment';
    row.setAttribute('role','group');
    row.setAttribute('aria-label',i===0?'Word continues':i===segments.length-1?'End of continued word':'Continued word');
    if(i>0)row.append(marker(true));
    row.append(...nodes.slice(start,end));
    if(i<segments.length-1)row.append(marker(false));
    word.append(row);
   }
  }
 }
 function paintBoard(){
  const board=by('board');board.replaceChildren();
  if(!state)return;
  const done=completed(),fixed=clues(state.line,state.seed,state.grade),selected=selectedLetter();
  let position=0;
  for(const word of state.cipher.split(' ')){
   const wrap=document.createElement('span');wrap.className='crypto-word';
   for(const c of word){
    const at=position++;
    if(!ALPHABET.includes(c)){const punct=document.createElement('span');punct.className='crypto-punct';punct.textContent=c;wrap.append(punct);continue;}
    const guess=state.guesses[c]||'';
    const b=button('','crypto-letter',()=>select(at));b.dataset.cipher=c;b.dataset.position=String(at);b.dataset.selected=String(!done&&selected===c);b.dataset.active=String(!done&&selectedAt===at);b.dataset.fixed=String(!!fixed[c]);b.disabled=done;
    if(!done&&selectedAt===at)b.setAttribute('aria-current','true');
    b.setAttribute('aria-label','Cipher '+c+', '+(guess?'guess '+guess:'blank')+(fixed[c]?', given clue':''));
    b.setAttribute('aria-pressed',String(!done&&selected===c));
    const top=document.createElement('span');top.className='crypto-guess';top.textContent=guess||'·';
    const below=document.createElement('span');below.className='crypto-symbol';below.textContent=c;
    b.append(top,below);wrap.append(b);
   }
   board.append(wrap);position++; // the space between words
  }
  layoutWords(board);
 }
 function render(){
  const done=completed(),fixed=state?clues(state.line,state.seed,state.grade):{},isTask=done&&state.category==='task',selected=selectedLetter();
  by('new').disabled=!owner||busy;by('grade').disabled=busy;by('undo').disabled=!state||done||busy||!state.history.length;
  by('clear').disabled=!state||done||busy||!selected||!!fixed[selected]||!state.guesses[selected];
  by('reset').disabled=!state||done||busy||!Object.keys(state.guesses).some(k=>!fixed[k]);
  by('hint').disabled=!state||done||busy;
  by('input-tray').hidden=!state||done;by('keyboard').hidden=!state||done;
  by('source').hidden=!done;by('task').hidden=!isTask||!state.receipt;
  by('retry').hidden=!(done&&!state.receipt)||busy;
  text('source',done?LABELS[state.category]+(state.attribution?' · '+state.attribution:''):'');
  by('answer').hidden=!done;
  text('plaintext',done?state.line:'');
  if(!done)text('copy-status','');
  text('progress',busy&&!state?'Fetching correspondence…':!state?'Select New puzzle to begin.':done?'Decoded!':Object.keys(state.guesses).filter(k=>keys().includes(k)).length+' / '+keys().length+' letters · '+state.grade);
  text('status',error||(done?(state.receipt?(state.receipt.coins?'One coin recorded.':'This message’s coin was already earned.'):'Recording puzzle reward…'):''));
  text('selection',!done&&selected?'Selected cipher '+selected:'');
  text('task-title',isTask&&state.receipt?.task_title?state.receipt.task_title:'');
  text('task-detail',isTask&&state.receipt?.task_detail?state.receipt.task_detail:'');
  by('task-detail').hidden=!isTask||!state.receipt?.task_detail;
  if(isTask&&state.receipt){
   const result=state.actionResult;
   text('task-status',result?({today:'Added to Today.',anytime:'Added to Anytime.',complete:result.bonus?'Task completed · ordinary reward + 5 bonus coins.':'Task was already completed or credited; no extra bonus.',dismiss:'Quest dismissed.',unavailable:'That task has changed or is no longer available. Nothing was added or completed.'}[result.action]||'Quest recorded.'):(state.pending?'Retry the same action if its result is uncertain.':'Entirely optional. Only choose Completed if you actually did it.'));
   for(const action of ['anytime','today','complete','dismiss']){
    const b=by('task-'+action);b.disabled=busy||!!result||!!(state.pending&&state.pending!==action);
    b.hidden=!!result;
   }
  }
  paintBoard();
  const keyboard=by('keyboard');keyboard.replaceChildren();
  if(state&&!done){
   for(const letter of ALPHABET){
    const used=Object.keys(state.guesses).find(k=>state.guesses[k]===letter);
    const b=button(letter,'crypto-key',()=>guess(letter));b.dataset.used=String(!!used&&used!==selected);b.disabled=busy||!selected||!!fixed[selected]||letter===selected||!!(used&&used!==selected&&fixed[used]);
    b.setAttribute('aria-label','Guess '+letter+(used?', assigned to '+used:''));
    keyboard.append(b);
   }
  }
 }
 async function newPuzzle(){
  if(!owner||busy)return;
  if(state&&!completed()&&state.history.length&&!confirmAction('Leave this unfinished message and draw another?'))return;
  if(state&&completed()&&(!state.receipt||state.pending&&!state.actionResult)&&!confirmAction('Leave this message with a reward or task action still unconfirmed?'))return;
  if(state&&completed()&&state.category==='task'&&state.receipt&&!state.actionResult&&!state.pending&&!confirmAction('Leave this optional quest without adding or completing it?'))return;
  const grade=by('grade').value;if(!GRADES.includes(grade))return;
  const e=epoch,who=owner;busy=true;error='';render();
  text('status','Drawing correspondence…');
  try{
   let bag=safeGet(PREFIX+who+'.draws');
   if(!Array.isArray(bag)||!bag.length||bag.length>100||bag.some(k=>!Object.hasOwn(DRAW_WEIGHTS,k)))bag=shuffledDraws(seed());
   const planned=bag.shift();
   let s=seedForKind(seed(),planned),fresh=drawKindFor(s),content,id=uuid(),dynamic=false;
   // New messages normally come from a single bounded server draw. Verified
   // public-domain quotations and network/budget fallbacks still work locally.
   if(fresh){
    try{
     const avoid=fresh==='task'?[]:recentPromptLines(phrases,fresh);
     let timer;const res=await Promise.race([request({owner:who,action:'draw',id,seed:s,avoid}),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),14000);})]).finally(()=>clearTimeout(timer));
     if(res&&res.category===fresh&&validMessage(res.line)&&!recent.includes(await fingerprint(res.line))&&(fresh==='task'||!stockFormula(res.line)&&!avoidPhrase(res.line))){
      content={line:res.line,category:fresh,attribution:''};dynamic=true;
     }
    }catch{/* A failed or unavailable author never prevents a puzzle. */}
   }
   if(e!==epoch||who!==owner)return;
   if(!content){
    // Prefer genuine local quotations or original short humor on failure.
    // Never start a fallback with stock dragon formulae unless all local sources
    // are exhausted. V1 seed→plaintext remains unchanged for reward verification.
    let uniqueFallback=null;
    const random=rng(s^0x77a2be9);const nextSeed=()=>Math.floor(random()*4294967296);
    for(let attempt=0;attempt<300;attempt++){
     const candidate=localMessage(s),hash=await fingerprint(candidate.line);
     if(!recent.includes(hash)&&!stockFormula(candidate.line)&&candidate.category!=='dragon'){
      uniqueFallback??={seed:s,content:candidate};
      if(!avoidPhrase(candidate.line)){content=candidate;break;}
     }
     s=nextSeed();
    }
    if(!content&&uniqueFallback){s=uniqueFallback.seed;content=uniqueFallback.content;}
    if(!content){s=seedForKind(nextSeed(),'quote');content=localMessage(s);}
    // A failed dynamic issue cannot collide with a local receipt ID.
    id=uuid();
   }
   if(e!==epoch||who!==owner)return;
   const cipher=encode(content.line,s),guesses=clues(content.line,s,grade);
   state={...content,id,seed:s,grade,dynamic,cipher,guesses,history:[],receipt:null,pending:null,actionResult:null};
   selectedAt=initialTile();
   persist();safeSet(PREFIX+who+'.draws',bag);await remember(content);
  }finally{if(e===epoch){busy=false;render();}}
 }
 function mutate(next,advance=false){
  if(!state||completed()||busy||JSON.stringify(next)===JSON.stringify(state.guesses))return;
  state.history=[...state.history.slice(-79),state.guesses];state.guesses=next;
  if(advance){const at=nextTileIndex(state.cipher,next,selectedAt);if(at>=0)selectedAt=at;}
  error='';persist();render();if(completed())void claim();
 }
 function guess(letter){
  const selected=selectedLetter();
  if(!state||busy||completed()||!selected)return;
  const fixed=clues(state.line,state.seed,state.grade);
  if(fixed[selected]||Object.entries(fixed).some(([k,v])=>k!==selected&&v===letter))return;
  mutate(assign(state.guesses,selected,letter),!!letter);
 }
 function undo(){if(!state||busy||completed()||!state.history.length)return;state.guesses=state.history.pop();persist();render();}
 function hint(){
  if(!state||busy||completed())return;
  const result=applyHint(state.cipher,state.guesses,state.seed,()=>randomSeed()/4294967296);
  if(result.removed.length){mutate(result.guesses);text('status','Hint: cleared '+result.removed.length+' incorrect '+(result.removed.length===1?'letter':'letters')+'. Your correct guesses remain.');}
  else if(result.added){const at=state.cipher.indexOf(result.added.cipher,Math.max(0,selectedAt));selectedAt=at>=0?at:state.cipher.indexOf(result.added.cipher);mutate(result.guesses);if(!completed())text('status','Hint: cipher '+result.added.cipher+' means '+result.added.plain+'.');}
 }
 async function copyMessage(){
  if(!completed())return;
  const s=state,e=epoch;
  let feedback;
  try{
   if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
   await navigator.clipboard.writeText(s.line);
   feedback='Copied!';
  }catch{feedback='Unable to copy. Select the message text to copy it manually.';}
  if(e===epoch&&s===state&&completed())text('copy-status',feedback);
 }
 async function claim(){
  if(!owner||!completed()||state.receipt||busy)return;
  const who=owner,e=epoch,s=state;busy=true;error='';render();
  try{
   const data=await request({owner:who,action:'claim',id:s.id,seed:s.seed,cipher:s.cipher,guesses:s.guesses,dynamic:s.dynamic});
   if(e!==epoch||state!==s)return;
   if(!data||!Number.isInteger(data.coins))throw Error('Unconfirmed reward');
   s.receipt=data;persist();
  }catch{if(e===epoch)error='Solved! Reward not yet confirmed. Retry when connected.';}
  finally{if(e===epoch){busy=false;render();}}
 }
 async function taskAction(action){
  if(!owner||busy||!completed()||state.category!=='task'||!state.receipt||state.actionResult||state.pending&&state.pending!==action)return;
  if(action==='complete'&&!state.pending&&!confirmAction('Have you actually completed “'+state.receipt.task_title+'”? This records the real task as completed.'))return;
  const s=state,e=epoch;state.pending=action;persist();busy=true;error='';render();
  try{
   const data=await request({owner,action:'task',id:s.id,choice:action});
   if(e!==epoch||state!==s)return;
   if(!data?.action)throw Error('Unconfirmed action');
   s.actionResult=data;persist();
  }catch{if(e===epoch)error='Quest action not confirmed. Retry the same choice; no duplicate reward will be paid.';}
  finally{if(e===epoch){busy=false;render();}}
 }
 // Refit on viewport/board width changes, including rotation and split-screen.
 if(typeof ResizeObserver==='function'){
  new ResizeObserver(()=>{
   const width=by('board').clientWidth;
   if(state&&width>0&&width!==lastBoardWidth)paintBoard();
  }).observe(by('board'));
 }
 by('new').onclick=()=>void newPuzzle();by('undo').onclick=undo;by('clear').onclick=()=>guess('');
 by('reset').onclick=()=>state&&confirmAction('Clear your guesses? Given clues remain.')&&mutate(clues(state.line,state.seed,state.grade));
 by('hint').onclick=hint;by('retry').onclick=()=>void claim();by('copy').onclick=()=>void copyMessage();
 for(const action of ['anytime','today','complete','dismiss'])by('task-'+action).onclick=()=>void taskAction(action);
 document.addEventListener('keydown',e=>{
  if(panel.classList.contains('hidden')||el('panel-play').classList.contains('hidden')||e.target.closest?.('input,textarea,[contenteditable]'))return;
  if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='SELECT'||!state||completed()||busy)return;
  if(/^[a-zA-Z]$/.test(e.key)){e.preventDefault();guess(e.key.toUpperCase());}
  else if(e.key==='Backspace'||e.key==='Delete'){e.preventDefault();guess('');}
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();select(nextTileIndex(state.cipher,state.guesses,selectedAt,e.key==='ArrowRight'?1:-1,false));}
 });
 return {setOwner,open(){render();if(owner&&!state&&!busy&&!ready){ready=true;void newPuzzle();}else if(completed()&&!state.receipt)void claim();}};
}
