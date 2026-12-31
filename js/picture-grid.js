// Shared picture asset format. Independent of games, DOM, user accounts and storage.
export const GRID_VERSION = 1;
const SYMBOLS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const HEX = /^#[0-9a-f]{6}$/i;
const LIMIT = 256;

function dimensions(width, height) {
  if (!Number.isInteger(width) || width < 1 || width > LIMIT ||
      !Number.isInteger(height) || height < 1 || height > LIMIT) {
    throw new RangeError('Picture grid dimensions must be 1–256 cells.');
  }
}

export function validatePictureGrid(grid) {
  if (!grid || grid.version !== GRID_VERSION) throw new TypeError('Unsupported picture grid version.');
  dimensions(grid.width, grid.height);
  if (!Array.isArray(grid.palette) || grid.palette.length < 2 || grid.palette.length > SYMBOLS.length ||
      grid.palette[0] !== null || grid.palette.slice(1).some(c => typeof c !== 'string' || !HEX.test(c)) ||
      new Set(grid.palette.slice(1).map(c => c.toLowerCase())).size !== grid.palette.length - 1) {
    throw new TypeError('Expected transparent background and distinct RGB palette entries.');
  }
  if (!Array.isArray(grid.rows) || grid.rows.length !== grid.height ||
      grid.rows.some(row => typeof row !== 'string' || row.length !== grid.width ||
        [...row].some(c => SYMBOLS.indexOf(c) < 0 || SYMBOLS.indexOf(c) >= grid.palette.length))) {
    throw new TypeError('Invalid picture grid cells.');
  }
  return grid;
}

export function encodePictureGrid({width, height, palette, cells, ...metadata}) {
  dimensions(width, height);
  if (!cells || cells.length !== width * height ||
      Array.from(cells).some(x => !Number.isInteger(x) || x < 0 || x >= palette.length || x >= SYMBOLS.length)) {
    throw new TypeError('Invalid flat cell indices.');
  }
  const rows = Array.from({length: height}, (_, y) =>
    Array.from(cells.slice(y * width, (y + 1) * width), x => SYMBOLS[x]).join(''));
  return validatePictureGrid({...metadata, version: GRID_VERSION, width, height, palette: [...palette], rows});
}

export function decodePictureGrid(grid) {
  validatePictureGrid(grid);
  return Uint8Array.from(grid.rows.join(''), c => SYMBOLS.indexOf(c));
}

export function pictureColorCounts(grid) {
  const counts = Array(grid.palette.length).fill(0);
  for (const cell of decodePictureGrid(grid)) counts[cell]++;
  return counts;
}

