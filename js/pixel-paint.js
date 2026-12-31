// Display helpers (the authoritative generator and moves live in PostgreSQL).
import {decodePictureGrid,validatePictureGrid} from './picture-grid.js?v=20261231-pixel-paint3';
export function paintPicture(grid,size){
 validatePictureGrid(grid);
 if(![16,32].includes(size)||![16,32].includes(grid.width)||grid.width!==grid.height)throw Error('Unsupported picture');
 const input=decodePictureGrid(grid),colors=[];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)colors.push(input[Math.floor(y*grid.height/size)*grid.width+Math.floor(x*grid.width/size)]);
 const bg=/^#[0-9a-f]{6}$/i.test(grid.paintBackground??'')?grid.paintBackground:'#c7d9ae';
 return {colors,palette:[bg,...grid.palette.slice(1)],title:grid.title,size};
}
export function paintFrontier(f,size,i){
 if(!Array.isArray(f)||i<0||i>=f.length||f[i])return false;
 return i>=size*(size-2)||(i>=size&&f[i-size])||(i%size<size-1&&f[i+1])||(i<size*(size-1)&&f[i+size])||(i%size>0&&f[i-1]);
}
export function paintInk(hex){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 return .299*r+.587*g+.114*b>145?'#171222':'#fff';
}

// A finger need not land precisely on a tiny matching frontier cell.
// Row-major order breaks equal-distance ties; exact valid taps win at distance 0.
export function nearestPaintTarget(f,size,colors,color,i){
 if(!Number.isInteger(i)||i<0||i>=colors.length)return -1;
 let best=-1,distance=Infinity;
 const x=i%size,y=Math.floor(i/size);
 for(let j=0;j<colors.length;j++){
  if(colors[j]!==color||!paintFrontier(f,size,j))continue;
  const d=(j%size-x)**2+(Math.floor(j/size)-y)**2;
  if(d<distance){best=j;distance=d;if(d===0)break;}
 }
 return best;
}
