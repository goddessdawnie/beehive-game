// Build a static catalog from reviewed, already sampled RGBA images.
// Input JSON is an array of {id, title, category, tags, source, width, height, rgba}.
// This is an offline maintainer tool, not a runtime network dependency.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { pictureGridFromRgba, analyzeBinaryNonogram, PICTURE_GRID_CATEGORIES } from '../js/picture-grid.js';

const [input, output = fileURLToPath(new URL('../assets/picture-grids/',import.meta.url))] = process.argv.slice(2);
if (!input) throw new Error('Usage: node scripts/import-picture-grids.mjs input.json [outputDirectory]');
const records = JSON.parse(readFileSync(input,'utf8'));
if (!Array.isArray(records)||!records.length) throw new Error('Expected a nonempty array of input records.');
const groups = Object.fromEntries(PICTURE_GRID_CATEGORIES.map(category=>[category,[]]));
const ids=new Set(), fingerprints=new Set();
for(const {id,title,category,tags,source,width,height,rgba} of records){
  if(typeof id!=='string'||!id||ids.has(id)||typeof title!=='string'||!title||
      !PICTURE_GRID_CATEGORIES.includes(category)||!Array.isArray(tags)||
      !source?.license||!Array.isArray(rgba)||rgba.some(v=>!Number.isInteger(v)||v<0||v>255))
    throw new TypeError('Invalid or duplicate source record: '+id);
  ids.add(id);
  const grid=pictureGridFromRgba({id,title,category,tags,source,width,height,rgba:Uint8Array.from(rgba),maxColors:8});
  const fingerprint=JSON.stringify([width,height,grid.palette,grid.rows]);
  if(fingerprints.has(fingerprint))continue;
  fingerprints.add(fingerprint);
  grid.binaryNonogram=analyzeBinaryNonogram(grid).status;
  groups[category].push(grid);
}
mkdirSync(output,{recursive:true});
for(const category of PICTURE_GRID_CATEGORIES){
  const grids=groups[category].sort((a,b)=>a.id.localeCompare(b.id,'en'));
  writeFileSync(join(output,category+'.json'),JSON.stringify(grids)+'\n');
  console.log(category,grids.length,grids.filter(g=>g.binaryNonogram==='solved').length,'certified binary nonograms');
}
