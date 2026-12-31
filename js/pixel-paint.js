// Display helpers (the authoritative generator and moves live in PostgreSQL).
import {decodePictureGrid,validatePictureGrid} from './picture-grid.js?v=20261231-correspondence1';
export function paintPicture(grid,size,playColors=null,artColors=null){
 validatePictureGrid(grid);
 if(![12,16,24,32].includes(size)||!((grid.width===grid.height&&[16,32].includes(grid.width))||(grid.width===24&&grid.height===32)||(grid.width===12&&grid.height===16)))throw Error('Unsupported picture');
 const input=decodePictureGrid(grid),colors=playColors??[];
 if(!playColors){
  if(![16,32].includes(size))throw Error('Missing rectangular picture');
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)colors.push(input[Math.floor(y*grid.height/size)*grid.width+Math.floor(x*grid.width/size)]);
 }
 const height=colors.length/size,original=artColors??colors;
 if(![16,32].includes(height)||original.length!==colors.length||!colors.every(v=>Number.isInteger(v)&&v>=0&&v<grid.palette.length)||!original.every(v=>Number.isInteger(v)&&v>=0&&v<grid.palette.length))throw Error('Invalid picture color arrays');
 const bg=/^#[0-9a-f]{6}$/i.test(grid.paintBackground??'')?grid.paintBackground:'#c7d9ae';
 return {colors,artColors:original,palette:[bg,...grid.palette.slice(1)],title:grid.title,size,height};
}
export function paintFrontier(f,size,i){
 if(!Array.isArray(f)||i<0||i>=f.length||f[i])return false;
 return i>=f.length-size*2||(i>=size&&f[i-size])||(i%size<size-1&&f[i+1])||(i<f.length-size&&f[i+size])||(i%size>0&&f[i-1]);
}
export function paintInk(hex){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 return .299*r+.587*g+.114*b>145?'#171222':'#fff';
}

// A contrast edge keeps the actual pigment distinguishable from the dark board.
export function paintNeedsContrast(hex){
 const lum=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255)
  .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const a=lum(hex),b=lum('#252331');
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)<3;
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
