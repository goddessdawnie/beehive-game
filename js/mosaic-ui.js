import {kaeMosaic as art} from './mosaic-art.js';
import {EMPTY,HISTORY_LIMIT,trayCounts,fixed,placedCount,scramble,move,restoreSave} from './mosaic.js';

export function createMosaicUI({el, storage=localStorage, random=Math.random}) {
  let owner=null, state=null, selected=EMPTY, groups=true, zoom=false, focusIndex=0, cells=[], swatches=[], saveWarning='', message='';
  const grid=el('mosaic-grid'), tray=el('mosaic-tray'), viewport=el('mosaic-viewport');
  const key=()=> 'beehive.mosaic.v1.'+owner;
  const colorName=color=>art.colors[color].name;
  const pixelText=count=>count+' '+(count===1?'pixel':'pixels');
  function save(){
    if(!owner||!state)return;
    try{storage.setItem(key(),JSON.stringify({art:art.id,...state}));saveWarning='';}
    catch{saveWarning='Progress could not be saved on this device.';}
  }
  function remember(){
    state.undo.push(state.board.slice());
    if(state.undo.length>HISTORY_LIMIT)state.undo.shift();
  }
  function newState(){
    const seed=Math.floor(random()*0x100000000)>>>0;
    state={seed,board:scramble(art,seed),undo:[]};save();
  }
  function setOwner(who){
    if(owner===who)return;
    owner=who;state=null;selected=EMPTY;groups=true;zoom=false;focusIndex=0;message='';saveWarning='';
    grid.replaceChildren();tray.replaceChildren();cells=[];swatches=[];
    viewport.classList.remove('mosaic-zoomed');viewport.scrollLeft=viewport.scrollTop=0;
    el('mosaic-progress').textContent='';el('mosaic-status').textContent='';el('mosaic-save').textContent='';
    if(!owner)return;
    try{state=restoreSave(art,storage.getItem(key()));}catch{saveWarning='Progress could not be loaded on this device.';}
    if(!el('play-mosaic').classList.contains('hidden'))open();
  }
  function build(){
    grid.style.setProperty('--mosaic-width',art.width);
    grid.style.setProperty('--mosaic-zoom-width',art.width*24+'px');
    const boardFragment=document.createDocumentFragment();
    cells=art.target.map((_,i)=>{
      const node=document.createElement('button');
      node.type='button';node.className='mosaic-cell';node.dataset.cell=i;
      node.tabIndex=i===focusIndex?0:-1;
      node.addEventListener('click',()=>tap(i));
      node.addEventListener('focus',()=>{if(cells[focusIndex])cells[focusIndex].tabIndex=-1;focusIndex=i;node.tabIndex=0;});
      boardFragment.append(node);return node;
    });
    grid.replaceChildren(boardFragment);
    const trayFragment=document.createDocumentFragment();
    swatches=art.colors.map(({name,hex},color)=>{
      const node=document.createElement('button');node.type='button';node.className='mosaic-swatch';node.dataset.color=color;
      const chip=document.createElement('span');chip.className='mosaic-chip';chip.style.backgroundColor=hex;chip.setAttribute('aria-hidden','true');
      const count=document.createElement('span');count.className='mosaic-count';node.append(chip,count);
      node.addEventListener('click',()=>{if(!state||!trayCounts(art,state.board)[color])return;selected=selected===color?EMPTY:color;message=selected===EMPTY?'Color deselected.':'Tap an outlined destination for '+name.toLowerCase()+'.';paint();});
      trayFragment.append(node);return {node,count};
    });
    tray.replaceChildren(trayFragment);
    const preview=el('mosaic-preview');preview.width=art.width;preview.height=art.height;
    const context=preview.getContext('2d');
    art.target.forEach((color,i)=>{context.fillStyle=art.colors[color].hex;context.fillRect(i%art.width,Math.floor(i/art.width),1,1);});
  }
  function open(){
    if(!owner)return;
    if(!state)newState();
    if(!cells.length)build();
    paint();
  }
  function paint(){
    if(!state||!cells.length)return;
    const held=trayCounts(art,state.board),count=placedCount(art,state.board);
    if(selected!==EMPTY&&!held[selected])selected=EMPTY;
    for(const [i,node] of cells.entries()){
      const color=state.board[i],target=art.target[i],correct=fixed(art,state.board,i),empty=color===EMPTY;
      node.dataset.color=color;node.dataset.target=target;
      node.dataset.state=correct?'fixed':empty?'empty':'loose';
      node.dataset.destination=String(!correct&&target===selected);
      node.style.setProperty('--pixel-color',art.colors[empty?target:color].hex);
      node.setAttribute('aria-label','Row '+(Math.floor(i/art.width)+1)+', column '+(i%art.width+1)+': '+(correct?colorName(color)+' placed':empty?'empty '+colorName(target)+' slot':colorName(color)+' bead; '+colorName(target)+' destination'));
    }
    swatches.forEach(({node,count},color)=>{
      node.disabled=!held[color];node.setAttribute('aria-pressed',String(selected===color));
      node.setAttribute('aria-label',colorName(color)+', '+pixelText(held[color]));
      count.textContent=held[color];node.title=colorName(color);
    });
    el('mosaic-progress').textContent=count===art.target.length?'Kae restored!':count+' / '+art.target.length+' placed';
    el('mosaic-meter').value=count;el('mosaic-meter').max=art.target.length;
    el('mosaic-tray-count').textContent=pixelText(held.reduce((a,b)=>a+b,0));
    el('mosaic-undo').disabled=!state.undo.length;
    const initial=scrambleInitial();
    el('mosaic-restart').disabled=state.board.every((color,i)=>color===initial[i]);
    el('mosaic-groups').textContent=groups?'Groups':'Single';
    el('mosaic-groups').setAttribute('aria-pressed',String(groups));
    el('mosaic-zoom').textContent=zoom?'Fit':'Zoom';
    el('mosaic-zoom').setAttribute('aria-pressed',String(zoom));
    el('mosaic-status').textContent=count===art.target.length?'All colors are home.':message||'Tap a raised bead to move its color into the tray.';
    el('mosaic-save').textContent=saveWarning;
  }
  // Restart reconstructs the same permutation, and is itself undoable.
  const scrambleInitial=()=>scramble(art,state.seed);
  function tap(index){
    if(!state)return;
    const next=move(art,state.board,index,selected,groups);
    if(!next){
      if(!fixed(art,state.board,index)){
        message='Select '+colorName(art.target[index]).toLowerCase()+' from the tray to fill this spot.';paint();
      }
      return;
    }
    remember();state.board=next.board;selected=next.selected;
    message=next.action==='lift'?'Lifted '+pixelText(next.count)+' · tap an outlined destination.':'Placed '+pixelText(next.count)+(selected===EMPTY?'.':' · keep placing this color.');
    save();paint();
  }
  grid.addEventListener('keydown',event=>{
    const i=focusIndex,x=i%art.width,y=Math.floor(i/art.width);
    const next={ArrowLeft:x>0?i-1:i,ArrowRight:x<art.width-1?i+1:i,ArrowUp:y>0?i-art.width:i,ArrowDown:y<art.height-1?i+art.width:i}[event.key];
    if(next===undefined)return;
    event.preventDefault();cells[next]?.focus();
  });
  el('mosaic-undo').onclick=()=>{
    if(!state?.undo.length)return;
    state.board=state.undo.pop();selected=EMPTY;message='Last move undone.';save();paint();
  };
  el('mosaic-restart').onclick=()=>{
    if(!state)return;
    remember();state.board=scrambleInitial();selected=EMPTY;message='Original scramble restored. Undo is available.';save();paint();
  };
  el('mosaic-groups').onclick=()=>{groups=!groups;message=groups?'Move connected matching groups.':'Move one pixel at a time.';paint();};
  el('mosaic-zoom').onclick=()=>{zoom=!zoom;viewport.classList.toggle('mosaic-zoomed',zoom);if(!zoom){viewport.scrollTop=0;viewport.scrollLeft=0;}paint();};
  return {setOwner,open};
}
