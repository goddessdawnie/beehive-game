import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {createPicturePoolRefill,analyzeBinaryNonogram} from '../js/picture-grid.js';
import {ATLAS_REVISION,atlasCandidate,decodeAtlasPng,certifyAtlasGrid,gatherPictureBatch} from '../supabase/functions/picture-grid-refill/atlas.js';
const url=(i=2000)=>'https://datasets-server.huggingface.co/cached-assets/Angais/pixel-art-atlas-1.4m/--/'+ATLAS_REVISION+'/--/default/train/'+i+'/image/image.png?signature=fake';
const row=(i=2000,subject='cat',caption='purple cat')=>({row_idx:i,row:{row_id:i+27,subject,caption,image:{src:url(i),width:16,height:16}}});
function makePng(){
 const raw=Buffer.alloc(1040),hdr=Buffer.alloc(13);
 hdr.writeUInt32BE(16,0);hdr.writeUInt32BE(16,4);hdr[8]=8;hdr[9]=6;
 for(let y=4;y<12;y++)for(let x=4;x<12;x++){const i=y*65+1+4*x;raw[i]=166;raw[i+1]=80;raw[i+2]=230;raw[i+3]=255;}
 const chunk=(type,data)=>{const h=Buffer.alloc(8);h.writeUInt32BE(data.length);h.write(type,4);return Buffer.concat([h,data,Buffer.alloc(4)]);};
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
test('last dealt picture starts one background request without waiting for a solve; throttles and resets',async()=>{
 let t=1000,calls=[];
 const refill=createPicturePoolRefill({now:()=>t,request:r=>{calls.push(r);return new Promise(()=>{});}});
 const state={owner:'owner',game:'nonogram',instance:'last',visited:63,total:64};
 assert.equal(refill.consider(state),false);
 assert.deepEqual(calls,[]);
 assert.equal(refill.consider({...state,visited:64}),true);
 assert.equal(refill.consider({...state,visited:64}),false);
 await Promise.resolve();assert.deepEqual(calls,[{owner:'owner',game:'nonogram'}]);
 t+=60001;assert.equal(refill.consider({...state,visited:64}),true);
 assert.equal(refill.consider({...state,visited:64,total:76}),false);
 refill.reset();assert.equal(refill.consider({...state,visited:64}),true);
});
test('only pinned source, native dimensions, and ordinary subject categories are eligible',()=>{
 const good=atlasCandidate(row());
 assert.equal(good.id,'atlas-0002027');assert.equal(good.category,'animals');assert.equal(good.source.license,'CC0-1.0');
 assert.equal(atlasCandidate(row(2000,'plasma rifle')),null);
 assert.equal(atlasCandidate(row(2000,'cat','<script>')),null);
 assert.equal(atlasCandidate({...row(),row:{...row().row,image:{...row().row.image,src:'https://example.com/image.png'}}}),null);
 assert.equal(atlasCandidate({...row(),row:{...row().row,image:{...row().row.image,src:url().replace(ATLAS_REVISION,'wrong')}}}),null);
});
test('restricted PNG decoding and certification: transparent and full colors, no malformed inputs',async()=>{
 const png=makePng(),rgba=await decodeAtlasPng(png);
 assert.equal(rgba.length,1024);assert.deepEqual(Array.from(rgba.slice(0,4)),[0,0,0,0]);
 assert.deepEqual(Array.from(rgba.slice(4*(4*16+4),4*(4*16+4)+4)),[166,80,230,255]);
 const grid=certifyAtlasGrid(atlasCandidate(row()),rgba);
 assert.equal(grid.binaryNonogram,'solved');assert.equal(analyzeBinaryNonogram(grid).status,'solved');
 assert.equal(grid.palette[1],'#a650e6');
 await assert.rejects(decodeAtlasPng(png.slice(0,20)),/Invalid PNG/);
 const bad=new Uint8Array(png);bad[19]=32;await assert.rejects(decodeAtlasPng(bad),/Unsupported PNG/);
});
test('batch import is bounded, rejects duplicate masks, advances only after usable source, no credential forwarding',async()=>{
 const png=makePng(),entries=[row(2000,'cat'),row(2001,'dog','dog'),row(2002,'plasma rifle','weapon')];
 const calls=[];
 const gather=fetcher=>gatherPictureBatch(2000,{fetcher});
 const fetched=await gather(async (input,opts)=>{
  calls.push(String(input));assert.equal(opts.redirect,'error');assert.equal(opts.headers,undefined);
  return String(input).includes('/rows?')?Response.json({rows:entries,partial:false}):new Response(png);
 });
 assert.equal(fetched.advance,true);assert.equal(fetched.grids.length,1,'Same silhouette only accepted once in a batch');
 assert.equal(calls.length,3);
 const failed=await gather(async input=>String(input).includes('/rows?')?Response.json({rows:entries,partial:false}):new Response(null,{status:503}));
 assert.deepEqual(failed,{grids:[],advance:false});
 await assert.rejects(gather(async()=>Response.json({rows:[row(1900)],partial:false})),/Unexpected source page/);
});
