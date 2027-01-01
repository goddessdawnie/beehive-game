import test from 'node:test';
import assert from 'node:assert/strict';
import {validateQuest,generateCreativeQuest,questConflict} from '../supabase/functions/cryptogram/creative-quest.js';
const suggestion={title:'Sort a handful of craft scraps',detail:'Put reusable pieces in one place, for my royal collection.',category:'household',difficulty:'tiny'};
const raw={suggestion};
test('creative quests validate schema, reject similar tasks, repeats and overused topics',()=>{
 assert.deepEqual(validateQuest(raw),suggestion);
 assert.equal(validateQuest(raw,[{title:'Sort craft scraps'}]),null);
 assert.equal(validateQuest(raw,[],[{title:'Sort craft scraps',feedback:'rejected'}]),null);
 assert.equal(validateQuest({suggestion:{...suggestion,difficulty:'large'}}),null);
 assert.equal(validateQuest({suggestion:{...suggestion,title:'🎉 invalid'}}),null);
 const now=new Date();
 assert.equal(validateQuest({suggestion:{...suggestion,title:'Wipe the bedroom mirror'}},[],[{title:'Dust bedroom shelf',created_at:now.toISOString()},{title:'Sweep bedroom carpet',created_at:now.toISOString()}],now),null);
 assert.equal(questConflict(null),false);
 assert.equal(questConflict({title:suggestion.title,tasks:[{title:'Sort craft scraps'}]}),true);
 assert.equal(questConflict({title:suggestion.title,tasks:[{title:'SORT A HANDFUL OF CRAFT SCRAPS'}]}),false);
 assert.equal(questConflict({title:suggestion.title,tasks:[],partial:true}),true);
});
function fakeDb({open=[],count=open.length,catalog=[{title:'Make paper ornaments',suggested_difficulty:'tiny',work_compatible:true}]}={}){
 const data={activity_catalog:catalog,tasks:[],three_things:[]};
 return {from(name){let status;const values=()=>(name==='tasks'&&status==='open'?open:data[name]).map((x,i)=>({id:x.id??name+'-'+i,...x}));
 const query={select:()=>query,eq:(k,v)=>{if(k==='status')status=v;return query;},order:()=>query,range:async(a,b)=>({data:values().slice(a,b+1),count:name==='tasks'&&status==='open'?count:values().length}),limit:async()=>({data:values(),count:values().length})};return query;},rpc:async()=>({data:{work:{usual_shift_window:true}}})};
}
test('fresh quest makes one bounded call with complete existing context; errors and incomplete context fall back',async()=>{
 let calls=0;
 const fetcher=async(url,opts)=>{calls++;const body=JSON.parse(opts.body);assert.ok(body.max_tokens<=400);assert.match(body.messages[1].content,/Make paper ornaments/);assert.match(body.messages[0].content,/Kae/);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({suggestions:[suggestion]})}}]})};};
 assert.deepEqual(await generateCreativeQuest(fakeDb(),'owner',[],1,'secret',fetcher),suggestion);
 assert.equal(calls,1);
 assert.equal(await generateCreativeQuest(fakeDb({count:501}),'owner',[],1,'secret',fetcher),null);
 assert.equal(calls,1);
 assert.equal(await generateCreativeQuest(fakeDb(),'owner',[],1,'secret',async()=>{throw Error('offline');}),null);
 assert.equal(await generateCreativeQuest(fakeDb(),'owner',[],1,'secret',async()=>({ok:true,json:async()=>({choices:[{message:{content:'not JSON'}}]})})),null);
});
test('all 130 active Possibilities are read; source selection preserves ID and exact title',async()=>{
 const catalog=Array.from({length:130},(_,i)=>({title:'Catalog task '+i,category:'cleaning',suggested_difficulty:'tiny',notes:'specific context '+i}));
 const candidate={source:'task',source_id:'trusted-id',title:'Empty trash bin',difficulty:'tiny',category:'household',source_updated_at:'2027-01-01T00:00:00Z'};
 const detail='The estate would appreciate a freshly emptied bin.';
 const fetcher=async(_,opts)=>{const body=JSON.parse(opts.body);assert.match(body.messages[1].content,/specific context 129/);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({suggestions:[{ref:1,title:candidate.title,difficulty:'tiny',detail}]})}}]})};};
 assert.deepEqual(await generateCreativeQuest(fakeDb({catalog}),'owner',[],1,'secret',fetcher,[candidate]),{...candidate,detail});
});
test('Three Things uses the same pull engine, keeps linked task identity, and batches only generated slots',async()=>{
 const {generateTaskPull}=await import('../supabase/functions/_shared/task-pull.js');
 const task={id:'existing-task',title:'Refill the waterer',difficulty:'tiny',task_category:'pet care'};
 let calls=0;
 const provider=async(_,opts)=>{calls++;const request=JSON.parse(opts.body);assert.match(request.messages[0].content,/purposeful, playful/);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({suggestions:[
 {title:'Wipe a shelf edge',detail:'A small tribute to order.',category:'cleaning',difficulty:'tiny'},
 {title:'Make a paper star',detail:'A tiny decorative experiment.',category:'creative',difficulty:'tiny'}
 ]})}}]})};};
 const selected=await generateTaskPull(fakeDb({open:[task]}),'owner',{apiKey:'test',count:3,policy:'three',fetcher:provider});
 assert.equal(calls,1);assert.equal(selected.length,3);assert.equal(selected[0].task_id,task.id);assert.equal(selected[1].title,'Wipe a shelf edge');assert.equal(selected[2].title,'Make a paper star');
 const onlyExisting=await generateTaskPull(fakeDb({open:[task]}),'owner',{apiKey:'test',count:1,policy:'three',fetcher:()=>{throw Error('Unnecessary generation');}});
 assert.equal(onlyExisting[0].task_id,task.id);
});
