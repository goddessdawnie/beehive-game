// Pure puzzle rules: the tray is the difference between the artwork's
// inventory and the board. There is no second mutable color inventory.
export const EMPTY = -1;
export const HISTORY_LIMIT = 100;
export function inventory(art, board = art.target) {
  const counts = Array(art.colors.length).fill(0);
  for (const color of board) if (color !== EMPTY) counts[color]++;
  return counts;
}
export function trayCounts(art, board) {
  const used = inventory(art, board);
  return inventory(art).map((count, color) => count - used[color]);
}
export function validBoard(art, board) {
  return Array.isArray(board) && board.length === art.target.length &&
    [...board].every(color => Number.isInteger(color) && color >= EMPTY && color < art.colors.length) &&
    trayCounts(art, board).every(count => count >= 0);
}
export const fixed = (art, board, i) => board[i] === art.target[i];
export const placedCount = (art, board) => board.reduce((total, _, i) => total + Number(fixed(art, board, i)), 0);
export function scramble(art, seed) {
  // Shuffle spatial 2x2 blocks, not individual confetti pixels. This keeps
  // useful same-color groups without creating or destroying a single bead.
  // Art dimensions are even; edge blocks also work on odd dimensions by
  // shuffling only blocks with the same shape.
  let value = seed >>> 0;
  const random = () => {
    value = (value + 0x6D2B79F5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const byShape = new Map();
  for (let row=0; row<art.height; row+=2) for (let col=0; col<art.width; col+=2) {
    const indices = [];
    for (let y=row; y<Math.min(row+2,art.height); y++)
      for (let x=col; x<Math.min(col+2,art.width); x++) indices.push(y*art.width+x);
    const shape = Math.min(2,art.width-col)+'x'+Math.min(2,art.height-row);
    if (!byShape.has(shape)) byShape.set(shape, []);
    byShape.get(shape).push(indices);
  }
  const board = art.target.slice();
  for (const blocks of byShape.values()) {
    const sources = blocks.slice();
    for (let i=sources.length-1; i>0; i--) {
      const j = Math.floor(random()*(i+1));
      [sources[i], sources[j]] = [sources[j], sources[i]];
    }
    blocks.forEach((block,i) => block.forEach((destination,j) => board[destination]=art.target[sources[i][j]]));
  }
  if (placedCount(art,board) === board.length) {
    const j = board.findIndex(color => color !== board[0]);
    if (j !== -1) [board[0],board[j]] = [board[j],board[0]];
  }
  return board;
}
function neighbors(art, index) {
  const x=index%art.width, y=Math.floor(index/art.width);
  return [x>0?index-1:-1,x<art.width-1?index+1:-1,y>0?index-art.width:-1,y<art.height-1?index+art.width:-1].filter(i=>i>=0);
}
function connected(art, start, matches, limit=Infinity) {
  if (!matches(start) || limit<=0) return [];
  const found=[start], seen=new Set(found);
  for(let cursor=0;cursor<found.length && found.length<limit;cursor++){
    for(const next of neighbors(art,found[cursor])){
      if(seen.has(next)||!matches(next))continue;
      seen.add(next);found.push(next);
      if(found.length===limit)break;
    }
  }
  return found;
}
// One tap is one atomic undoable move. Matching destination color takes
// precedence over lifting; displaced incorrect beads return to the tray.
export function move(art, board, index, selected = EMPTY, groups = true) {
  if (!Number.isInteger(index) || index<0 || index>=board.length || fixed(art,board,index)) return null;
  const limit=groups?Infinity:1, wanted=art.target[index], holding=trayCounts(art,board);
  const next=board.slice();
  if (selected===wanted && holding[selected]>0) {
    const region=connected(art,index,i=>!fixed(art,board,i)&&art.target[i]===selected,Math.min(limit,holding[selected]));
    for(const i of region) next[i]=selected;
    return {board:next, action:'place', color:selected, count:region.length, selected:trayCounts(art,next)[selected]>0?selected:EMPTY};
  }
  const color=board[index];
  if (color===EMPTY) return null;
  const region=connected(art,index,i=>!fixed(art,board,i)&&board[i]===color,limit);
  for(const i of region) next[i]=EMPTY;
  return {board:next, action:'lift', color, count:region.length, selected:color};
}
export function restoreSave(art, raw) {
  try {
    const saved=JSON.parse(raw);
    if(saved?.art!==art.id || !Number.isInteger(saved.seed)||saved.seed<0||saved.seed>0xffffffff||!validBoard(art,saved.board))return null;
    return {seed:saved.seed,board:saved.board,undo:Array.isArray(saved.undo)?saved.undo.filter(board=>validBoard(art,board)).slice(-HISTORY_LIMIT):[]};
  } catch {return null;}
}
