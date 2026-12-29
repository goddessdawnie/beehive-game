// Original four-slot gem sorting rules. Stacks are bottom-to-top.
export const CAPACITY=4;
export const GEMS=Object.freeze([
 {name:'Ruby',hex:'#ed476c',shade:'#8c153d',light:'#ffd2d8',shape:'heart'},
 {name:'Sapphire',hex:'#389ff9',shade:'#17549e',light:'#bfe9ff',shape:'kite'},
 {name:'Amber',hex:'#f5b928',shade:'#9c5d08',light:'#fff3b0',shape:'hex'},
 {name:'Emerald',hex:'#36cc86',shade:'#176248',light:'#cbffdc',shape:'oct'},
 {name:'Amethyst',hex:'#ba6cf4',shade:'#6d269f',light:'#f3d3ff',shape:'oval'},
 {name:'Coral',hex:'#ff843c',shade:'#ad411c',light:'#ffe0ba',shape:'hex'},
 {name:'Pearl',hex:'#e7f0ed',shade:'#7a969e',light:'#ffffff',shape:'oct'},
 {name:'Turquoise',hex:'#26d2d3',shade:'#10747d',light:'#c8ffff',shape:'kite'},
 {name:'Peridot',hex:'#b2d83b',shade:'#647d13',light:'#f5ffc0',shape:'oval'},
 {name:'Onyx',hex:'#565968',shade:'#1d2029',light:'#b5bbca',shape:'square'},
 {name:'Rose quartz',hex:'#f3abd3',shade:'#ad5f9c',light:'#ffe7f3',shape:'drop'},
 {name:"Tiger's eye",hex:'#a76a36',shade:'#603719',light:'#e2b67b',shape:'shield'}
]);
export const completed=stack=>stack.length===CAPACITY&&stack.every(c=>c===stack[0]);
export const solved=board=>board.every(stack=>!stack.length||completed(stack));
export const cloneBoard=board=>board.map(stack=>stack.slice());
export function transfer(board,from,to){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from===to||from<0||to<0||from>=board.length||to>=board.length)return null;
 const source=board[from],destination=board[to];
 if(!source.length||completed(source)||destination.length===CAPACITY)return null;
 const color=source.at(-1);
 if(destination.length&&destination.at(-1)!==color)return null;
 let run=1;
 while(run<source.length&&source[source.length-run-1]===color)run++;
 const count=Math.min(run,CAPACITY-destination.length);
 const next=cloneBoard(board);
 next[to].push(...next[from].splice(-count));
 return {board:next,count,color};
}
export function replay(level,moves,boosted=false){
 if(!Array.isArray(moves)||moves.length>4096)return null;
 let board=cloneBoard(level.board);
 for(let i=0;i<(boosted===2?2:boosted?1:0);i++)board.push([]);
 for(const move of moves){
  if(!Array.isArray(move)||move.length!==2)return null;
  const next=transfer(board,...move);
  if(!next)return null;
  board=next.board;
 }
 return board;
}
export function movable(board,from){
 return board.some((_,to)=>transfer(board,from,to));
}
export function hasMoves(board){
 // Moving a whole, uniform stack to another empty compartment only renames
 // the stack; it cannot create a usable new space.
 return board.some((source,from)=>source.length&&!completed(source)&&board.some((dest,to)=>{
  if(!dest.length&&source.every(c=>c===source[0]))return false;
  return !!transfer(board,from,to);
 }));
}
export const boardKey=board=>board.map(stack=>stack.join(',')).sort().join('|');

export const maxExtraSlots=grade=>['Diabolical','Nefarious'].includes(grade)?2:1;
export const winCoins=(grade,slots=0)=>slots?1:['Diabolical','Nefarious'].includes(grade)?5:grade==='Fiendish'?2:1;

// Concealment is presentation only. The original board and deterministic
// move/proof rules remain authoritative. Unknown matching gems can travel
// with the exposed run and become visible in their destination.
export function initialVisibility(level){
 const veil=level.veil??0;
 let state=(level.seed^Math.imul((level.attempt??0)+1,0x9e3779b1))>>>0;
 const result=level.board.map(stack=>stack.map((_,i)=>{
  if(i===stack.length-1||completed(stack)||veil===0)return true;
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return veil===1&&state>=0x80000000;
 }));
 // Partial concealment always has at least one hidden and one visible
 // buried gem (even on an unusually homogeneous pseudorandom mask).
 if(veil===1){
  const buried=result.flatMap((stack,s)=>stack.slice(0,-1).map((visible,i)=>({s,i,visible})));
  if(buried.length>1){
   if(buried.every(x=>x.visible))result[buried[0].s][buried[0].i]=false;
   else if(buried.every(x=>!x.visible))result[buried[0].s][buried[0].i]=true;
  }
 }
 return result;
}
export function replayVisible(level,moves,boosted=false){
 if(!Array.isArray(moves)||moves.length>4096)return null;
 let board=cloneBoard(level.board),visible=initialVisibility(level);
 for(let i=0;i<(boosted===2?2:boosted?1:0);i++){board.push([]);visible.push([]);}
 for(const move of moves){
  if(!Array.isArray(move)||move.length!==2)return null;
  const [from,to]=move,next=transfer(board,from,to);
  if(!next)return null;
  visible[from].splice(-next.count);visible[to].push(...Array(next.count).fill(true));
  if(visible[from].length)visible[from][visible[from].length-1]=true;
  if(completed(next.board[to]))visible[to].fill(true);
  if(completed(next.board[from]))visible[from].fill(true);
  board=next.board;
 }
 return {board,visible};
}
