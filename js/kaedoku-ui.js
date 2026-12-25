import {solve, conflicts, isSolved, toggleCell, sizes} from './kaedoku.js';
import {puzzleBank} from './kaedoku-puzzles.js';
export function createKaedokuUI({el, storage=localStorage, random=Math.random}){
  let owner=null, state=null, mode=1, undo=[];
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
    let index=state?.n===n?(state.index+1)%puzzleBank[n].length:Math.floor(random()*puzzleBank[n].length);
    state={n,index,marks:Array(n*n).fill(0)};
    undo=[];save();paint();
  }
  function setOwner(who){
    if(owner===who)return;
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
  function change(index, value){
    if(!state||!owner)return;
    undo.push(state.marks.slice());if(undo.length>100)undo.shift();
    state.marks=toggleCell(state.marks,index,value);save();paint(index);
  }
  function paint(focusIndex){
    if(!state)return;
    const n=state.n,regions=regionList(),placed=dragons(),bad=conflicts(n,regions,placed),won=isSolved(n,regions,placed);
    const grid=el('kaedoku-grid');grid.style.setProperty('--kaedoku-size',n);
    const selectedFocus=grid.contains(document.activeElement)?Number(document.activeElement.dataset.cell):null;
    const buttons=[];
    for(let i=0;i<n*n;i++){
      const r=Math.floor(i/n),c=i%n,region=regions[i],mark=state.marks[i];
      const b=document.createElement('button');b.type='button';b.className='kaedoku-cell';b.dataset.cell=i;b.dataset.region=region;b.dataset.mark=mark;
      b.style.backgroundColor=palette[region];b.style.borderTopWidth=r===0||regions[i-n]!==region?'2px':'1px';b.style.borderBottomWidth=r===n-1||regions[i+n]!==region?'2px':'1px';b.style.borderLeftWidth=c===0||regions[i-1]!==region?'2px':'1px';b.style.borderRightWidth=c===n-1||regions[i+1]!==region?'2px':'1px';
      b.textContent=mark===2?'🐉':mark===1?'×':'';
      b.setAttribute('aria-label','Row '+(r+1)+', column '+(c+1)+', territory '+(region+1)+', '+(mark===2?'dragon':mark===1?'excluded':'empty')+(bad.has(i)?', conflicting':''));
      b.classList.toggle('kaedoku-conflict',bad.has(i));b.onclick=()=>change(i,mode);
      b.addEventListener('contextmenu',e=>{e.preventDefault();change(i,mode===1?2:1)});
      buttons.push(b);
    }
    grid.replaceChildren(...buttons);
    const focus=focusIndex??selectedFocus;if(focus!==null&&focus!==undefined&&buttons[focus])buttons[focus].focus({preventScroll:true});
    el('kaedoku-size').value=n;
    el('kaedoku-progress').textContent=won?'All dragons settled. His Lordship approves!':placed.length+' / '+n+' dragons'+(bad.size?' · Some dragons are too close or share territory.':'');
    el('kaedoku-undo').disabled=!undo.length;
    el('kaedoku-hint').disabled=won;
    el('kaedoku-mode-cross').setAttribute('aria-pressed',String(mode===1));el('kaedoku-mode-dragon').setAttribute('aria-pressed',String(mode===2));
  }
  el('kaedoku-mode-cross').onclick=()=>{mode=1;paint()};
  el('kaedoku-mode-dragon').onclick=()=>{mode=2;paint()};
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
