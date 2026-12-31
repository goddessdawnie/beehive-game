import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('let taskFilter='),end=html.indexOf('const taskRefresh=createTaskRefresh',start);
const scope=new Function('difficultyNames','taskRefresh','db',html.slice(start,end)+
  '\nreturn {effectivePossibilitySize,reconcilePossibilitySizes,savePossibilitySize,possibilitySizeWrites,possibilitySizePaints,get revision(){return possibilitySizeRevision},set rows(value){activities=value},get rows(){return activities}};');
function fixture(){
 const auth={owner:'user',generation:1},calls=[];
 const db={from(table){const call={table,filters:[],patch:null};calls.push(call);
  const q={update(patch){call.patch=patch;return q},eq(k,v){call.filters.push([k,v]);return q},is(k,v){call.filters.push([k,v]);return q},select(fields){call.fields=fields;return q},single(){return new Promise(resolve=>{call.resolve=resolve})}};return q;
 }};
 const state=scope({tiny:'Tiny',medium:'Medium',large:'Large',ugh:'Ugh'},auth,db);
 state.rows=[{id:'a',suggested_difficulty:null,rating_tiny:3,rating_medium:3},{id:'b',suggested_difficulty:'tiny',rating_large:4}];
 return {auth,calls,state};
}

test('reusable size fallback matches shared SQL, including ties and unrated',()=>{
 const {state}=fixture();
 assert.equal(state.effectivePossibilitySize(state.rows[0]),'tiny');
 assert.equal(state.effectivePossibilitySize(state.rows[1]),'tiny');
 assert.equal(state.effectivePossibilitySize({rating_ugh:4,rating_large:3}),'ugh');
 assert.equal(state.effectivePossibilitySize({}),null);
});

test('independent default saves change only size/timestamp, guard stale reads and preserve ratings',async()=>{
 const {state,calls}=fixture();
 const old=structuredClone(state.rows),revision=state.revision;
 const first=state.savePossibilitySize(state.rows[0],'large');
 const second=state.savePossibilitySize(state.rows[1],'medium');
 assert.equal(state.possibilitySizeWrites.get('a').pending,true);
 assert.deepEqual(calls[0].filters,[['owner_id','user'],['id','a'],['active',true],['suggested_difficulty',null]]);
 assert.deepEqual(calls[1].filters,[['owner_id','user'],['id','b'],['active',true],['suggested_difficulty','tiny']]);
 assert.equal(calls[0].table,'activity_catalog');
 assert.deepEqual(Object.keys(calls[0].patch).sort(),['suggested_difficulty','updated_at']);
 calls[1].resolve({data:{id:'b',suggested_difficulty:'medium',updated_at:'t2'}});
 await second;
 assert.equal(state.rows[1].suggested_difficulty,'medium');
 assert.equal(state.possibilitySizeWrites.get('a').pending,true);
 calls[0].resolve({data:{id:'a',suggested_difficulty:'large',updated_at:'t3'}});
 await first;
 state.rows=state.reconcilePossibilitySizes(old,revision);
 assert.equal(state.rows[0].suggested_difficulty,'large');
 assert.equal(state.rows[1].suggested_difficulty,'medium');
 assert.equal(state.rows[0].rating_tiny,3);
 const future=state.reconcilePossibilitySizes([{id:'a',suggested_difficulty:'ugh'}],state.revision);
 assert.equal(future[0].suggested_difficulty,'ugh','Newer reads remain authoritative');
});

test('confirmed no-match/error restores prior size; blocked duplicate and detached owner do not mutate local view',async()=>{
 const {state,calls,auth}=fixture();
 const first=state.savePossibilitySize(state.rows[0],'large');
 await state.savePossibilitySize(state.rows[0],'ugh');
 assert.equal(calls.length,1);
 calls[0].resolve({data:null,error:{message:'No matching active row'}});
 await first;
 assert.equal(state.rows[0].suggested_difficulty,null);
 assert.match(state.possibilitySizeWrites.get('a').status,/Not saved/);
 const second=state.savePossibilitySize(state.rows[0],'medium');
 auth.generation++;
 state.possibilitySizeWrites.clear();
 state.rows=[{id:'a',suggested_difficulty:'ugh'}];
 calls[1].resolve({data:{id:'a',suggested_difficulty:'medium',updated_at:'t'}});
 await second;
 assert.equal(state.rows[0].suggested_difficulty,'ugh');
 assert.equal(state.possibilitySizeWrites.size,0);
});
