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
 {name:'Peridot',hex:'#b2d83b',shade:'#647d13',light:'#f5ffc0',shape:'oval'}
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
export const boardKey=board=>board.map(stack=>stack.join('')).sort().join('|');

export const maxExtraSlots=grade=>grade==='Diabolical'?2:1;
export const winCoins=(grade,slots=0)=>slots?1:grade==='Diabolical'?5:grade==='Fiendish'?2:1;