// Deterministic weighted median-cut; no dithering, so neighboring flat areas stay flat.
// maxColors is the foreground palette budget (transparent background is separate).
// Inputs are already sampled to the target grid; browser file loading/resizing is a later consumer.
export function pictureGridFromRgba({width, height, rgba, maxColors = 8, alphaThreshold = 128, ...metadata}) {
  dimensions(width, height);
  if (!Number.isInteger(maxColors) || maxColors < 1 || maxColors > 63 ||
      !Number.isInteger(alphaThreshold) || alphaThreshold < 1 || alphaThreshold > 255 ||
      !ArrayBuffer.isView(rgba) || rgba.length !== width * height * 4 ||
      !(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray)) {
    throw new TypeError('Expected byte RGBA pixels and a foreground palette of 1–63 colors.');
  }
  const colors = new Map();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < alphaThreshold) continue;
    const rgb = [rgba[i], rgba[i + 1], rgba[i + 2]];
    const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    if (colors.has(key)) colors.get(key).count++;
    else colors.set(key, {key, rgb, count: 1});
  }
  if (!colors.size) throw new TypeError('Picture contains no foreground pixels.');
  const boxes = [[...colors.values()].sort((a,b) => a.key-b.key)];
  const stats = box => {
    const mins = [255,255,255], maxs = [0,0,0];
    let count = 0;
    for (const c of box) {
      count += c.count;
      for (let i=0;i<3;i++) { mins[i] = Math.min(mins[i], c.rgb[i]); maxs[i] = Math.max(maxs[i], c.rgb[i]); }
    }
    const ranges = maxs.map((v,i) => v-mins[i]);
    const axis = ranges.indexOf(Math.max(...ranges));
    return {axis, count, score: ranges[axis] * count};
  };
  while (boxes.length < maxColors) {
    let index = -1, best = -1, chosen;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      const s = stats(box);
      if (s.score > best) { best=s.score; index=i; chosen=s; }
    });
    if (index < 0) break;
    const box = boxes[index].sort((a,b) => a.rgb[chosen.axis]-b.rgb[chosen.axis] || a.key-b.key);
    let offset=0, total=0;
    while (offset < box.length-1 && total < chosen.count/2) total += box[offset++].count;
    boxes.splice(index,1,box.slice(0,offset),box.slice(offset));
  }
  const hex = rgb => '#' + rgb.map(c=>c.toString(16).padStart(2,'0')).join('');
  const palette = [null];
  const mapping = new Map();
  for (const box of boxes) {
    const n = box.reduce((sum,c)=>sum+c.count,0);
    const rgb = [0,1,2].map(i=>Math.round(box.reduce((sum,c)=>sum+c.rgb[i]*c.count,0)/n));
    const value = hex(rgb);
    let index = palette.indexOf(value);
    if (index < 0) { index=palette.length; palette.push(value); }
    for (const c of box) mapping.set(c.key,index);
  }
  const cells = new Uint8Array(width * height);
  for (let i=0;i<cells.length;i++) {
    const k=i*4;
    if (rgba[k+3] >= alphaThreshold) cells[i] = mapping.get((rgba[k]<<16)|(rgba[k+1]<<8)|rgba[k+2]);
  }
  return encodePictureGrid({...metadata,width,height,palette,cells});
}

export function binaryPictureMask(grid) {
  return decodePictureGrid(grid).map(v => Number(v !== 0));
}

export function binaryNonogramClues(grid) {
  const mask = binaryPictureMask(grid);
  const clue = line => {
    const runs = []; let run = 0;
    for (const filled of line) {
      if (filled) run++;
      else if (run) { runs.push(run); run=0; }
    }
    if (run) runs.push(run);
    return runs;
  };
  return {
    rows: Array.from({length:grid.height}, (_,y)=>clue(mask.slice(y*grid.width,(y+1)*grid.width))),
    columns: Array.from({length:grid.width}, (_,x)=>clue(Array.from({length:grid.height},(_,y)=>mask[y*grid.width+x])))
  };
}

// Line deductions without enumerating exponential possible lines. A transition either
// places a blank or a complete run plus its mandatory separator; only paths to a valid
// end contribute possible cell values. -1 unknown, 0 blank, 1 filled.
export function deduceBinaryLine(known, runs) {
  const length = known.length, count = runs.length;
  if (length < 1 || length > LIMIT || known.some(v=>v!==-1&&v!==0&&v!==1) ||
      runs.some(v=>!Number.isInteger(v)||v<1) || runs.reduce((s,v)=>s+v,0)+Math.max(0,count-1)>length) {
    return null;
  }
  const width = count+1, size = (length+1)*width;
  const possible = new Uint8Array(size);
  const index = (p,r)=>p*width+r;
  const transitions = (p,r,visit) => {
    if(p>=length)return;
    if(known[p]!==1)visit(p+1,r,p,p+1,0,false);
    if(r>=count)return;
    const end=p+runs[r], sep=r<count-1;
    if(end+(sep?1:0)>length)return;
    for(let i=p;i<end;i++)if(known[i]===0)return;
    if(sep&&known[end]===1)return;
    visit(end+(sep?1:0),r+1,p,end,1,sep);
  };
  possible[index(length,count)]=1;
  for(let p=length-1;p>=0;p--)for(let r=count;r>=0;r--)
    transitions(p,r,(np,nr)=>{if(possible[index(np,nr)])possible[index(p,r)]=1;});
  if(!possible[0])return null;
  const reached=new Uint8Array(size), flags=new Uint8Array(length); reached[0]=1;
  for(let p=0;p<length;p++)for(let r=0;r<=count;r++){
    if(!reached[index(p,r)])continue;
    transitions(p,r,(np,nr,start,end,value,sep)=>{
      if(!possible[index(np,nr)])return;
      reached[index(np,nr)]=1;
      for(let i=start;i<end;i++)flags[i]|=value?2:1;
      if(sep)flags[end]|=1;
    });
  }
  return Array.from(flags,v=>v===1?0:v===2?1:-1);
}

