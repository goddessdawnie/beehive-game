// State is deliberately independent of the DOM and the exchange. 0 unknown,
// 1 filled, 2 explicitly empty. Unknown and X both contribute blank to proof.
import {binaryPictureMask,binaryNonogramClues,decodePictureGrid} from './picture-grid.js';

export function nonogramPuzzle(grid){
 const colors=Array.from(decodePictureGrid(grid),pixel=>grid.palette[pixel]);
 return {width:grid.width,height:grid.height,clues:binaryNonogramClues(grid),
  proof:Array.from(binaryPictureMask(grid)).join(''),
  colors,foregroundPalette:[...new Set(colors.filter(Boolean))],title:grid.title};
}
// Show artwork only where the player filled a square. A mistaken fill on
// a background square looks just like any other fill, using a deterministic
// color actually present in the artwork, rather than an error indicator.
// Clearing, crossing out, restoring and redrawing all recompute from marks;
// there is no hidden answer-color attribute on unmarked cells.
export function nonogramMarkColor(puzzle,index,mark,finished=false){
 if(finished)return puzzle.colors[index]??null;
 if(mark!==1)return null;
 const actual=puzzle.colors[index];
 if(actual)return actual;
 const palette=puzzle.foregroundPalette;
 if(!palette.length)return '#513767';
 const hash=Math.imul(index+1,0x9e3779b1)>>>0;
 return palette[hash%palette.length];
}
export function validMarks(marks,size){
 return typeof marks==='string'&&marks.length===size&&/^[012]+$/.test(marks);
}
export function proofFor(marks){
 return marks.replace(/2/g,'0');
}
export function nonogramSolved(puzzle,marks){
 return !!puzzle&&validMarks(marks,puzzle.width*puzzle.height)&&proofFor(marks)===puzzle.proof;
}
// Each number describes a particular run, not any run of that length.
// Matching both endpoints rejects misplaced and overlong fills, and keeps
// equal-length clues independently addressed.
function filledRuns(line){
 const runs=[];
 for(let i=0;i<line.length;){
  if(line[i]!=='1'){i++;continue;}
  const start=i++;while(line[i]==='1')i++;
  runs.push([start,i]);
 }
 return runs;
}
export function nonogramLineProgress(target,marks){
 const targets=filledRuns(target),actual=filledRuns(marks);
 const exact=new Set(actual.map(([start,end])=>start+':'+end));
 return {
  matches:targets.length?targets.map(([start,end])=>exact.has(start+':'+end)):[actual.length===0],
  complete:target===proofFor(marks)
 };
}
export function nonogramClueProgress(puzzle,marks){
 const {width,height,proof}=puzzle;
 if(!validMarks(marks,width*height))throw new TypeError('Invalid nonogram marks');
 const rows=Array.from({length:height},(_,y)=>nonogramLineProgress(proof.slice(y*width,(y+1)*width),marks.slice(y*width,(y+1)*width)));
 const columns=Array.from({length:width},(_,x)=>{
  let target='',current='';
  for(let y=0;y<height;y++){target+=proof[y*width+x];current+=marks[y*width+x];}
  return nonogramLineProgress(target,current);
 });
 return {rows,columns};
}
// Only an entirely correct fill mask permits auto-X. A single wrong filled
// square prevents completion of that line, even when all target runs happen
// to match. Existing manual Xs and any filled marks remain untouched.
export function autoCrossNonogram(puzzle,marks){
 const progress=nonogramClueProgress(puzzle,marks),next=Array.from(marks);
 for(let y=0;y<puzzle.height;y++)for(let x=0;x<puzzle.width;x++){
  const i=y*puzzle.width+x;
  if(next[i]==='0'&&(progress.rows[y].complete||progress.columns[x].complete))next[i]='2';
 }
 return next.join('');
}
export function setMark(marks,index,value){
 if(!Number.isInteger(index)||index<0||index>=marks.length||![0,1,2].includes(value))return marks;
 return marks.slice(0,index)+value+marks.slice(index+1);
}
export function strokeValue(marks,index,mode){
 return mode===0||Number(marks[index])===mode?0:mode;
}
// Bresenham covers intermediate cells during fast pointer sweeps, including
// diagonal motions, without interpolating across unrelated rows at a wrap.
export function strokeCells(from,to,width){
 let x=from%width,y=Math.floor(from/width);
 const tx=to%width,ty=Math.floor(to/width),dx=Math.abs(tx-x),dy=-Math.abs(ty-y),
  sx=x<tx?1:-1,sy=y<ty?1:-1,out=[];
 let err=dx+dy;
 while(true){
  out.push(y*width+x);
  if(x===tx&&y===ty)return out;
  const e=2*err;
  if(e>=dy){err+=dy;x+=sx;}
  if(e<=dx){err+=dx;y+=sy;}
 }
}
export function restoreNonogram(raw,instance,size){
 const marks=validMarks(raw?.marks,size)&&raw?.instance===instance?raw.marks:'0'.repeat(size);
 const history=raw?.instance===instance&&Array.isArray(raw.history)
  ?raw.history.filter(h=>validMarks(h,size)).slice(-100):[];
 return {marks,history};
}

// Old owner-local saves remain compatible. Add only provably blank crosses,
// and collapse equal adjacent history snapshots created by that migration.
// The first automatic crosses are a baseline, not player moves.
export function restoreAssistedNonogram(raw,instance,puzzle){
 const size=puzzle.width*puzzle.height;
 const restored=restoreNonogram(raw,instance,size);
 const baseline=autoCrossNonogram(puzzle,'0'.repeat(size));
 const marks=autoCrossNonogram(puzzle,restored.marks),history=[];
 for(const h of restored.history){
  const normalized=autoCrossNonogram(puzzle,h);
  if(history.at(-1)!==normalized)history.push(normalized);
 }
 while(history.length&&history.at(-1)===marks)history.pop();
 return {baseline,marks,history};
}
