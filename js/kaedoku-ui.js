import {conflicts, isSolved, sizes,solve} from './kaedoku.js';
import {puzzleBank,puzzleGrades} from './kaedoku-puzzles.js';
import {hintFor,rewardCoins,territoryNames} from './kaedoku-logic.js';
import {canonicalLayout,tierForDraw,validateGenerated} from './kaedoku-generate.js';
import {generateInWorker} from './kaedoku-draw.js';
export function createKaedokuUI({el, storage=localStorage, random=()=>Math.random(), generate=generateInWorker, claimReward=async()=>{throw Error('Reward service unavailable')}}){
  let owner=null, state=null, undo=[], gesture=null, hintKey='',hintLevel=0,hintLayers=[];
  let meta={seen:{},pending:{},claimed:{},recent:{},generatedSeen:{}},rewardError=false,generating=false,generation=0;
  const staticKeys=new Map();
  const bankKeys=n=>{if(!staticKeys.has(n))staticKeys.set(n,puzzleBank[n].map(s=>canonicalLayout(n,s)));return staticKeys.get(n);};
  const busy=new Set();
  const grid=el('kaedoku-grid');
  const storageKey=()=> 'beehive.kaedoku.v1.'+owner;
  const palette=['#f2aead','#eed291','#a9dbb7','#a9c8ee','#d6b5ec','#f0b9d7','#acdcd9','#e1c5aa','#d4d8a2'];
  function save(){
    if(!owner||!state)return;
    try{storage.setItem(storageKey(),JSON.stringify({...state,undo:undo.slice(-100)}));}catch{}
  }
  const validMarks=(marks,n)=>Array.isArray(marks)&&marks.length===n*n&&marks.every(m=>[0,1,2].includes(m));
  const validUndo=(history,n)=>Array.isArray(history)?history.filter(m=>validMarks(m,n)).slice(-100):[];
  function load(){
    try{
      const s=JSON.parse(storage.getItem(storageKey()));
      if(!s||!sizes.includes(s.n)||!validMarks(s.marks,s.n))return null;
      if(s.generated){const g=checkedGenerated(s.n,s.generated.layout);if(!g||g.id!==s.generated.id||g.tier!==s.generated.tier)return null;}
      else if(!Number.isInteger(s.index)||s.index<0||s.index>=puzzleBank[s.n].length)return null;
      if(s.hypothesis&&validMarks(s.hypothesis.base,s.n)){
        s.hypothesis={base:s.hypothesis.base,undo:validUndo(s.hypothesis.undo,s.n)};
      }else delete s.hypothesis;
      return s;
    }catch{return null}
  }
  const metaKey=()=>storageKey()+'.meta';
  function saveMeta(){
    if(owner)try{storage.setItem(metaKey(),JSON.stringify(meta));}catch{}
  }
  function readMeta(){
    try{
      const m=JSON.parse(storage.getItem(metaKey()));
      if(m&&m.seen&&m.pending&&m.claimed)return {...m,recent:m.recent??{},generatedSeen:m.generatedSeen??{}};
    }catch{}
    return {seen:{},pending:{},claimed:{},recent:{},generatedSeen:{}};
  }
  const puzzleId=()=>state.generated?.id??state.n+':'+state.index;
  const layoutFor=()=>state.generated?.layout??puzzleBank[state.n][state.index];
  const gradeFor=()=>state.generated?.tier??puzzleGrades[state.n][state.index];
  function checkedGenerated(n,layout){
    if(typeof layout!=='string'||layout.length!==n*n)return null;
    const solution=solve(n,[...layout].map(Number),{limit:1})[0];
    return validateGenerated(n,layout,solution);
  }
  function rememberSeen(){
    if(!state)return;
    const n=state.n,layout=layoutFor();
    if(state.generated){
      const old=Array.isArray(meta.generatedSeen[n])?meta.generatedSeen[n]:[];
      meta.generatedSeen[n]=[...new Set([...old,state.generated.id.slice(('g1:'+n+':').length)])].slice(-1000);
    }else{
      const seen=Array.isArray(meta.seen[n])?meta.seen[n]:[];
      meta.seen[n]=[...new Set([...seen,state.index])];
    }
    const recent=Array.isArray(meta.recent[n])?meta.recent[n]:[];
    if(recent.at(-1)!==layout)meta.recent[n]=[...recent.filter(x=>x!==layout),layout].slice(-20);
    saveMeta();
  }
  function setGenerating(active){
    generating=active;grid.inert=active;grid.setAttribute('aria-busy',String(active));
    for(const id of ['new','size','undo','reset','hint','try','keep','discard'])el('kaedoku-'+id).disabled=active;
    if(active)el('kaedoku-generation').textContent='Generating a new puzzle…';
  }
  async function newPuzzle(n){
    if(!owner||generating||!sizes.includes(n))return;
    finishGesture();
    const token=++generation,who=owner,tier=tierForDraw(random()),seed=Math.floor(random()*4294967296);
    setGenerating(true);
    const recent=Array.isArray(meta.recent[n])?meta.recent[n]:[];
    const blocked=[...bankKeys(n),...(Array.isArray(meta.generatedSeen[n])?meta.generatedSeen[n]:[])];
    let result=null;
    try{result=await generate({n,tier,seed,recent,blocked});}catch{}
    if(owner!==who||token!==generation)return;
    const validated=result?.tier===tier?checkedGenerated(n,result.layout):null;
    resetHint();
    if(validated&&validated.tier===tier&&!blocked.includes(validated.id.slice(('g1:'+n+':').length))){
      state={n,generated:{layout:result.layout,id:validated.id,tier},marks:Array(n*n).fill(0)};
      el('kaedoku-generation').textContent='';
    }else{
      const seen=Array.isArray(meta.seen[n])?meta.seen[n]:[];
      const all=puzzleGrades[n].map((_,i)=>i),unseen=all.filter(i=>!seen.includes(i));
      const pool=unseen.length?unseen:all.filter(i=>i!==seen.at(-1));
      const same=pool.filter(i=>puzzleGrades[n][i]===tier);
      const usable=same.length?same:pool,balanced=usable.filter(i=>{
        const counts=Array(n).fill(0);for(const c of puzzleBank[n][i])counts[Number(c)]++;
        return Math.max(...counts)<=Math.floor(n*n*.58);
      });
      const choices=balanced.length?balanced:usable,index=choices[Math.min(choices.length-1,Math.floor(random()*choices.length))];
      if(!unseen.length)meta.seen[n]=[];
      state={n,index,marks:Array(n*n).fill(0)};
      el('kaedoku-generation').textContent='Used a saved puzzle when fresh generation timed out or was unavailable.';
    }
    rememberSeen();undo=[];save();setGenerating(false);paint();void drainRewards();
  }
  function setOwner(who){
    if(owner===who)return;
    finishGesture();
    generation++;setGenerating(false);el('kaedoku-generation').textContent='';
    owner=who;state=null;undo=[];resetHint();rewardError=false;
    if(!owner){el('kaedoku-grid').replaceChildren();meta={seen:{},pending:{},claimed:{},recent:{},generatedSeen:{}};return;}
    meta=readMeta();
    state=load();if(state){undo=validUndo(state.undo,state.n);rememberSeen();}
  }
  function open(){
    if(!owner)return;
    if(!state&&!generating)void newPuzzle(7);
    else paint();
    void drainRewards();
  }
  const regionList=()=>[...layoutFor()].map(Number);
  const dragons=()=>state.marks.flatMap((m,i)=>m===2?[i]:[]);
  function remember(marks){
    undo.push(marks.slice());if(undo.length>100)undo.shift();
  }
  function resetHint(){hintKey='';hintLevel=0;hintLayers=[];el('kaedoku-hint-text').textContent='';}
  function rewardFeedback(){
    const status=el('kaedoku-reward'),retry=el('kaedoku-retry-reward');
    const pending=Object.keys(meta.pending).length;
    const current=state&&!state.hypothesis&&isSolved(state.n,regionList(),dragons())?meta.claimed[puzzleId()]:null;
    status.textContent=current?(current.awarded?'His Lordship awards '+current.coins+' 🪙!':'Achievement already earned · '+current.coins+' 🪙'):
      pending?(rewardError?'Achievement saved locally; retry when connected.':'Recording achievement…'):'';
    retry.hidden=!pending||!rewardError;
  }
  async function drainRewards(){
    const who=owner;if(!who||busy.has(who))return;
    const queue=Object.entries(meta.pending);if(!queue.length)return;
    busy.add(who);rewardError=false;rewardFeedback();
    try{
      for(const [id,entry] of queue){
        if(owner!==who)return;
        const dynamic=id.startsWith('g1:');
        const [n,index]=dynamic?[Number(id.split(':')[1]),null]:id.split(':').map(Number);
        const solution=dynamic?entry?.solution:entry,layout=dynamic?entry?.layout:puzzleBank[n]?.[index];
        const validation=dynamic?validateGenerated(n,layout,solution):null;
        const grade=dynamic?validation?.tier:puzzleGrades[n]?.[index];
        if(!layout||!rewardCoins(grade)||dynamic&&validation?.id!==id||!Array.isArray(solution)||new Set(solution).size!==n||solution.some(i=>!Number.isInteger(i)||i<0||i>=n*n)||!isSolved(n,[...layout].map(Number),solution)){
          delete meta.pending[id];saveMeta();continue;
        }
        const receipt=await claimReward({owner:who,id,solution,layout:dynamic?layout:undefined,n});
        if(owner!==who)return;
        if(!receipt||receipt.coins!==rewardCoins(grade)||typeof receipt.awarded!=='boolean')throw Error('Invalid reward receipt');
        meta.claimed[id]=receipt;delete meta.pending[id];saveMeta();rewardFeedback();
      }
    }catch{if(owner===who)rewardError=true;}
    finally{busy.delete(who);if(owner===who){rewardFeedback();if(!rewardError&&Object.keys(meta.pending).length)void drainRewards();}}
  }
  function queueReward(){
    if(state.hypothesis)return;
    const id=puzzleId(),coins=rewardCoins(gradeFor());
    if(!coins||meta.claimed[id]||meta.pending[id])return;
    meta.pending[id]=state.generated?{layout:layoutFor(),solution:dragons()}:dragons();saveMeta();void drainRewards();
  }
  el('kaedoku-retry-reward').onclick=()=>void drainRewards();
  window.addEventListener('online',()=>void drainRewards());
  function cycle(index){
    if(!state||!owner||generating)return;
    remember(state.marks);
    state.marks[index]=(state.marks[index]+1)%3;
    resetHint();save();paint(index);
  }
  function hit(x,y){
    const cell=document.elementFromPoint(x,y)?.closest('.kaedoku-cell');
    return cell&&grid.contains(cell)?Number(cell.dataset.cell):null;
  }
  function swipeMark(index){
    if(index===null)return false;
    // A stroke that starts on an X erases Xs; all other strokes add Xs.
    // Fix the mode at pointerdown so crossing an X never reverses a stroke.
    const from=gesture.erase?1:0,to=gesture.erase?0:1;
    if(state.marks[index]!==from)return false;
    if(!gesture.changed){remember(state.marks);gesture.changed=true;}
    state.marks[index]=to;return true;
  }
  function extendGesture(x,y){
    const g=gesture;
    if(!g||!state)return;
    const target=hit(x,y);
    let updated=false;
    if(!g.dragging&&(Math.hypot(x-g.startX,y-g.startY)>=8||(target!==null&&target!==g.start))){
      g.dragging=true;
      updated=swipeMark(g.start);
    }
    if(g.dragging){
      // Sample the travelled segment so fast swipes cannot skip narrow cells.
      const steps=Math.max(1,Math.ceil(Math.hypot(x-g.x,y-g.y)/Math.max(2,grid.clientWidth/state.n/4)));
      for(let j=1;j<=steps;j++)updated=swipeMark(hit(g.x+(x-g.x)*j/steps,g.y+(y-g.y)*j/steps))||updated;
      if(updated){resetHint();save();paint();}
    }
    g.x=x;g.y=y;
  }
  function finishGesture(){
    if(!gesture)return;
    const id=gesture.id;
    gesture=null;
    if(grid.hasPointerCapture(id))grid.releasePointerCapture(id);
  }
  grid.addEventListener('pointerdown',e=>{
    if(!state||!owner||generating||gesture||!e.isPrimary||e.button!==0)return;
    const index=hit(e.clientX,e.clientY);
    if(index===null)return;
    gesture={id:e.pointerId,start:index,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,dragging:false,changed:false,erase:state.marks[index]===1};
    grid.setPointerCapture(e.pointerId);
  });
  grid.addEventListener('pointermove',e=>{
    if(gesture?.id===e.pointerId)extendGesture(e.clientX,e.clientY);
  });
  grid.addEventListener('pointerup',e=>{
    if(gesture?.id!==e.pointerId)return;
    extendGesture(e.clientX,e.clientY);
    const {dragging,start}=gesture;
    const target=hit(e.clientX,e.clientY);
    finishGesture();
    if(!dragging&&target===start)cycle(start);
  });
  grid.addEventListener('pointercancel',e=>{if(gesture?.id===e.pointerId)finishGesture();});
  grid.addEventListener('lostpointercapture',e=>{if(gesture?.id===e.pointerId)finishGesture();});
  grid.addEventListener('contextmenu',e=>e.preventDefault());
  function paint(focusIndex){
    if(!state)return;
    const n=state.n,regions=regionList(),placed=dragons(),bad=conflicts(n,regions,placed),won=isSolved(n,regions,placed);
    grid.style.setProperty('--kaedoku-size',n);
    const selectedFocus=grid.contains(document.activeElement)?Number(document.activeElement.dataset.cell):null;
    const buttons=[];
    for(let i=0;i<n*n;i++){
      const r=Math.floor(i/n),c=i%n,region=regions[i],mark=state.marks[i];
      const b=document.createElement('button');b.type='button';b.className='kaedoku-cell';b.dataset.cell=i;b.dataset.region=region;b.dataset.mark=mark;
      b.style.backgroundColor=palette[region];b.style.borderTopWidth=r===0||regions[i-n]!==region?'2px':'1px';b.style.borderBottomWidth=r===n-1||regions[i+n]!==region?'2px':'1px';b.style.borderLeftWidth=c===0||regions[i-1]!==region?'2px':'1px';b.style.borderRightWidth=c===n-1||regions[i+1]!==region?'2px':'1px';
      const provisional=!!state.hypothesis&&mark!==state.hypothesis.base[i];
      if(provisional)b.dataset.provisional='true';
      b.textContent=mark===2?'🐉':mark===1?'×':'';
      b.setAttribute('aria-label','Row '+(r+1)+', column '+(c+1)+', territory '+(region+1)+' '+territoryNames[region]+', '+(mark===2?'dragon':mark===1?'excluded':'empty')+(bad.has(i)?', conflicting':'')+(provisional?', provisional':''));
      b.classList.toggle('kaedoku-conflict',bad.has(i));
      // Pointer gestures are handled on the stable grid; keyboard/assistive clicks still work.
      b.onclick=e=>{if(e.detail===0&&!gesture)cycle(i);};
      buttons.push(b);
    }
    grid.replaceChildren(...buttons);
    const focus=focusIndex??selectedFocus;if(focus!==null&&focus!==undefined&&buttons[focus])buttons[focus].focus({preventScroll:true});
    el('kaedoku-size').value=n;
    const tier=gradeFor();
    el('kaedoku-difficulty').textContent='Difficulty: '+({easy:'Easy',medium:'Moderate',hard:'Hard',fiendish:'Fiendish'}[tier]??'Unknown');
    el('kaedoku-reset').disabled=state.marks.every(m=>m===0);
    const hypothesis=!!state.hypothesis;
    el('kaedoku-try').hidden=hypothesis;
    el('kaedoku-try').disabled=won;
    el('kaedoku-hypothesis-actions').hidden=!hypothesis;
    el('kaedoku-hypothesis-status').hidden=!hypothesis;
    el('kaedoku-progress').textContent=won?(hypothesis?'This possibility solves the puzzle! Keep it to finish.':'All dragons settled. His Lordship approves!'):placed.length+' / '+n+' dragons'+(bad.size?' · Some dragons are too close or share territory.':'');
    el('kaedoku-undo').disabled=!undo.length;
    el('kaedoku-hint').disabled=won;
    if(won&&!hypothesis)queueReward();rewardFeedback();
    if(generating)setGenerating(true);
  }
  el('kaedoku-try').onclick=()=>{
    if(!state||!owner||state.hypothesis||isSolved(state.n,regionList(),dragons()))return;
    finishGesture();
    state.hypothesis={base:state.marks.slice(),undo:undo.slice()};
    undo=[];save();paint();
  };
  function endHypothesis(keep){
    if(!state?.hypothesis||!owner)return;
    finishGesture();
    const {base,undo:priorUndo}=state.hypothesis;
    delete state.hypothesis;undo=priorUndo;
    if(keep){
      if(state.marks.some((m,i)=>m!==base[i]))remember(base);
    }else state.marks=base;
    resetHint();save();paint();
  }
  el('kaedoku-keep').onclick=()=>endHypothesis(true);
  el('kaedoku-discard').onclick=()=>endHypothesis(false);
  el('kaedoku-undo').onclick=()=>{if(!state||!undo.length)return;finishGesture();state.marks=undo.pop();resetHint();save();paint()};
  el('kaedoku-reset').onclick=()=>{
    if(!state||!owner||state.marks.every(m=>m===0))return;
    finishGesture();remember(state.marks);state.marks=Array(state.n*state.n).fill(0);
    resetHint();save();paint();
  };
  el('kaedoku-new').onclick=()=>{
    if(generating)return;
    const n=Number(el('kaedoku-size').value);
    if(!state||(!state.hypothesis&&(state.marks.every(m=>!m)||isSolved(state.n,regionList(),dragons())))||window.confirm('Start another puzzle? Your current board will be replaced.'))newPuzzle(n);
    else el('kaedoku-size').value=state.n;
  };
  el('kaedoku-hint').onclick=()=>{
    if(!state)return;
    const key=puzzleId()+':'+state.marks.join('');
    if(key!==hintKey){hintKey=key;hintLevel=0;hintLayers=hintFor(state.n,regionList(),state.marks);}
    else hintLevel=Math.min(hintLevel+1,hintLayers.length-1);
    el('kaedoku-hint-text').textContent=hintLayers.slice(0,hintLevel+1).join(' ');
  };
  return {setOwner,open};
}
