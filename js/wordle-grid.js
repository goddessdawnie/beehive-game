// Recognize the five regular tile columns without doing OCR on the phone.
function color(r, g, b) {
  if (g > 84 && g > r * 1.16 && g > b * 1.18) return 'G';
  if (r > 155 && r > g * 1.30 && g > b * 1.12) return 'G'; // high-contrast orange
  if (b > 125 && b > r * 1.29 && b > g * 1.05) return 'Y'; // high-contrast blue
  if (r > 104 && g > 87 && r < g * 1.29 && g > b * 1.24) return 'Y';
  if (r >= 39 && r <= 166 && Math.max(r,g,b) - Math.min(r,g,b) < 17) return 'B';
  return '';
}

export function findWordleGrid({data, width, height}, {helper=false}={}) {
  if (width < 160 || height < 140) return null;
  const at = (x,y) => {
    const i = (y * width + x) * 4;
    return color(data[i],data[i+1],data[i+2]);
  };
  const step = Math.max(2, Math.round(width / 320));
  const min = width * 0.072;
  const max = width * 0.205;
  const bands = [];
  for (let y = 0; y < height; y += step) {
    const runs = [];
    let first = 0, previous = at(0,y);
    for (let x = step; x <= width + step; x += step) {
      const current = x < width ? at(x,y) : '';
      if (current === previous) continue;
      const size = x - first;
      if (previous && size >= min && size <= max) runs.push({x:first,size,color:previous});
      first = x;
      previous = current;
    }
    for (let i = 0; i + 5 <= runs.length; i++) {
      const tiles = runs.slice(i,i+5);
      const w = tiles.reduce((sum,t) => sum+t.size,0)/5;
      if (tiles.some(t => Math.abs(t.size-w)>w*.08)) continue;
      const gap = (tiles[4].x-tiles[0].x)/4-w;
      if (gap < -step || gap > w*.23 || tiles.some((t,j) => Math.abs(t.x-tiles[0].x-j*(w+gap))>w*.08)) continue;
      const left = tiles[0].x;
      const right = tiles[4].x + tiles[4].size;
      if (Math.abs(left-(width-right))>w*.28) continue;
      const matches = yy => tiles.filter(t => at(Math.round(t.x+t.size*.15),yy)===t.color).length>=4;
      let top = y, bottom = y;
      while (top>0 && y-top<w*1.2 && matches(top-1)) top--;
      while (bottom+1<height && bottom-y<w*1.2 && matches(bottom+1)) bottom++;
      if (bottom-top<w*.68 || bottom-top>w*1.22) continue;
      bands.push({left,right,w,top,bottom,colors:tiles.map(t=>t.color).join('')});
      y = bottom;
      break;
    }
  }
  const winners=bands.filter(b=>b.colors==='GGGGG');
  if (!winners.length && !helper) return null;
  function chain(win) {
  const grid=[win];
  for (let i=bands.indexOf(win)-1; i>=0 && grid.length<6; i--) {
    const above=grid[0], next=bands[i];
    if (Math.abs(above.left-next.left)>win.w*.12 || Math.abs(above.right-next.right)>win.w*.12) continue;
    const pitch=above.top-next.top;
    if (pitch<win.w*.85 || pitch>win.w*1.3 || next.colors==='GGGGG') break;
    grid.unshift(next);
  }
  return grid;
  }
  const grid=helper ? bands.map(chain).sort((a,b)=>b.length-a.length||a[0].top-b[0].top)[0] : chain(winners.at(-1));
  if (!grid?.length) return null;
  const win=grid.at(-1);
  const x=Math.max(0,Math.floor(win.left-win.w*.035));
  const y=Math.max(0,Math.floor(grid[0].top-win.w*.035));
  const right=Math.min(width,Math.ceil(win.right+win.w*.035));
  const bottom=Math.min(height,Math.ceil(win.bottom+win.w*.035));
  return {x,y,width:right-x,height:bottom-y,colors:grid.map(b=>b.colors)};
}

export async function prepareWordleImage(file, {helper=false}={}) {
  const fallback = () => helper ? {body:file,headers:{'x-wordle-mode':'helper'}} : {body:file};
  let bitmap;
  try {
    bitmap=await createImageBitmap(file);
    const scale=Math.min(1,920/bitmap.width,2200/bitmap.height);
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(bitmap.width*scale);
    canvas.height=Math.round(bitmap.height*scale);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if (!ctx) return fallback();
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const grid=findWordleGrid(ctx.getImageData(0,0,canvas.width,canvas.height),{helper});
    if (!grid) return fallback();
    const cropped=document.createElement('canvas');
    cropped.width=grid.width;
    cropped.height=grid.height;
    const out=cropped.getContext('2d');
    if (!out) return fallback();
    out.drawImage(canvas,grid.x,grid.y,grid.width,grid.height,0,0,grid.width,grid.height);
    const body=await new Promise(resolve=>cropped.toBlob(resolve,'image/png'));
    return body ? {body,headers:{'x-wordle-grid':grid.colors.join(','),...(helper?{'x-wordle-mode':'helper'}:{})}} : fallback();
  } catch {
    return fallback();
  } finally {
    bitmap?.close();
  }
}
