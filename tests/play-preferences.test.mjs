import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPlayMode,writePlayMode} from '../js/play-preferences.js';
test('shared device mode is opt-in, owner scoped and safe on corrupt storage',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.equal(readPlayMode(storage,'A'),'normal');
 assert.equal(writePlayMode(storage,'A','relaxing'),true);
 assert.equal(readPlayMode(storage,'A'),'relaxing');
 assert.equal(readPlayMode(storage,'B'),'normal');
 assert.equal(writePlayMode(storage,'A','arbitrary'),false);
 assert.equal(readPlayMode(storage,'A'),'relaxing');
 assert.equal(writePlayMode(storage,'A','normal'),true);
 assert.equal(readPlayMode(storage,'A'),'normal');
 map.set('beehive.play.preferences.v1.A','broken');
 assert.equal(readPlayMode(storage,'A'),'normal');
});
