// Shared owner-local correspondence source for any quote-based game.
// The established server issues, verifies and settles the same receipts;
// game adapters prove their board is solved before requesting a claim.
import {LABELS,DRAW_WEIGHTS,rng,drawKindFor,shuffledDraws,seedForKind,repeatedPhrase,stockFormula,recentPromptLines,localMessage,validMessage,fingerprint} from './cryptogram.js?v=20270102-kaedoku11';

const prefix=owner=>'beehive.cryptogram.v1.'+owner;
const oldAcro=owner=>'beehive.acrostic.v1.'+owner;
const migrated=owner=>'beehive.correspondence.v1.'+owner+'.migrated';
export const safeGet=(key,storage=globalThis.localStorage)=>{try{return JSON.parse(storage.getItem(key));}catch{return null;}};
export const safeSet=(key,value,storage=globalThis.localStorage)=>{try{storage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
const hashes=value=>Array.isArray(value)?value.filter(x=>typeof x==='string').slice(0,100):[];
const lines=value=>Array.isArray(value)?value.filter(x=>x&&Object.hasOwn(LABELS,x.category)&&validMessage(x.line)).slice(0,60):[];
const uniq=(rows,key,limit)=>{const seen=new Set();return rows.filter(x=>{const k=key(x);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,limit);};
function getHistory(owner,storage){
 const key=prefix(owner);
 let recent=hashes(safeGet(key+'.recent',storage)),phrases=lines(safeGet(key+'.phrases',storage));
 // Keep the original cryptogram deck and merge prior acrostic history once
 // rather than maintaining two histories or repeatedly resurfacing old words.
 if(!safeGet(migrated(owner),storage)){
  const acro=oldAcro(owner),saved=safeGet(acro,storage),legacy=safeGet(acro+'.phrases',storage);
  recent=[...new Set([...recent,...hashes(safeGet(acro+'.recent',storage))])].slice(0,100);
  if(Array.isArray(legacy))phrases=uniq([...phrases,...legacy.filter(validMessage).map(line=>({line,category:saved?.line===line&&Object.hasOwn(LABELS,saved.category)?saved.category:'original'}))],x=>x.line,60);
  const a=safeSet(key+'.recent',recent,storage),b=safeSet(key+'.phrases',phrases,storage);
  if(a&&b)safeSet(migrated(owner),true,storage);
 }
 return {recent,phrases};
}
export function rememberSavedCorrespondence(owner,state,storage=globalThis.localStorage){
 if(!owner||!state||!validMessage(state.line)||!Object.hasOwn(LABELS,state.category))return;
 const {phrases}=getHistory(owner,storage);
 if(!phrases.some(x=>x.line===state.line))safeSet(prefix(owner)+'.phrases',[{category:state.category,line:state.line},...phrases].slice(0,60),storage);
}
const queues=new Map();
async function serialized(owner,fn){
 const before=queues.get(owner)||Promise.resolve();
 const current=before.catch(()=>{}).then(fn);
 queues.set(owner,current);
 try{return await current;}finally{if(queues.get(owner)===current)queues.delete(owner);}
}
export function drawCorrespondence({owner,request,readPolicy,seed,uuid,stillCurrent=()=>true,storage=globalThis.localStorage,timeoutMs=14000}){
 if(!owner)return Promise.resolve(null);
 return serialized(owner,async()=>{
  if(!stillCurrent())return null;
  const key=prefix(owner),{recent,phrases}=getHistory(owner,storage);
  const avoidPhrase=line=>repeatedPhrase(line,phrases.filter(x=>x.category!=='task').map(x=>x.line));
  let bag=safeGet(key+'.draws',storage);
  if(!Array.isArray(bag)||!bag.length||bag.length>100||bag.some(k=>!Object.hasOwn(DRAW_WEIGHTS,k))){
   let policy,timer;
   try{if(readPolicy)policy=await Promise.race([readPolicy(owner),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),2000);})]);}catch{}finally{clearTimeout(timer);}
   if(!stillCurrent())return null;
   bag=shuffledDraws(seed(),policy?.quote_quest_percent);
  }
  const planned=bag.shift();
  let s=seedForKind(seed(),planned),fresh=drawKindFor(s),content,id=uuid(),dynamic=false;
  if(fresh){
   try{
    const avoid=fresh==='task'?[]:recentPromptLines(phrases,fresh);
    let timer;
    const res=await Promise.race([request({owner,action:'draw',id,seed:s,avoid}),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);})]).finally(()=>clearTimeout(timer));
    if(res&&res.category===fresh&&validMessage(res.line)&&!recent.includes(await fingerprint(res.line))&&(fresh==='task'||!stockFormula(res.line)&&!avoidPhrase(res.line))){
     content={line:res.line,category:fresh,attribution:''};dynamic=true;
    }
   }catch{/* Failed or unavailable author: deterministic fallback. */}
  }
  if(!stillCurrent())return null;
  if(!content){
   let uniqueFallback=null;
   const random=rng(s^0x77a2be9),nextSeed=()=>Math.floor(random()*4294967296);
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
   id=uuid(); // A failed dynamic issue must not collide with a local receipt.
  }
  const hash=await fingerprint(content.line);
  if(!stillCurrent())return null;
  // Read the latest bounded history again before updating; this also preserves
  // any saved-board migration performed while the author request was pending.
  const latest=getHistory(owner,storage);
  safeSet(key+'.draws',bag,storage);
  safeSet(key+'.recent',[hash,...latest.recent.filter(h=>h!==hash)].slice(0,100),storage);
  safeSet(key+'.phrases',[{category:content.category,line:content.line},...latest.phrases.filter(x=>x.line!==content.line)].slice(0,60),storage);
  return {...content,id,seed:s,dynamic};
 });
}
export function canLeaveCorrespondence(state,done,confirmAction,unfinished='Leave this unfinished message and draw another?'){
 if(!state)return true;
 if(!done&&state.history.length)return confirmAction(unfinished);
 if(done&&(!state.receipt||state.pending&&!state.actionResult))return confirmAction('Leave this message with a reward or task action still unconfirmed?');
 if(done&&state.category==='task'&&state.receipt&&!state.actionResult&&!state.pending)return confirmAction('Leave this optional quest without adding or completing it?');
 return true;
}
export async function claimCorrespondence(request,owner,body){
 const data=await request({owner,...body});
 if(!data||!Number.isInteger(data.coins))throw Error('Unconfirmed reward');
 return data;
}
export const QUEST_CHOICES=Object.freeze({anytime:'Add to Anytime',today:'Add to Today',complete:'Completed',dismiss:'Dismiss'});
export function mountQuestPanel(container,idPrefix,onChoice){
 container.classList.add('correspondence-quest');
 const doc=container.ownerDocument,make=(tag,id,text)=>{const e=doc.createElement(tag);if(id)e.id=idPrefix+'-task-'+id;if(text)e.textContent=text;return e;};
 const title=make('h3',null,'Optional quest'),taskTitle=make('p','title'),detail=make('p','detail'),status=make('p','status');
 detail.hidden=true;status.setAttribute('role','status');
 const controls=make('div');controls.className='crypto-controls';
 for(const [choice,label] of Object.entries(QUEST_CHOICES)){const b=make('button',choice,label);b.type='button';b.onclick=()=>void onChoice(choice);controls.append(b);}
 container.replaceChildren(title,taskTitle,detail,status,controls);
}
export function renderQuest(by,state,done,busy){
 const visible=!!(done&&state?.category==='task'&&state.receipt);
 by('task').hidden=!visible;
 by('task-title').textContent=visible?state.receipt.task_title||'':'';
 by('task-detail').textContent=visible?state.receipt.task_detail||'':'';
 by('task-detail').hidden=!visible||!state.receipt.task_detail;
 const result=visible?state.actionResult:null;
 const statuses={today:'Added to Today.',anytime:'Added to Anytime.',complete:result?.bonus?'Task completed · ordinary reward + 5 bonus coins.':'Task was already completed or credited; no extra bonus.',dismiss:'Quest dismissed.',unavailable:'That task has changed or is no longer available. Nothing was added or completed.'};
 by('task-status').textContent=visible?(result?(statuses[result.action]||'Quest recorded.'):(state.pending?'Retry the same action if its result is uncertain.':'Entirely optional. Only choose Completed if you actually did it.')):'';
 for(const action of Object.keys(QUEST_CHOICES)){const b=by('task-'+action);b.disabled=!visible||busy||!!result||!!(state?.pending&&state.pending!==action);b.hidden=!!result;}
}
export async function chooseQuest({owner,state,done,busy,action,confirmAction,request,persist,start,finish,isCurrent,fail}){
 if(!owner||busy||!done||state?.category!=='task'||!state.receipt||state.actionResult||state.pending&&state.pending!==action||!Object.hasOwn(QUEST_CHOICES,action))return;
 if(action==='complete'&&!state.pending&&!confirmAction('Have you actually completed “'+state.receipt.task_title+'”? This records the real task as completed.'))return;
 state.pending=action;persist();start();
 try{
  const data=await request({owner,action:'task',id:state.id,choice:action});
  if(!isCurrent())return;
  if(!data?.action)throw Error('Unconfirmed action');
  state.actionResult=data;persist();
 }catch{if(isCurrent())fail('Quest action not confirmed. Retry the same choice; no duplicate reward will be paid.');}
 finally{if(isCurrent())finish();}
}
