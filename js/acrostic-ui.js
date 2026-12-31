import {ALPHABET,drawKindFor,FRESH_KINDS,seedForKind,localMessage,validMessage,validSeed,stockFormula,repeatedPhrase,fingerprint,LABELS,rng} from './cryptogram.js';
import {GRADES,makeAcrostic,clueNumber,assign,checkedGuesses,acrosticSolved,acrosticHint,acrosticGivens,quoteClaim,recentClueBoards,rememberClueBoard} from './acrostic.js?v=20261231-acrostic2';
const PREFIX='beehive.acrostic.v1.';
const safeGet=k=>{try{return JSON.parse(localStorage.getItem(k));}catch{return null;}};
const safeSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}};
const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const choices=['quote','original','humor','inspiration','dragon','personal'];
export function createAcrosticUI({el,request,confirmAction=message=>window.confirm(message),seed=randomSeed,uuid=()=>crypto.randomUUID()}){
 const by=id=>el('acro-'+id),panel=el('play-acrostic'),doc=panel.ownerDocument;
 let owner=null,epoch=0,state=null,puzzle=null,selected=-1,tiles=[],busy=false,ready=false,feedback='',fixed={},recent=[],phrases=[],clueRecent=[];
 const storage=()=>PREFIX+owner,done=()=>!!state&&!!puzzle&&acrosticSolved(puzzle,state.guesses,state.line);
 function persist(){if(owner&&state&&!safeSet(storage(),state))feedback='Local storage unavailable; keep this puzzle open.';}
 function text(id,value){by(id).textContent=value;}
 function button(label,klass,fn){const b=doc.createElement('button');b.type='button';b.className=klass;b.textContent=label;b.onclick=fn;return b;}
 function modelFor(value){return makeAcrostic(value.line,value.seed,value.grade,value.clueWords===undefined?undefined:{words:value.clueWords});}
 function resetModel(){
  puzzle=state?modelFor(state):null;
  fixed=state?acrosticGivens(puzzle,state.seed,state.grade):{};
  selected=-1;tiles=[];
 }
 function restore(value){
  if(!value||!validMessage(value.line)||!validSeed(value.seed)||!GRADES.includes(value.grade)||typeof value.id!=='string'||typeof value.dynamic!=='boolean'||!checkedGuesses(value.guesses))return null;
  try{const p=modelFor(value),givens=acrosticGivens(p,value.seed,value.grade);if(Object.entries(givens).some(([k,v])=>value.guesses[k]!==v)||Object.keys(value.guesses).some(k=>!p.used.includes(k)))return null;
   value.history=Array.isArray(value.history)?value.history.filter(checkedGuesses).slice(-60):[];return value;
  }catch{return null;}
 }
 function setOwner(who){
  if(owner===who)return;
  owner=who;epoch++;state=who?restore(safeGet(storage())):null;resetModel();ready=false;busy=false;feedback='';
  recent=who?safeGet(storage()+'.recent')??[]:[];phrases=who?safeGet(storage()+'.phrases')??[]:[];
  if(!Array.isArray(recent))recent=[];if(!Array.isArray(phrases))phrases=[];
  clueRecent=who?recentClueBoards(safeGet(storage()+'.clueRecent')):[];
  if(puzzle){clueRecent=rememberClueBoard(clueRecent,puzzle.clues.map(c=>c.word));safeSet(storage()+'.clueRecent',clueRecent);}
  render();
 }
 function select(index,scroll=false){
  if(!state||busy||done()||!tiles[index])return;
  selected=index;refreshGuesses();
  if(scroll)tiles[index].node.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function nextTile(){
  for(let i=1;i<=tiles.length;i++){const at=(selected+i+tiles.length)%tiles.length;if(!state.guesses[tiles[at].key]&&!fixed[tiles[at].key])return at;}
  return selected;
 }
 function makeTile(key){
  const index=tiles.length,b=button('','acro-tile',()=>select(index));
  b.dataset.key=key;b.dataset.number=String(clueNumber(key));b.dataset.index=String(index);
  const guess=doc.createElement('span');guess.className='acro-guess';
  const n=doc.createElement('span');n.className='acro-number';n.textContent=String(clueNumber(key));b.append(guess,n);
  tiles.push({key,node:b,guess});return b;
 }
 function lineBoard(element,cipher){
  for(const word of cipher.split(' ')){
   const group=doc.createElement('span');group.className='acro-word';
   for(const ch of word){if(/[A-Z]/.test(ch))group.append(makeTile(ch));else{const p=doc.createElement('span');p.className='acro-punct';p.textContent=ch;group.append(p);}}
   element.append(group);
  }
 }
 function createBoard(){
  tiles=[];by('quote').replaceChildren();by('clues').replaceChildren();
  if(!state)return;
  lineBoard(by('quote'),puzzle.cipher);
  puzzle.clues.forEach((clue,i)=>{
   const group=doc.createElement('div');group.className='acro-clue';
   const p=doc.createElement('p');p.className='acro-definition';p.textContent=(i+1)+'. '+clue.definition+' ('+clue.word.length+')';group.append(p);
   const row=doc.createElement('div');row.className='acro-line';row.setAttribute('aria-label','Clue '+(i+1)+' answer');lineBoard(row,clue.cipher);group.append(row);by('clues').append(group);
  });
  if(selected<0||selected>=tiles.length)selected=tiles.findIndex(t=>!state.guesses[t.key]);
 }
 function refreshGuesses(){
  const solved=done(),key=tiles[selected]?.key;
  for(let i=0;i<tiles.length;i++){const t=tiles[i];t.guess.textContent=state.guesses[t.key]||'\u00a0';
   t.node.dataset.selected=String(!solved&&t.key===key);t.node.dataset.active=String(!solved&&selected===i);t.node.dataset.fixed=String(!!fixed[t.key]);
   t.node.disabled=busy||solved;t.node.setAttribute('aria-label','Number '+clueNumber(t.key)+(state.guesses[t.key]?', '+state.guesses[t.key]:', blank'));}
  for(const b of by('keyboard').querySelectorAll('button')){
   const letter=b.dataset.letter,used=Object.keys(state?.guesses??{}).find(k=>state.guesses[k]===letter);
   b.dataset.used=String(!!used&&used!==key);b.disabled=busy||solved||!key||!!fixed[key]||!!(used&&used!==key&&fixed[used]);
  }
  text('selection',key&&!solved?'Number '+clueNumber(key):'');
  text('progress',state?Object.keys(state.guesses).filter(k=>puzzle.used.includes(k)).length+' / '+puzzle.used.length+' numbers filled':'');
  by('undo').disabled=busy||solved||!state?.history.length;
  by('clear').disabled=busy||solved||!key||!!fixed[key];by('hint').disabled=busy||solved||!state;
  by('reset').disabled=busy||solved||!state;
 }
 function render(rebuild=true){
  const solved=done();
  by('new').disabled=busy||!owner;by('grade').disabled=busy;
  by('workspace').hidden=!state;by('input').hidden=!state||solved;
  by('answer').hidden=!solved;by('retry').hidden=!solved||!!state.receipt||busy;
  if(state&&rebuild)createBoard();
  else if(!state){by('quote').replaceChildren();by('clues').replaceChildren();tiles=[];}
  if(solved){text('plaintext',state.line);text('source',(LABELS[state.category]??'Correspondence')+(state.attribution?' · '+state.attribution:''));}
  else{text('plaintext','');text('source','');}
  text('status',feedback||(busy?'Drawing or confirming correspondence…':solved?(state.receipt?(state.receipt.coins?'One coin recorded.':'This quotation already earned its coin.'):'Recording puzzle reward…'):''));
  refreshGuesses();
 }
 async function newPuzzle(){
  if(!owner||busy)return;
  if(state&&!done()&&state.history.length&&!confirmAction('Leave this unfinished acrostic and draw another?'))return;
  if(state&&done()&&!state.receipt&&!confirmAction('Leave this acrostic with its reward unconfirmed?'))return;
  const grade=by('grade').value;if(!GRADES.includes(grade))return;
  const who=owner,e=epoch;busy=true;feedback='';render(false);
  try{
   let s=seed(),id=uuid(),content=null,dynamic=false;
   const random=rng(s^0x9f882),planned=choices[Math.floor(random()*choices.length)];s=seedForKind(s,planned);
   const kind=drawKindFor(s);
   const shared=safeGet('beehive.cryptogram.v1.'+who+'.recent');
   const seen=[...recent,...(Array.isArray(shared)?shared:[])];
   if(kind&&(FRESH_KINDS.includes(kind)||kind==='personal')){
    try{
     let timer;const avoid=phrases.filter(x=>typeof x==='string'&&validMessage(x)).slice(0,8);
     const res=await Promise.race([request({owner:who,action:'draw',id,seed:s,avoid}),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),14000);})]).finally(()=>clearTimeout(timer));
     if(res?.category===kind&&validMessage(res.line)&&!stockFormula(res.line)&&!repeatedPhrase(res.line,avoid)&&!seen.includes(await fingerprint(res.line))){content={line:res.line,category:kind,attribution:''};dynamic=true;}
    }catch{/* Existing deterministic offline fallback. */}
   }
   if(owner!==who||epoch!==e)return;
   if(!content){
    // Stay in the verified original generator; use the same seed for claims.
    id=uuid();let fallback=null;
    for(let i=0;i<240;i++){
     const c=localMessage(s);if(c.category!=='dragon'&&!stockFormula(c.line)){
      fallback??={content:c,seed:s};if(!seen.includes(await fingerprint(c.line))){content=c;break;}}
     s=Math.floor(random()*4294967296);
    }
    if(!content&&fallback){content=fallback.content;s=fallback.seed;}
    if(!content){s=seedForKind(s,'quote');content=localMessage(s);}
   }
   if(owner!==who||epoch!==e)return;
   const fresh=makeAcrostic(content.line,s,grade,{recent:clueRecent}),guesses=acrosticGivens(fresh,s,grade);
   const hash=await fingerprint(content.line);if(owner!==who||epoch!==e)return;
   const clueWords=fresh.clues.map(c=>c.word);
   state={...content,seed:s,grade,id,dynamic,guesses,history:[],receipt:null,clueWords};resetModel();
   clueRecent=rememberClueBoard(clueRecent,clueWords);safeSet(storage()+'.clueRecent',clueRecent);
   recent=[hash,...recent.filter(x=>x!==hash)].slice(0,100);phrases=[content.line,...phrases.filter(x=>x!==content.line)].slice(0,24);
   safeSet(storage()+'.recent',recent);safeSet(storage()+'.phrases',phrases);
   persist();
  }catch{if(epoch===e)feedback='Could not draw clues. Try again.';}
  finally{if(epoch===e){busy=false;render();}}
 }
 function mutate(next,advance=false){
  if(!state||busy||done()||JSON.stringify(next)===JSON.stringify(state.guesses))return;
  state.history=[...state.history.slice(-59),state.guesses];state.guesses=next;feedback='';
  if(advance)selected=nextTile();
  persist();refreshGuesses();text('status','');
  if(done()){render();void claim();}
  else if(advance&&tiles[selected])tiles[selected].node.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function guess(letter){
  const key=tiles[selected]?.key;
  if(!key||fixed[key]||Object.entries(fixed).some(([k,v])=>k!==key&&v===letter))return;
  mutate(assign(state.guesses,key,letter),!!letter);
 }
 function undo(){
  if(!state||busy||done()||!state.history.length)return;
  state.guesses=state.history.pop();feedback='';persist();refreshGuesses();text('status','');
 }
 function hint(){
  if(!state||busy||done())return;
  const result=acrosticHint(puzzle,state.guesses,state.seed);
  mutate(result.guesses);
  if(!done())text('status',result.removed.length?'Hint: cleared '+result.removed.length+' incorrect numbers.':result.added?'Hint: '+clueNumber(result.added.cipher)+' = '+result.added.plain+'.':'');
 }
 async function claim(){
  if(!owner||busy||!done()||state.receipt)return;
  const s=state,e=epoch,who=owner,body=quoteClaim(s,puzzle);if(!body)return;
  busy=true;feedback='';render(false);
  try{const r=await request({owner:who,...body});if(e!==epoch||s!==state)return;if(!Number.isInteger(r?.coins))throw Error('Unconfirmed reward');s.receipt=r;persist();}
  catch{if(e===epoch)feedback='Solved! Reward not confirmed. Retry when connected.';}
  finally{if(e===epoch){busy=false;render(false);}}
 }
 for(const letter of ALPHABET){const b=button(letter,'crypto-key',()=>guess(letter));b.dataset.letter=letter;by('keyboard').append(b);}
 by('new').onclick=()=>void newPuzzle();by('undo').onclick=undo;by('clear').onclick=()=>guess('');by('hint').onclick=hint;
 by('reset').onclick=()=>state&&confirmAction('Clear your acrostic guesses? Given letters remain.')&&mutate({...fixed});
 by('retry').onclick=()=>void claim();
 by('copy').onclick=async()=>{if(!done())return;try{await navigator.clipboard.writeText(state.line);text('status','Copied!');}catch{text('status','Select the message to copy it manually.');}};
 doc.addEventListener('keydown',e=>{
  if(panel.classList.contains('hidden')||el('panel-play').classList.contains('hidden')||busy||!state||done()||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select,[contenteditable]'))return;
  if(/^[a-z]$/i.test(e.key)){e.preventDefault();guess(e.key.toUpperCase());}
  else if(['Backspace','Delete'].includes(e.key)){e.preventDefault();guess('');}
  else if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();select((selected+(e.key==='ArrowLeft'?-1:1)+tiles.length)%tiles.length,true);}
 });
 return {setOwner,open(){if(state)by('grade').value=state.grade;render();if(owner&&!state&&!busy&&!ready){ready=true;void newPuzzle();}else if(done()&&!state.receipt)void claim();}};
}