// A fully solved mask via forced line deductions is necessarily unique. Unresolved
// does not imply nonunique; such a grid simply isn't certified by this conservative solver.
export function analyzeBinaryNonogram(grid) {
  const clues=binaryNonogramClues(grid);
  const {width,height}=grid;
  const state=new Int8Array(width*height).fill(-1);
  let passes=0,changed=true;
  while(changed){
    changed=false;passes++;
    for(const vertical of [false,true]){
      const lines=vertical?clues.columns:clues.rows;
      for(let line=0;line<lines.length;line++){
        const indices=Array.from({length:vertical?height:width},(_,i)=>vertical?i*width+line:line*width+i);
        const next=deduceBinaryLine(indices.map(i=>state[i]),lines[line]);
        if(!next)return {status:'contradiction',passes,clues};
        next.forEach((value,i)=>{if(state[indices[i]]===-1&&value!==-1){state[indices[i]]=value;changed=true;}});
      }
    }
  }
  const solved=state.every(v=>v!==-1);
  if(solved && !binaryPictureMask(grid).every((v,i)=>v===state[i]))return {status:'contradiction',passes,clues};
  return {status:solved?'solved':'unresolved',passes,clues};
}

export const PICTURE_GRID_CATEGORIES = Object.freeze(['animals','nature','food','home','fantasy','objects']);

// Lazy, same-origin static assets; no fetch at application startup. Each category
// is independent so consumers only download what they need. Inject fetch for tests.
export async function loadPictureGrids({categories=PICTURE_GRID_CATEGORIES,fetcher=globalThis.fetch}={}) {
  if(!Array.isArray(categories)||categories.some(c=>!PICTURE_GRID_CATEGORIES.includes(c)))throw new TypeError('Unknown picture grid category.');
  const groups=await Promise.all([...new Set(categories)].map(async category=>{
    const response=await fetcher(new URL('../assets/picture-grids/'+category+'.json',import.meta.url));
    if(!response.ok)throw new Error('Picture grid catalog failed: '+category);
    const data=await response.json();
    if(!Array.isArray(data))throw new TypeError('Invalid picture grid catalog.');
    return data.map(validatePictureGrid);
  }));
  return groups.flat();
}

export function selectPictureGrids(grids,{width,height,maxColors,nonogramReady=false,excludeIds=[]}={}) {
  const excluded=new Set(excludeIds);
  return grids.filter(g=>!excluded.has(g.id)&&(width===undefined||g.width===width)&&
    (height===undefined||g.height===height)&&(maxColors===undefined||g.palette.length-1<=maxColors)&&
    (!nonogramReady||g.binaryNonogram==='solved'));
}


// Common game-independent trigger: when the last unseen picture is dealt,
// request a refill in the background, never block the current board.
// Each game's server adapter supplies its own authoritative visited/total.
export function createPicturePoolRefill({request,now=Date.now,cooldown=60000}={}){
 let last=null;
 return {
  consider({owner,game,instance,visited,total}){
   if(!request||!owner||!game||!instance||!Number.isInteger(visited)||!Number.isInteger(total)||total<1||visited<total)return false;
   const key=owner+':'+game+':'+instance,t=now();
   if(last?.key===key&&t-last.time<cooldown)return false;
   last={key,time:t};
   // Catch rejected requests, including synchronous adapter errors. The
   // first draw after a successful import obtains the latest total.
   void Promise.resolve().then(()=>request({owner,game})).catch(()=>{});
   return true;
  },
  reset(){last=null;}
 };
}
