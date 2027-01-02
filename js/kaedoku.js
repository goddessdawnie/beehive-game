// Kaedoku: original territory puzzle, with no network calls.
export const sizes = Object.freeze([5, 7, 9, 11]);
// Single-character territory IDs preserve every legacy layout and reward key.
export const encodeLayout = regions => Array.from(regions, r => r.toString(36)).join('');
export const decodeLayout = layout => Array.from(layout, c => /^[0-9a]$/.test(c) ? parseInt(c,36) : NaN);
export function rngFromSeed(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function neighbors(i, n) {
  const r = Math.floor(i / n), c = i % n;
  return [r > 0 && i - n, r < n - 1 && i + n, c > 0 && i - 1, c < n - 1 && i + 1].filter(x => x !== false);
}
function randomPlacement(n, rand) {
  const cols = [];
  function fill(used) {
    if (cols.length === n) return true;
    for (const col of shuffle(Array.from({length:n}, (_,i)=>i),rand)) {
      if ((used & (1 << col)) || (cols.length && Math.abs(col - cols.at(-1)) <= 1)) continue;
      cols.push(col);
      if (fill(used | (1 << col))) return true;
      cols.pop();
    }
    return false;
  }
  return fill(0) ? cols.map((c,r)=>r*n+c) : null;
}
function growRegions(n, dragons, rand) {
  const regions = Array(n*n).fill(-1);
  dragons.forEach((cell,i)=>regions[cell]=i);
  let remaining = n*n-n;
  // Grow each territory only from its own existing cells, ensuring connectivity.
  while (remaining) {
    const frontier = [];
    for (let cell=0;cell<regions.length;cell++) {
      if (regions[cell] < 0) continue;
      for (const next of neighbors(cell,n)) if (regions[next] < 0) frontier.push([next,regions[cell]]);
    }
    const [next,region] = frontier[Math.floor(rand()*frontier.length)];
    regions[next]=region;
    remaining--;
  }
  return regions;
}
export function solve(n, regions, {limit=2, must=[], excluded=[]}={}) {
  if (regions.length !== n*n || regions.some(x=>!Number.isInteger(x)||x<0||x>=n)) return [];
  const forbidden = new Set(excluded), fixed = new Map();
  for (const cell of must) {
    if (!Number.isInteger(cell)||cell<0||cell>=n*n) return [];
    const row = Math.floor(cell/n);
    if (fixed.has(row) && fixed.get(row)!==cell) return [];
    fixed.set(row,cell);
  }
  const solutions=[], chosen=[];
  function visit(row, cols, colors, prev) {
    if (solutions.length >= limit) return;
    if (row===n) {solutions.push([...chosen]);return;}
    for(let c=0;c<n;c++) {
      const i=row*n+c, region=regions[i];
      if (fixed.has(row)&&fixed.get(row)!==i || forbidden.has(i) || cols&(1<<c) || colors&(1<<region) || Math.abs(c-prev)<=1) continue;
      chosen.push(i); visit(row+1,cols|(1<<c),colors|(1<<region),c); chosen.pop();
      if(solutions.length>=limit)return;
    }
  }
  visit(0,0,0,-3);
  return solutions;
}
export function generate(n, seed, attempts=1600) {
  if (!sizes.includes(n)) throw new Error('Unsupported board size');
  const rand=rngFromSeed(seed);
  for(let a=0;a<attempts;a++) {
    const placement=randomPlacement(n,rand), regions=growRegions(n,placement,rand);
    const solution=solve(n,regions);
    if(solution.length===1)return {n,seed:seed>>>0,regions,solution:solution[0]};
  }
  return null;
}
export function conflicts(n, regions, dragons) {
  const bad=new Set();
  for(let i=0;i<dragons.length;i++)for(let j=i+1;j<dragons.length;j++){
    const a=dragons[i],b=dragons[j], ar=Math.floor(a/n),br=Math.floor(b/n),ac=a%n,bc=b%n;
    if(ar===br||ac===bc||regions[a]===regions[b]||(Math.abs(ar-br)<=1&&Math.abs(ac-bc)<=1)){bad.add(a);bad.add(b);}
  }
  return bad;
}
export const isSolved=(n,regions,dragons)=>dragons.length===n&&conflicts(n,regions,dragons).size===0;
export function toggleCell(marks, index, mode) {
  const next=marks.slice();
  next[index]=next[index]===mode?0:mode;
  return next;
}
