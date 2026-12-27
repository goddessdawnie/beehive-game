import test from 'node:test';
import assert from 'node:assert/strict';
import {planWordLayout} from '../js/cryptogram-ui.js';

const widths=(n,w=26)=>Array(n).fill(w), letters=n=>Array(n).fill(true);
test('ordinary words retain normal tiles and extraordinary fits as one compact word',()=>{
 assert.deepEqual(planWordLayout(widths(8),letters(8),320),{tile:null,segments:null});
 const compact=planWordLayout(widths(13),letters(13),320);
 assert.equal(compact.segments,null);assert.ok(compact.tile>=21&&compact.tile<26);
 assert.ok(compact.tile*13+24<=320);
 const punctuation=planWordLayout([...widths(13),8],[...letters(13),false],320);
 assert.equal(punctuation.segments,null);assert.ok(punctuation.tile*13+8+26<=320);
});
test('extremely long words split into marked segments without dropping or duplicating any characters',()=>{
 for(const available of [250,280,300,320,380]){
  const w=[...widths(21),8,26,8],l=[...letters(21),false,true,false];
  const result=planWordLayout(w,l,available);
  assert.equal(result.tile,null);assert.ok(result.segments.length>=2);
  const order=result.segments.flatMap(([start,end])=>Array.from({length:end-start},(_,i)=>start+i));
  assert.deepEqual(order,w.map((_,i)=>i));
  for(const [i,[start,end]] of result.segments.entries()){
   const markerCount=Number(i>0)+Number(i<result.segments.length-1);
   const total=w.slice(start,end).reduce((sum,x)=>sum+x,0)+markerCount*16+(end-start+markerCount-1)*2;
   assert.ok(total<=available,`segment width ${total} exceeds ${available}`);
  }
 }
});
