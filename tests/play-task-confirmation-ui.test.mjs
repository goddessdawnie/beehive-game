import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayTaskExchangeUI} from '../js/play-task-exchange.js';

// A minimal DOM double models element identity, nested visibility, focus and
// scroll calls. Browser smoke independently checks actual viewport geometry.
function fixture(){
 const focus=[],scroll=[];
 const doc={activeElement:null,createElement:tag=>new Node(tag)};
 class Node{
  constructor(tag){this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.disabled=false;this.hidden=false;this.textContent='';this.listeners={};}
  append(...nodes){for(const n of nodes){if(n.parentNode)n.parentNode.children=n.parentNode.children.filter(c=>c!==n);n.parentNode=this;this.children.push(n);}}
  replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this.append(...nodes);}
  get isConnected(){return this===doc.root||!!this.parentNode?.isConnected;}
  getClientRects(){return this.isConnected&&!this.hidden&&(this===doc.root||this.parentNode.getClientRects().length)?[{}]:[];}
  setAttribute(k,v){this.attributes[k]=v;}
  getAttribute(k){return this.attributes[k];}
  focus(opts){doc.activeElement=this;focus.push([this.id,opts]);}
  scrollIntoView(opts){scroll.push([this.id,opts]);}
  addEventListener(type,fn){this.listeners[type]=fn;}
  click(){if(!this.disabled&&!this.hidden)this.onclick?.();}
  contains(n){return n===this||this.children.some(c=>c.contains(n));}
 }
 doc.root=doc.createElement('div');doc.root.id='fixture-root';
 const byId=id=>{const find=n=>n.id===id?n:n.children.map(find).find(Boolean);return find(doc.root);};
 const offers=[{slot:1,title:'Brush teeth',difficulty:'tiny'},{slot:3,title:'Clear desk',difficulty:'tiny'},{slot:4,title:'Put away books',difficulty:'medium'}];
 const state={offers,selectedSlot:null,captionText:'Pick one',canUnlock:true,disabled:false,pending:false,confirmation:null,
  coinCost:50,coinAffordable:true,coinBenefit:'an extra compartment',taskBenefit:'a new picture',afterUnlock:'Keep playing.',
  canReroll:true,rerollCost:10,rerollAffordable:true};
 const actions={selected:[],confirmed:[],cancelled:0,rerolled:0};
 let ui;
 function paint(patch={}){Object.assign(state,patch);ui.paint(state);}
 ui=createPlayTaskExchangeUI({root:doc.root,prefix:'test',
  onTask:slot=>{actions.selected.push(slot);paint({confirmation:'task',selectedSlot:slot});},
  onCancel:()=>{actions.cancelled++;paint({confirmation:null,selectedSlot:null});},
  onConfirm:()=>{actions.confirmed.push([state.confirmation,state.selectedSlot]);paint({disabled:true,pending:true});},
  onReroll:()=>{actions.rerolled++;paint({confirmation:'reroll',selectedSlot:null});}
 });
 paint();
 return {doc,ui,paint,byId,state,actions,focus,scroll};
}

test('first and third task each reveal the single adjacent confirmation, focus safely and confirm exactly once',()=>{
 const {doc,paint,byId,actions,focus,scroll}=fixture();
 const first=byId('test-task-unlock'),third=byId('test-task-unlock-slot-4');
 const group=byId('test-confirm'),confirm=byId('test-confirm-buy'),cancel=byId('test-confirm-cancel');
 first.click();
 assert.equal(group.parentNode,first.parentNode);
 assert.equal(first.getAttribute('aria-expanded'),'true');
 assert.equal(first.getAttribute('aria-controls'),group.id);
 assert.equal(first.textContent,'Selected · confirm below ↓');
 assert.equal(group.getAttribute('role'),'group');
 assert.equal(group.getAttribute('aria-labelledby'),'test-confirm-text');
 assert.equal(group.tabIndex,-1);
 assert.match(byId('test-confirm-text').textContent,/Brush teeth/);
 assert.equal(doc.activeElement,group,'Focus never jumps onto a committing button');
 assert.deepEqual(actions.selected,[1]);assert.deepEqual(actions.confirmed,[]);
 assert.equal(scroll.length,1);
 const focusAtOpen=focus.length;
 paint();paint({disabled:true});paint({disabled:false});
 assert.equal(scroll.length,1,'Routine paint and pending changes do not scroll again');
 assert.equal(focus.length,focusAtOpen);
 cancel.click();
 assert.equal(actions.cancelled,1);assert.deepEqual(actions.confirmed,[]);
 assert.equal(group.parentNode,doc.root);assert.equal(group.hidden,true);
 assert.equal(doc.activeElement,first,'Cancel restores focus to first task');
 assert.equal(first.getAttribute('aria-expanded'),'false');
 third.click();
 assert.equal(group.parentNode,third.parentNode);
 assert.match(byId('test-confirm-text').textContent,/Put away books/);
 assert.equal(doc.activeElement,group);
 assert.deepEqual(actions.selected,[1,4]);assert.deepEqual(actions.confirmed,[]);
 confirm.click();confirm.click();cancel.click();
 assert.deepEqual(actions.confirmed,[['task',4]],'One deliberate confirm invokes one action');
 assert.equal(actions.cancelled,1,'Cannot cancel an already-submitted pending action');
 assert.equal(confirm.disabled,true);assert.equal(cancel.disabled,true);
 const scrollBeforeSuccess=scroll.length,focusBeforeSuccess=focus.length;
 paint({confirmation:null,disabled:false,pending:false,selectedSlot:null});
 assert.equal(group.hidden,true);
 assert.equal(scroll.length,scrollBeforeSuccess,'Successful close never scrolls back to the menu');
 assert.equal(focus.length,focusBeforeSuccess);
});

