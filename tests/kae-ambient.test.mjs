import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createKaeAmbient} from '../js/kae-ambient.js';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('the chamber button only triggers the ambient controller',()=>{
 assert.match(html,/el\('kaetap'\)\.onclick=\(\)=>void kaeAmbient\.refresh\(\{manual:true\}\)/);
 assert.doesNotMatch(html,/kaeInitiate\('tap'/);
});
test('automatic fetch is once, manual refresh is guarded and failures preserve the line',async()=>{
 let now=0, calls=0, finish;
 const painted=[];
 const ui=createKaeAmbient({now:()=>now,getSession:async()=>({}),paint:v=>painted.push(v),
  requestLine:()=>{calls++;return new Promise(r=>{finish=r})}});
 ui.setOwner('signed-in');
 let run=ui.refresh();
 await Promise.resolve();
 assert.equal(await ui.refresh({manual:true}),false);
 finish('First line');assert.equal(await run,true);
 assert.equal(await ui.refresh(),false);
 run=ui.refresh({manual:true});
 await Promise.resolve();
 finish('New line');assert.equal(await run,true);
 assert.equal(await ui.refresh({manual:true}),false);
 assert.equal(calls,2);
 now=30000;
 run=ui.refresh({manual:true});await Promise.resolve();
 finish(null);assert.equal(await run,false);
 assert.deepEqual(painted,['','First line','New line']);
});
test('late ambient responses from a signed-out owner do not repaint the blurb',async()=>{
 let finish;
 const painted=[];
 const ui=createKaeAmbient({getSession:async()=>({}),paint:v=>painted.push(v),
  requestLine:()=>new Promise(r=>{finish=r})});
 ui.setOwner('one');
 const run=ui.refresh();await Promise.resolve();
 ui.setOwner(null);
 finish('Stale line');assert.equal(await run,false);
 assert.equal(await ui.refresh({manual:true}),false);
 assert.deepEqual(painted,['','']);
});
