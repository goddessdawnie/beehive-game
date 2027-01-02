import {conflicts, isSolved, sizes,solve,decodeLayout} from './kaedoku.js?v=20270102-kaedoku11';
import {puzzleBank,puzzleGrades} from './kaedoku-puzzles.js';
import {teachingHint,applyTeachingHint,rewardCoins,territoryNames} from './kaedoku-logic.js?v=20270102-kaedoku11';
import {createPlayTaskExchangeUI,playTaskOffers} from './play-task-exchange.js?v=20270102-kaedoku11';
import {canonicalLayout,tierForDraw,rewardTier,classifyChallenge,validateGenerated,hasBalancedTerritories,isFreshLayout,selectFallback} from './kaedoku-generate.js?v=20270102-kaedoku11';
import {readPlayMode,writePlayMode} from './play-preferences.js?v=20270102-kaedoku11';
import {generateInWorker} from './kaedoku-draw.js?v=20270102-kaedoku11';
export function createKaedokuUI({el, storage=localStorage, random=()=>Math.random(), generate=generateInWorker, taskLocation=()=> 'Anywhere', requestHelp=async()=>{throw Error('Assistance unavailable')}, claimReward=async()=>{throw Error('Reward service unavailable')}}){
  let owner=null, mode='normal', state=null, undo=[], gesture=null, preview=null, gate=null, gateBusy=false, gateEpoch=0;
  let previousConflicts=new Set();
  let meta={seen:{},pending:{},claimed:{},recent:{},generatedSeen:{}},rewardError=false,generating=false,generation=0;
  const staticKeys=new Map();
  const pulse=(pattern)=>{try{globalThis.navigator?.vibrate?.(pattern);}catch{}};
  const haptics={conflict:35,win:[30,45,65]};
  const bankKeys=n=>{if(!staticKeys.has(n))staticKeys.set(n,(puzzleBank[n]??[]).map(s=>canonicalLayout(n,s)));return staticKeys.get(n);};
  const busy=new Set();
  const grid=el('kaedoku-grid'),modeButton=el('kaedoku-mode');
  const storageKey=()=> 'beehive.kaedoku.v1.'+owner;
  const palette=['#f2aead','#eed291','#a9dbb7','#a9c8ee','#d6b5ec','#f0b9d7','#acdcd9','#e1c5aa','#d4d8a2','#f09a5a','#879bc8'];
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
      if(s.generated){const g=checkedGenerated(s.n,s.generated.layout);if(!g||g.id!==s.generated.id||g.tier!==s.generated.tier)return null;
        if(s.generated.challengeTier&&rewardTier(s.generated.challengeTier)!==g.tier)return null;}
      else if(!Number.isInteger(s.index)||s.index<0||s.index>=(puzzleBank[s.n]?.length??0))return null;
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
  const baseGradeFor=()=>state.generated?.tier??puzzleGrades[state.n][state.index];
  const gradeFor=()=>state.generated?.challengeTier??baseGradeFor();
  function checkedGenerated(n,layout){
    if(typeof layout!=='string'||layout.length!==n*n)return null;
    const solution=solve(n,decodeLayout(layout),{limit:1})[0];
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
    if(modeButton)modeButton.disabled=active;
    const status=el('kaedoku-generation');
    if(active&&!status.classList.contains('kaedoku-searching')){
      const dragon=document.createElement('span');dragon.className='kaedoku-search-dragon';dragon.setAttribute('aria-hidden','true');dragon.textContent='🐉';
      status.replaceChildren(dragon,document.createTextNode(' Kae is inspecting the next territory…'));
    }
    status.classList.toggle('kaedoku-searching',active);
  }
  async function newPuzzle(n){
    if(!owner||generating||gate||!sizes.includes(n))return;
    finishGesture();
    const token=++generation,who=owner,drawMode=mode,tier=tierForDraw(random(),n,drawMode),seed=Math.floor(random()*4294967296);
    setGenerating(true);
    const remembered=Array.isArray(meta.recent[n])?meta.recent[n]:[];
    const current=state?.n===n?layoutFor():null;
    const recent=current?[...remembered.filter(x=>x!==current),current].slice(-20):remembered.slice(-20);
    const blocked=[...bankKeys(n),...(Array.isArray(meta.generatedSeen[n])?meta.generatedSeen[n]:[])];
    let result=null;
    try{result=await generate({n,tier,seed,recent,blocked});}catch{}
    if(owner!==who||token!==generation)return;
    const validated=result?.tier===tier&&hasBalancedTerritories(n,result.layout)?checkedGenerated(n,result.layout):null;
    if(validated&&validated.tier===rewardTier(tier)&&classifyChallenge(n,result.layout,validated.tier)===tier&&!blocked.includes(validated.id.slice(('g1:'+n+':').length))&&isFreshLayout(n,result.layout,recent)){
      resetHint();
      state={n,generated:{layout:result.layout,id:validated.id,tier:validated.tier,challengeTier:tier},marks:Array(n*n).fill(0)};
      el('kaedoku-generation').textContent='';
    }else{
      const seen=Array.isArray(meta.seen[n])?meta.seen[n]:[];
      const index=selectFallback(n,tier,recent,seen,random,drawMode);
      if(index===null){
        // No sufficiently different puzzle within the mode's allowed tiers. Keep all
        // progress, proofs, and undo; a new request can try another seed.
        el('kaedoku-generation').textContent='Kae couldn’t find a fresh territory. Tap New puzzle to try again.';
        setGenerating(false);if(state)paint();else {el('kaedoku-undo').disabled=true;el('kaedoku-reset').disabled=true;el('kaedoku-hint').disabled=true;el('kaedoku-try').disabled=true;}
        return;
      }
      resetHint();
      state={n,index,marks:Array(n*n).fill(0)};
      el('kaedoku-generation').textContent='Used a saved, different puzzle when fresh generation was unavailable.';
    }
    previousConflicts=new Set();rememberSeen();undo=[];save();setGenerating(false);paint();void drainRewards();
  }
  function setOwner(who){
    if(owner===who)return;
    finishGesture();gateEpoch++;gate=null;gateBusy=false;exchange.clear();el('kaedoku-assistance').hidden=true;
    generation++;setGenerating(false);el('kaedoku-generation').textContent='';
    owner=who;mode=readPlayMode(storage,who);paintMode();state=null;undo=[];resetHint();rewardError=false;
    if(!owner){el('kaedoku-grid').replaceChildren();meta={seen:{},pending:{},claimed:{},recent:{},generatedSeen:{}};return;}
    meta=readMeta();
    state=load();if(state){undo=validUndo(state.undo,state.n);rememberSeen();previousConflicts=conflicts(state.n,regionList(),dragons());if(!state.hypothesis&&isSolved(state.n,regionList(),dragons()))state.celebrated=true;}else previousConflicts=new Set();
  }
  function open(){
    if(!owner)return;
    if(!state&&!generating)void newPuzzle(7);
    else {paint();if(state?.pendingHelp?.unresolved&&!gate)void beginHelp(state.pendingHelp.kind);}
    void drainRewards();
  }
  const regionList=()=>decodeLayout(layoutFor());
  const dragons=()=>state.marks.flatMap((m,i)=>m===2?[i]:[]);
  function remember(marks){
    undo.push(marks.slice());if(undo.length>100)undo.shift();
  }
  function resetHint(){
    preview=null;el('kaedoku-proof').hidden=true;el('kaedoku-hint-text').textContent='';
    if(state){delete state.hintGrant;delete state.pendingHelp;}
  }
  const assistanceKey=()=>puzzleId()+':'+state.marks.join('')+':'+(state.hypothesis?'trial':'normal');
  const exchange=createPlayTaskExchangeUI({root:el('kaedoku-exchange'),prefix:'kaedoku',
   onTask:slot=>{gate.slot=slot;gate.confirmation='task';paintGate();},
   onCancel:()=>{gate.confirmation=null;gate.slot=null;paintGate();},
   onReroll:()=>{gate.confirmation='reroll';paintGate();},
   onConfirm:()=>void submitHelp()});
  function paintGate(){
   const panel=el('kaedoku-assistance');panel.hidden=!gate;
   if(!gate){exchange.clear();return;}
   const {data,confirmation,slot,kind,error}=gate,benefit=kind==='hint'?'a teaching hint':'a Possibilities session';
   el('kaedoku-help-title').textContent='Unlock '+benefit;
   el('kaedoku-help-status').textContent=error??(gateBusy?'Asking the bees…':'Choose a task or spend coins. Your normal task reward still applies.');
   const pending=!!state?.pendingHelp?.unresolved;
   el('kaedoku-help-buy').hidden=!data;
   el('kaedoku-help-buy').disabled=!data||gateBusy||!!confirmation||pending||data.balance<data.coin_cost;
   el('kaedoku-help-buy').textContent=data?'Skip · '+data.coin_cost+' 🪙':'Skip';
   el('kaedoku-help-retry').hidden=!error||gateBusy;
   el('kaedoku-help-close').disabled=gateBusy||pending;
   exchange.paint({offers:data?.task_offers??[],selectedSlot:slot,captionText:'Kae proposes',canUnlock:!!data,
    disabled:gateBusy||pending,pending:gateBusy,confirmation,coinCost:data?.coin_cost,coinAffordable:!!data&&data.balance>=data.coin_cost,
    coinBenefit:benefit,taskBenefit:benefit,afterUnlock:'',canReroll:!!data,rerollCost:data?.reroll_cost,rerollAffordable:!!data&&data.balance>=data.reroll_cost});
  }
  function showProof(){
   preview=teachingHint(state.n,regionList(),state.marks);
   if(!preview)return;
   el('kaedoku-proof').hidden=false;el('kaedoku-hint-voice').textContent='🐉 '+preview.comment;
   el('kaedoku-hint-text').textContent=preview.text;
   el('kaedoku-proof-trace').hidden=!preview.traceSteps?.length;el('kaedoku-proof-trace').open=false;
   el('kaedoku-proof-steps').replaceChildren(...(preview.traceSteps??[]).map(line=>{const item=document.createElement('li');item.textContent=line;return item;}));
   paint();
   el('kaedoku-hint-text').scrollIntoView({block:'nearest',behavior:'auto'});
  }
  function startHypothesis(){
   finishGesture();resetHint();state.hypothesis={base:state.marks.slice(),undo:undo.slice()};
   undo=[];save();paint();
  }
  function grantHelp(){
   const kind=gate.kind;gate=null;gateBusy=false;delete state.pendingHelp;paintGate();
   if(kind==='hint'){state.hintGrant=assistanceKey();save();showProof();}
   else startHypothesis();
  }
  async function callHelp(action,extra={}){
   if(!gate||gateBusy||!owner)return;
   const who=owner,epoch=gateEpoch,id=state.pendingHelp.id;
   gateBusy=true;gate.error=null;paintGate();paint();
   try{
    const data=await requestHelp({owner:who,action,instance:id,location:state.pendingHelp.location,...extra});
    if(owner!==who||epoch!==gateEpoch||!gate)return;
    if(!data||data.instance!==id||typeof data.granted!=='boolean')throw Error('Assistance receipt unavailable');
    if(data.granted){grantHelp();return;}
    state.pendingHelp.unresolved=false;delete state.pendingHelp.rerollId;
    gate.data={...data,task_offers:playTaskOffers(data.task_offers)};gate.confirmation=null;gate.slot=null;save();
   }catch(error){
    if(owner!==who||epoch!==gateEpoch||!gate)return;
    gate.error=error?.message||'Could not reach the bees. Retry safely.';
    gate.confirmation=null;gate.slot=null;
   }finally{
    if(owner===who&&epoch===gateEpoch){gateBusy=false;paintGate();paint();}
   }
  }
  async function beginHelp(kind){
   if(!state||!owner||generating||gate||isSolved(state.n,regionList(),dragons()))return;
   if(kind==='hint'&&state.hintGrant===assistanceKey()){showProof();return;}
   if(kind==='hint'&&!teachingHint(state.n,regionList(),state.marks))return;
   finishGesture();preview=null;el('kaedoku-proof').hidden=true;
   const key=assistanceKey();
   if(state.pendingHelp?.kind!==kind||state.pendingHelp?.key!==key){
    state.pendingHelp={kind,key,id:kind+':'+crypto.randomUUID(),location:taskLocation(),unresolved:false};
   }
   gateEpoch++;gate={kind,data:null,confirmation:null,slot:null,error:null};save();
   paintGate();paint();el('kaedoku-assistance').scrollIntoView({block:'nearest',behavior:'auto'});await callHelp('prepare');
  }
  async function submitHelp(){
   if(!gate?.data||gateBusy||state.pendingHelp.unresolved)return;
   const {data,slot,confirmation}=gate;
   if(confirmation==='reroll'){
    const id=state.pendingHelp.rerollId??crypto.randomUUID();state.pendingHelp.rerollId=id;save();
    await callHelp('reroll',{cost:data.reroll_cost,menuVersion:data.menu_version,rerollId:id});
   }else if(confirmation==='task'||confirmation==='coins'){
    state.pendingHelp.unresolved=true;save();
    await callHelp(confirmation==='task'?'task':'buy',{slot,cost:confirmation==='coins'?data.coin_cost:null,menuVersion:data.menu_version});
   }
  }
  el('kaedoku-help-buy').onclick=()=>{if(gate&&!gateBusy){gate.confirmation='coins';paintGate();}};
  el('kaedoku-help-retry').onclick=()=>void callHelp('prepare');
  el('kaedoku-help-close').onclick=()=>{
   if(!gate||gateBusy||state.pendingHelp.unresolved)return;
   gateEpoch++;gate=null;paintGate();paint();
  };
  el('kaedoku-close-hint').onclick=()=>{preview=null;el('kaedoku-proof').hidden=true;paint();};
  el('kaedoku-apply-hint').onclick=()=>{
   if(!state||!preview||state.hintGrant!==assistanceKey()||gate)return;
   remember(state.marks);state.marks=applyTeachingHint(state.marks,preview);resetHint();save();paint();
  };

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
        if(!layout||!rewardCoins(grade)||dynamic&&validation?.id!==id||!Array.isArray(solution)||new Set(solution).size!==n||solution.some(i=>!Number.isInteger(i)||i<0||i>=n*n)||!isSolved(n,decodeLayout(layout),solution)){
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
    const id=puzzleId(),coins=rewardCoins(baseGradeFor());
    if(!coins||meta.claimed[id]||meta.pending[id])return;
    meta.pending[id]=state.generated?{layout:layoutFor(),solution:dragons()}:dragons();saveMeta();void drainRewards();
  }
  el('kaedoku-retry-reward').onclick=()=>void drainRewards();
  window.addEventListener('online',()=>void drainRewards());
  function cycle(index){
    if(!state||!owner||generating||gate)return;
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
    if(!state||!owner||generating||gate||gesture||!e.isPrimary||e.button!==0)return;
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
    grid.style.setProperty('--kaedoku-size',n);grid.dataset.size=n;
    const selectedFocus=grid.contains(document.activeElement)?Number(document.activeElement.dataset.cell):null;
    const buttons=[];
    for(let i=0;i<n*n;i++){
      const r=Math.floor(i/n),c=i%n,region=regions[i],mark=state.marks[i];
      const b=document.createElement('button');b.type='button';b.className='kaedoku-cell';b.dataset.cell=i;b.dataset.region=region;b.dataset.mark=mark;
      b.style.backgroundColor=palette[region];b.style.borderTopWidth=r===0||regions[i-n]!==region?'2px':'1px';b.style.borderBottomWidth=r===n-1||regions[i+n]!==region?'2px':'1px';b.style.borderLeftWidth=c===0||regions[i-1]!==region?'2px':'1px';b.style.borderRightWidth=c===n-1||regions[i+1]!==region?'2px':'1px';
      const provisional=!!state.hypothesis&&mark!==state.hypothesis.base[i];
      if(provisional)b.dataset.provisional='true';
      b.textContent=mark===2?'🐉':mark===1?'×':'';
      if(preview){
       const target=preview.remove.includes(i)||preview.place.includes(i)||preview.clear.includes(i);
       const relevant=preview.focus.includes(i)||target;
       b.classList.toggle('kaedoku-proof-dim',!relevant);
       if(relevant)b.dataset.proof='focus';
       if(preview.consequences.includes(i)){b.dataset.proof='consequence';b.textContent='⊗';}
       if(preview.remove.includes(i)){b.dataset.proof='exclude';b.textContent='⊗';}
       if(preview.place.includes(i)){b.dataset.proof='place';b.textContent='🐉?';}
       if(preview.clear.includes(i)){b.dataset.proof='clear';}
       if(preview.assume===i){b.dataset.proof='assume';b.textContent='🐉?';}
      }
      b.setAttribute('aria-label','Row '+(r+1)+', column '+(c+1)+', territory '+(region+1)+' '+territoryNames[region]+', '+(mark===2?'dragon':mark===1?'excluded':'empty')+(bad.has(i)?', conflicting':'')+(provisional?', provisional':'')+(b.dataset.proof?', hint '+b.dataset.proof:''));
      b.classList.toggle('kaedoku-conflict',bad.has(i));
      // Pointer gestures are handled on the stable grid; keyboard/assistive clicks still work.
      b.onclick=e=>{if(e.detail===0&&!gesture)cycle(i);};
      buttons.push(b);
    }
    grid.replaceChildren(...buttons);
    const focus=focusIndex??selectedFocus;if(focus!==null&&focus!==undefined&&buttons[focus])buttons[focus].focus({preventScroll:true});
    el('kaedoku-size').value=n;
    const tier=gradeFor();
    el('kaedoku-difficulty').textContent='Difficulty: '+({easy:'Easy',medium:'Moderate',hard:'Hard',fiendish:'Fiendish',nefarious:'Nefarious',diabolical:'Diabolical'}[tier]??'Unknown');
    el('kaedoku-reset').disabled=state.marks.every(m=>m===0);
    const hypothesis=!!state.hypothesis;
    el('kaedoku-try').hidden=hypothesis;
    el('kaedoku-try').disabled=won;
    el('kaedoku-hypothesis-actions').hidden=!hypothesis;
    el('kaedoku-hypothesis-status').hidden=!hypothesis;
    const newWin=won&&!hypothesis&&!state.celebrated;
    if(newWin){state.celebrated=true;save();pulse(haptics.win);}
    else if(!hypothesis&&[...bad].some(i=>!previousConflicts.has(i)))pulse(haptics.conflict);
    previousConflicts=bad;
    el('kaedoku-progress').classList.toggle('kaedoku-celebration',newWin);
    el('kaedoku-progress').textContent=won?(hypothesis?'This possibility solves the puzzle! Keep it to finish.':(tier==='diabolical'?'Diabolical conquered. His Lordship demands a recount.':tier==='nefarious'?'Nefarious conquered. His Lordship is almost speechless.':tier==='fiendish'?'All dragons settled. A fiendish conquest! His Lordship is grudgingly impressed.':'All dragons settled. His Lordship approves!')):placed.length+' / '+n+' dragons'+(bad.size?' · Some dragons are too close or share territory.':'');
    el('kaedoku-undo').disabled=!undo.length;
    el('kaedoku-hint').disabled=won;
    if(won&&!hypothesis)queueReward();rewardFeedback();
    if(generating)setGenerating(true);
    else {
     grid.inert=!!gate;grid.setAttribute('aria-busy',String(!!gateBusy));
     for(const id of ['new','size','keep','discard'])el('kaedoku-'+id).disabled=!!gate;
     if(modeButton)modeButton.disabled=!!gate;
     if(gate)for(const id of ['undo','reset','hint','try'])el('kaedoku-'+id).disabled=true;
    }
  }
  el('kaedoku-try').onclick=()=>{if(state&&!state.hypothesis)void beginHelp('possibility');};
  function endHypothesis(keep){
    if(!state?.hypothesis||!owner||gate)return;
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
  el('kaedoku-undo').onclick=()=>{if(!state||!undo.length||gate)return;finishGesture();state.marks=undo.pop();resetHint();save();paint()};
  el('kaedoku-reset').onclick=()=>{
    if(!state||!owner||gate||state.marks.every(m=>m===0))return;
    finishGesture();remember(state.marks);state.marks=Array(state.n*state.n).fill(0);
    resetHint();save();paint();
  };
  function paintMode(){
    if(!modeButton)return;
    const relaxing=mode==='relaxing';
    modeButton.setAttribute('aria-pressed',String(relaxing));
    modeButton.textContent='Relaxing: '+(relaxing?'On':'Off');
  }
  if(modeButton)modeButton.onclick=()=>{
    if(!owner||generating||gate)return;
    const next=mode==='relaxing'?'normal':'relaxing';
    if(writePlayMode(storage,owner,next)){mode=next;paintMode();}
    else el('kaedoku-generation').textContent='Could not save your play preference on this device.';
  };
  el('kaedoku-new').onclick=()=>{
    if(generating||gate)return;
    const n=Number(el('kaedoku-size').value);
    if(!state||(!state.hypothesis&&(state.marks.every(m=>!m)||isSolved(state.n,regionList(),dragons())))||window.confirm('Start another puzzle? Your current board will be replaced.'))newPuzzle(n);
    else el('kaedoku-size').value=state.n;
  };
  el('kaedoku-hint').onclick=()=>void beginHelp('hint');
  return {setOwner,open};
}

