import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
 validatePictureGrid, encodePictureGrid, decodePictureGrid, pictureColorCounts,
 pictureGridFromRgba, binaryNonogramClues, deduceBinaryLine, analyzeBinaryNonogram,
 loadPictureGrids, selectPictureGrids, PICTURE_GRID_CATEGORIES
} from '../js/picture-grid.js';

test('grid round trips compact palette indices, including transparent and >9 colors',()=>{
 const palette=[null,...Array.from({length:15},(_,i)=>'#'+i.toString(16).padStart(6,'0'))];
 const cells=Uint8Array.from([0,10,15,1,9,2]);
 const grid=encodePictureGrid({width:3,height:2,palette,cells,id:'test'});
 assert.deepEqual(grid.rows,['0AF','192']);
 assert.deepEqual(decodePictureGrid(JSON.parse(JSON.stringify(grid))),cells);
 assert.equal(pictureColorCounts(grid).reduce((a,b)=>a+b,0),6);
 assert.equal(pictureColorCounts(grid)[0],1);
 assert.throws(()=>validatePictureGrid({...grid,rows:['0AF','19Z']}));
 assert.throws(()=>validatePictureGrid({...grid,palette:[null,'#aabbcc','#AABBCC']}));
 assert.throws(()=>encodePictureGrid({width:2,height:2,palette,cells:[1,2,3,99]}));
});

test('color reduction deterministic and bounded, with independent background',()=>{
 const rgba=Uint8Array.from([255,0,0,255,0,0,255,255,40,80,0,255,10,10,10,0]);
 const params={width:2,height:2,rgba,maxColors:2};
 const g=pictureGridFromRgba(params);
 assert.deepEqual(g,pictureGridFromRgba(params));
 assert.equal(g.palette.length,3);
 assert.equal(decodePictureGrid(g)[3],0);
 assert.equal(pictureColorCounts(g).reduce((a,b)=>a+b,0),4);
 const exact=pictureGridFromRgba({...params,maxColors:4});
 assert.equal(exact.palette.length,4);
 assert.ok(exact.palette.includes('#ff0000'));
 assert.ok(exact.palette.includes('#0000ff'));
 assert.throws(()=>pictureGridFromRgba({...params,maxColors:0}));
 assert.throws(()=>pictureGridFromRgba({width:1,height:1,rgba:new Uint8Array(4)}));
});

test('forced-line solver matches exhaustive feasible line sets for all five-cell partial states',()=>{
 const n=5, lines=Array.from({length:1<<n},(_,mask)=>Array.from({length:n},(_,i)=>(mask>>i)&1));
 const runs=line=>line.join('').split(/0+/).filter(Boolean).map(s=>s.length);
 const groups=new Map();
 for(const l of lines){const key=JSON.stringify(runs(l)); if(!groups.has(key))groups.set(key,[]); groups.get(key).push(l);}
 for(let value=0;value<3**n;value++){
  let k=value; const known=Array.from({length:n},()=>{const v=k%3-1;k=Math.floor(k/3);return v;});
  for(const [key,patterns] of groups){
   const candidates=patterns.filter(p=>p.every((v,i)=>known[i]===-1||known[i]===v));
   const expected=candidates.length?known.map((_,i)=>candidates.every(p=>p[i]===candidates[0][i])?candidates[0][i]:-1):null;
   assert.deepEqual(deduceBinaryLine(known,JSON.parse(key)),expected);
  }
 }
 assert.equal(deduceBinaryLine([-1,-1],[3]),null);
 assert.deepEqual(deduceBinaryLine(Array(40).fill(-1),[40]),Array(40).fill(1));
});

test('nonogram certification is conservative and distinguishes ambiguous grids',()=>{
 const g=(cells)=>encodePictureGrid({width:2,height:2,palette:[null,'#ff0000'],cells});
 const ambiguous=g([1,0,0,1]);
 assert.deepEqual(binaryNonogramClues(ambiguous),{rows:[[1],[1]],columns:[[1],[1]]});
 assert.equal(analyzeBinaryNonogram(ambiguous).status,'unresolved');
 assert.equal(analyzeBinaryNonogram(g([1,1,0,0])).status,'solved');
});

test('lazy catalog uses project-relative assets, validates every starter and its certification',async()=>{
 const seen=[];
 const fetcher=async url=>{
  seen.push(url.pathname);
  const content=await readFile(fileURLToPath(url),'utf8');
  return {ok:true,json:async()=>JSON.parse(content)};
 };
 const cats=await loadPictureGrids({categories:['animals','animals'],fetcher});
 assert.equal(seen.length,1);
 assert.ok(seen[0].endsWith('/assets/picture-grids/animals.json'));
 assert.ok(cats.length>0);
 const grids=await loadPictureGrids({fetcher});
 assert.ok(grids.length>=70);
 assert.equal(new Set(grids.map(g=>g.id)).size,grids.length);
 assert.deepEqual(new Set(grids.map(g=>g.category)),new Set(PICTURE_GRID_CATEGORIES));
 for(const g of grids){
  assert.ok(g.title&&g.source.license==='CC0-1.0'&&Number.isInteger(g.source.rowId));
  assert.ok(g.palette.length<=9);
  assert.equal(analyzeBinaryNonogram(g).status,g.binaryNonogram);
  assert.ok(pictureColorCounts(g).slice(1).some(n=>n>0));
 }
 const ready=selectPictureGrids(grids,{width:16,height:16,nonogramReady:true});
 assert.ok(ready.length>=50&&ready.length<=grids.length);
 assert.ok(ready.every(g=>g.binaryNonogram==='solved'));
 assert.equal(selectPictureGrids(ready,{excludeIds:ready.map(g=>g.id)}).length,0);
 await assert.rejects(loadPictureGrids({categories:['../private'],fetcher}));
 await assert.rejects(loadPictureGrids({categories:['animals'],fetcher:async()=>({ok:false})}));
});
