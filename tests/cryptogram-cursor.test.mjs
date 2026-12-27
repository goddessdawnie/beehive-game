import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTileIndex} from '../js/cryptogram-ui.js';
test('advance from a later repeated tile, skipping every filled occurrence, fixed clues and word punctuation',()=>{
 const cipher='ABAC, ADBE! FA';
 const from=cipher.indexOf('A',5);
 assert.equal(from,6);
 assert.equal(nextTileIndex(cipher,{A:'Q',D:'X',B:'R'},from),9,'E follows second-word A when D and B already have guesses');
 assert.equal(nextTileIndex(cipher,{A:'Q',D:'X',B:'R',E:'Z'},from),12,'skip punctuation and space to next word');
 assert.equal(nextTileIndex(cipher,{A:'Q'},2),3,'adjacent blank wins over other occurrences of A');
});
test('only wrap after scanning all later positions; full mappings have no next blank',()=>{
 const cipher='AB, AC! BA';
 assert.equal(nextTileIndex(cipher,{A:'Q',B:'R'},9),5);
 assert.equal(nextTileIndex(cipher,{A:'Q',B:'R',C:'S'},9),-1);
 assert.equal(nextTileIndex('',{},-1),-1);
 assert.equal(nextTileIndex(cipher,{A:'Q',C:'S'},5),8,'prefer later B instead of earlier B');
});
test('initial selection and manual arrows use physical positions including filled tiles',()=>{
 const cipher='AB, AC! BA';
 assert.equal(nextTileIndex(cipher,{A:'Q'}),1);
 assert.equal(nextTileIndex(cipher,{A:'Q',B:'R',C:'S'},-1,1,false),0);
 assert.equal(nextTileIndex(cipher,{A:'Q'},1,1,false),4);
 assert.equal(nextTileIndex(cipher,{A:'Q'},4,-1,false),1);
 assert.equal(nextTileIndex(cipher,{},0,-1,false),9);
 assert.equal(nextTileIndex(cipher,{},9,1,false),0);
});
