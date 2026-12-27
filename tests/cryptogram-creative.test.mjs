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
function fakeDb({open=[],count=open.length}={}){
 const data={activity_catalog:[{title:'Make paper ornaments',suggested_difficulty:'tiny',work_compatible:true}],tasks:[],three_things:[]};
 return {from(name){let status;const query={select:()=>query,eq:(k,v)=>{if(k==='status')status=v;return query;},order:()=>query,limit:async()=>name==='tasks'&&status==='open'?{data:open,count}:{data:data[name]}};return query;},rpc:async()=>({data:{work:{usual_shift_window:true}}})};
}
test('fresh quest makes one bounded call with existing context; errors, invalid outputs, and incomplete context fall back',async()=>{
 let calls=0;
 const fetcher=async(url,opts)=>{calls++;const body=JSON.parse(opts.body);assert.ok(body.max_tokens<=200);assert.match(body.messages[1].content,/Make paper ornaments/);assert.match(body.messages[0].content,/Three Things/);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(raw)}}]})};};
 assert.deepEqual(await generateCreativeQuest(fakeDb(),'owner',[],1,'secret',fetcher),suggestion);
 assert.equal(calls,1);
 assert.equal(await generateCreativeQuest(fakeDb({count:151}),'owner',[],1,'secret',fetcher),null);
 assert.equal(calls,1);
 assert.equal(await generateCreativeQuest(fakeDb(),'owner',[],1,'secret',async()=>{throw Error('offline');}),null);
 assert.equal(await generateCreativeQuest(fakeDb(),'owner',[],1,'secret',async()=>({ok:true,json:async()=>({choices:[{message:{content:'not JSON'}}]})})),null);
});
