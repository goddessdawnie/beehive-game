import test from 'node:test';
import assert from 'node:assert/strict';
import {drawCorrespondence,rememberSavedCorrespondence,chooseQuest,claimCorrespondence,canLeaveCorrespondence,safeSet,safeGet} from '../js/correspondence-engine.js';
import {drawKindFor,shuffledDraws,fingerprint,validMessage} from '../js/cryptogram.js';
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};};
const key=owner=>'beehive.cryptogram.v1.'+owner;
const old='An old lantern illuminated the staircase on a blustery winter night.';
const prior='A stranger left a violet umbrella beneath the quiet railway platform.';
const tasks=['Please clear the kitchen counter whenever it becomes convenient.','Gather your stray craft supplies and put them in a sensible place.'];
test('shared deck and histories preserve legacy state, migrate both owners separately, serialize draws',async()=>{
 const mem=storage(),owner='one',other='two',p=key(owner);
 safeSet(p+'.draws',['task','task'],mem);
 safeSet(p+'.recent',[await fingerprint(old)],mem);
 safeSet(p+'.phrases',[{line:old,category:'quote'}],mem);
 safeSet('beehive.acrostic.v1.one.recent',[await fingerprint(prior)],mem);
 safeSet('beehive.acrostic.v1.one.phrases',[prior],mem);
 rememberSavedCorrespondence(owner,{line:prior,category:'original'},mem);
 let n=0,active=0,max=0;
 const calls=[];
 const request=async body=>{
  active++;max=Math.max(max,active);calls.push(body);
  await new Promise(r=>setTimeout(r,1));active--;
  return {category:drawKindFor(body.seed),line:tasks[n++]};
 };
 let k=100,ident=0;
 const args={owner,request,seed:()=>k++,uuid:()=>String(++ident),storage:mem};
 const [first,second]=await Promise.all([drawCorrespondence(args),drawCorrespondence(args)]);
 assert.equal(max,1);
 assert.equal(first.category,'task');assert.equal(second.category,'task');
 assert.notEqual(first.id,second.id);assert.deepEqual(calls.map(x=>x.avoid),[[],[]]);
 assert.deepEqual(safeGet(p+'.draws',mem),[]);
 assert.deepEqual(safeGet(p+'.recent',mem),[await fingerprint(tasks[1]),await fingerprint(tasks[0]),await fingerprint(old),await fingerprint(prior)]);
 assert.equal(safeGet(p+'.phrases',mem).length,4);
 assert.equal(safeGet(key(other)+'.draws',mem),null);
 // The already-migrated legacy history cannot reappear after rotating out.
 safeSet(p+'.recent',[],mem);safeSet(p+'.phrases',[],mem);rememberSavedCorrespondence(owner,{line:tasks[0],category:'task'},mem);
 assert.deepEqual(safeGet(p+'.phrases',mem),[{line:tasks[0],category:'task'}]);
 assert.equal(shuffledDraws(42).filter(k=>k==='task').length,12);
});
test('a failed or repeated authored quest falls back to a valid nonquest with a fresh receipt id',async()=>{
 const mem=storage(),owner='one',p=key(owner);
 safeSet(p+'.draws',['task'],mem);safeSet(p+'.recent',[await fingerprint(tasks[0])],mem);
 let id=0;
 const result=await drawCorrespondence({owner,storage:mem,seed:()=>1234,uuid:()=>String(++id),request:async()=>({category:'task',line:tasks[0]})});
 assert.equal(result.id,'2');assert.equal(result.dynamic,false);assert.notEqual(result.category,'task');assert.ok(validMessage(result.line));
 assert.deepEqual(safeGet(p+'.draws',mem),[]);
});
test('quest actions require an actually solved board and explicit choice; uncertain result retries the same receipt',async()=>{
 const state={id:'receipt-one',category:'task',receipt:{coins:1,task_title:'Clear the counter'},history:[]};
 const requests=[],snapshots=[],errors=[];
 const request=async body=>{requests.push(body);if(requests.length===1)throw Error('lost response');return {action:body.choice,bonus:true};};
 const opts={owner:'one',state,done:true,busy:false,action:'complete',confirmAction:()=>true,request,persist:()=>snapshots.push(state.pending),start:()=>{},finish:()=>{},isCurrent:()=>true,fail:x=>errors.push(x)};
 await chooseQuest({...opts,done:false});await chooseQuest({...opts,confirmAction:()=>false});
 assert.equal(requests.length,0);
 await chooseQuest(opts);assert.equal(state.pending,'complete');assert.equal(state.actionResult,undefined);assert.equal(errors.length,1);
 await chooseQuest({...opts,action:'today'});assert.equal(requests.length,1);
 await chooseQuest({...opts,confirmAction:()=>{throw Error('already confirmed');}});
 assert.deepEqual(requests,[{owner:'one',action:'task',id:'receipt-one',choice:'complete'},{owner:'one',action:'task',id:'receipt-one',choice:'complete'}]);
 assert.deepEqual(state.actionResult,{action:'complete',bonus:true});assert.ok(snapshots.every(p=>p==='complete'));
 await chooseQuest(opts);assert.equal(requests.length,2);
 assert.equal(canLeaveCorrespondence(state,true,()=>false),true);
 assert.equal(canLeaveCorrespondence({...state,actionResult:null},true,()=>false),false);
 assert.equal(canLeaveCorrespondence({...state,pending:null,actionResult:null},true,()=>false),false);
 await assert.rejects(()=>claimCorrespondence(async()=>null,'one',{id:'receipt-one',action:'claim'}));
 assert.deepEqual(await claimCorrespondence(async()=>({coins:1}),'one',{id:'receipt-one',action:'claim'}),{coins:1});
});

test('Today, Anytime and Dismiss are distinct optional actions and never require completion confirmation',async()=>{
 for(const action of ['today','anytime','dismiss']){
  const state={id:'receipt-'+action,category:'task',receipt:{coins:1},history:[]};
  const request=async body=>{assert.deepEqual(body,{owner:'one',action:'task',id:state.id,choice:action});return {action,bonus:false};};
  await chooseQuest({owner:'one',state,done:true,busy:false,action,confirmAction:()=>{throw Error('only completion needs confirmation');},request,persist:()=>{},start:()=>{},finish:()=>{},isCurrent:()=>true,fail:()=>assert.fail('unexpected failure')});
  assert.deepEqual(state.actionResult,{action,bonus:false});
 }
});