test('stale or hidden task menus, coin and reroll retain exact safe confirmations',()=>{
 const {doc,paint,byId,actions,scroll}=fixture();
 byId('test-task-unlock-slot-4').click();
 paint({offers:[{slot:1,title:'Different menu',difficulty:'tiny'}],disabled:true,pending:false});
 const group=byId('test-confirm');
 assert.equal(group.parentNode,doc.root,'Replacing choices cannot lose the confirmation node');
 assert.match(byId('test-confirm-text').textContent,/no longer available/);
 assert.equal(byId('test-confirm-buy').disabled,true);
 assert.equal(byId('test-confirm-cancel').disabled,false,'Offline but not pending still permits dismissal');
 byId('test-confirm-buy').click();assert.deepEqual(actions.confirmed,[]);
 byId('test-confirm-cancel').click();assert.equal(actions.cancelled,1);
 paint({disabled:false});
 // Defer focus while the entire game panel is hidden; reveal once when shown.
 doc.root.hidden=true;
 const before=scroll.length;
 paint({confirmation:'coins'});
 assert.equal(scroll.length,before);
 doc.root.hidden=false;paint();
 assert.equal(scroll.length,before+1);paint();
 assert.equal(scroll.length,before+1);
 assert.equal(group.parentNode,doc.root);assert.match(byId('test-confirm-text').textContent,/Spend 50 coins/);
 byId('test-confirm-cancel').click();assert.equal(actions.cancelled,2);
 byId('test-task-reroll').click();
 assert.equal(actions.rerolled,1);assert.match(byId('test-confirm-text').textContent,/Spend 10 coins/);
 assert.equal(group.parentNode,doc.root);
 byId('test-confirm-buy').click();byId('test-confirm-buy').click();
 assert.deepEqual(actions.confirmed,[['reroll',null]]);
});

test('touch release selects without a synthesized click and rejects scrolling or cancelled gestures',()=>{
 const {doc,paint,byId,actions}=fixture();
 const button=byId('test-task-unlock-slot-4');
 const finger=(x=100,y=100,id=1)=>({identifier:id,clientX:x,clientY:y});
 doc.elementFromPoint=()=>button;
 const start=(touches=[finger()])=>button.listeners.touchstart({touches});
 const end=(changedTouches=[finger()],touches=[])=>{
  let prevented=false;
  button.listeners.touchend({changedTouches,touches,cancelable:true,preventDefault(){prevented=true;}});
  return prevented;
 };
 start();button.listeners.touchmove({touches:[finger(100,130)]});assert.equal(end([finger(100,130)]),false);
 start();button.listeners.touchcancel({});assert.equal(end(),false);
 start([finger(),finger(105,105,2)]);assert.equal(end(),false);
 start();doc.elementFromPoint=()=>doc.root;assert.equal(end(),false);
 doc.elementFromPoint=()=>button;
 assert.deepEqual(actions.selected,[]);
 start();assert.equal(end(),true,'Cancel the compatibility click after a valid touch');
 assert.deepEqual(actions.selected,[4]);assert.deepEqual(actions.confirmed,[]);
 button.click();assert.deepEqual(actions.selected,[4],'Duplicate click cannot select or commit again');
 byId('test-confirm-cancel').click();
 start();paint({disabled:true,pending:true});assert.equal(end(),false);
 assert.match(byId('test-task-caption').textContent,/updating/);
 assert.deepEqual(actions.selected,[4]);assert.deepEqual(actions.confirmed,[]);
});
