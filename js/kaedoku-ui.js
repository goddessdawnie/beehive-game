import {solve, conflicts, isSolved, toggleCell, sizes} from './kaedoku.js';
import {puzzleBank} from './kaedoku-puzzles.js';
export function createKaedokuUI({el, storage=localStorage, random=Math.random}){
  let owner=null, state=null, undo=[], gesture=null;
  const grid=el('kaedoku-grid');
  const storageKey=()=> 'beehive.kaedoku.v1.'+owner;
  const palette=['#f2aead','#eed291','#a9dbb7','#a9c8ee','#d6b5ec','#f0b9d7','#acdcd9','#e1c5aa','#d4d8a2'];
  function save(){
    if(!owner||!state)return;
    try{storage.setItem(storageKey(),JSON.stringify({...state,undo:undo.slice(-100)}));}catch{}
  }
  function load(){
    try{
      const s=JSON.parse(storage.getItem(storageKey()));
      if(!s||!sizes.includes(s.n)||!Number.isInteger(s.index)||s.index<0||s.index>=puzzleBank[s.n].length||!Array.isArray(s.marks)||s.marks.length!==s.n*s.n||s.marks.some(m=>![0,1,2].includes(m)))return null;
      return s;
    }catch{return null}
  }
  function newPuzzle(n){
    if(!sizes.includes(n))return;
    finishGesture();
    let index=state?.n===n?(state.index+1)%puzzleBank[n].length:Math.floor(random()*puzzleBank[n].length);
    state={n,index,marks:Array(n*n).fill(0)};
    undo=[];save();paint();
  }
  function setOwner(who){
    if(owner===who)return;
    finishGesture();
    owner=who;state=null;undo=[];
    if(!owner){el('kaedoku-grid').replaceChildren();return;}
    state=load();if(state){undo=Array.isArray(state.undo)?state.undo.filter(x=>Array.isArray(x)&&x.length===state.n*state.n&&x.every(m=>[0,1,2].includes(m))).slice(-100):[];}
  }
  function open(){
    if(!owner)return;
    if(!state)newPuzzle(7);
    else paint();
  }
  const regionList=()=>[...puzzleBank[state.n][state.index]].map(Number);
  const dragons=()=>state.marks.flatMap((m,i)=>m===2?[i]:[]);
  function remember(marks){
    undo.push(marks.slice());if(undo.length>100)undo.shift();
  }
  function change(index, value){
    if(!state||!owner)return;
    remember(state.marks);
    state.marks=toggleCell(state.marks,index,value);save();paint(index);
  }
  function cycle(index){
    if(!state||!owner)return;
    remember(state.marks);
    state.marks[index]=(state.marks[index]+1)%3;
    save();paint(index);
  }
  function hit(x,y){
    const cell=document.elementFromPoint(x,y)?.closest('.kaedoku-cell');
    return cell&&grid.contains(cell)?Number(cell.dataset.cell):null;
  }
  function markCross(index){
    if(index===null||state.marks[index]!==0)return false;
    if(!gesture.changed){remember(state.marks);gesture.changed=true;}
    state.marks[index]=1;return true;
  }
  function extendGesture(x,y){
    const g=gesture;
    if(!g||!state)return;
    const target=hit(x,y);
    let updated=false;
    if(!g.dragging&&(Math.hypot(x-g.startX,y-g.startY)>=8||(target!==null&&target!==g.start))){
      g.dragging=true;
      updated=markCross(g.start);
    }
    if(g.dragging){
      // Sample the travelled segment so fast swipes cannot skip narrow cells.
      const steps=Math.max(1,Math.ceil(Math.hypot(x-g.x,y-g.y)/Math.max(2,grid.clientWidth/state.n/4)));
      for(let j=1;j<=steps;j++)updated=markCross(hit(g.x+(x-g.x)*j/steps,g.y+(y-g.y)*j/steps))||updated;
      if(updated){save();paint();}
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
    if(!state||!owner||gesture||!e.isPrimary||e.button!==0)return;
    const index=hit(e.clientX,e.clientY);
    if(index===null)return;
    gesture={id:e.pointerId,start:index,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,dragging:false,changed:false};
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
      b.textContent=mark===2?'🐉':mark===1?'×':'';
      b.setAttribute('aria-label','Row '+(r+1)+', column '+(c+1)+', territory '+(region+1)+', '+(mark===2?'dragon':mark===1?'excluded':'empty')+(bad.has(i)?', conflicting':''));
      b.classList.toggle('kaedoku-conflict',bad.has(i));
      // Pointer gestures are handled on the stable grid; keyboard/assistive clicks still work.
      b.onclick=e=>{if(e.detail===0&&!gesture)cycle(i);};
      buttons.push(b);
    }
    grid.replaceChildren(...buttons);
    const focus=focusIndex??selectedFocus;if(focus!==null&&focus!==undefined&&buttons[focus])buttons[focus].focus({preventScroll:true});
    el('kaedoku-size').value=n;
    el('kaedoku-progress').textContent=won?'All dragons settled. His Lordship approves!':placed.length+' / '+n+' dragons'+(bad.size?' · Some dragons are too close or share territory.':'');
    el('kaedoku-undo').disabled=!undo.length;
    el('kaedoku-hint').disabled=won;
  }
  el('kaedoku-undo').onclick=()=>{if(!state||!undo.length)return;state.marks=undo.pop();save();paint()};
  el('kaedoku-new').onclick=()=>{
    const n=Number(el('kaedoku-size').value);
    if(!state||state.marks.every(m=>!m)||isSolved(state.n,regionList(),dragons())||window.confirm('Start another puzzle? Your current board will be replaced.'))newPuzzle(n);
    else el('kaedoku-size').value=state.n;
  };
  el('kaedoku-hint').onclick=()=>{
    if(!state)return;
    const solution=solve(state.n,regionList(),{limit:1})[0];
    if(!solution)return;
    const wrong=dragons().find(i=>!solution.includes(i));
    if(wrong!==undefined){change(wrong,2);el('kaedoku-progress').textContent='Hint: removed a misplaced dragon.';return;}
    const next=solution.find(i=>state.marks[i]!==2);
    if(next!==undefined){change(next,2);if(!isSolved(state.n,regionList(),dragons()))el('kaedoku-progress').textContent='Hint: one more dragon settled.';}
  };
  return {setOwner,open};
}
