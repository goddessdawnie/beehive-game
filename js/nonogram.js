// State is deliberately independent of the DOM and the exchange. 0 unknown,
// 1 filled, 2 explicitly empty. Unknown and X both contribute blank to proof.
import {binaryPictureMask,binaryNonogramClues,decodePictureGrid} from './picture-grid.js';

export function nonogramPuzzle(grid){
 return {width:grid.width,height:grid.height,clues:binaryNonogramClues(grid),
  proof: Array.from(binaryPictureMask(grid)).join(''),
  colors: Array.from(decodePictureGrid(grid),pixel=>grid.palette[pixel]),
  title:grid.title};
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
