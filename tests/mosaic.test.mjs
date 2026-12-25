import test from 'node:test';
import assert from 'node:assert/strict';
import {kaeMosaic as art} from '../js/mosaic-art.js';
import {EMPTY,HISTORY_LIMIT,inventory,trayCounts,validBoard,placedCount,scramble,move,restoreSave} from '../js/mosaic.js';

const fixture={id:'fixture',width:4,height:2,colors:[{name:'A'},{name:'B'},{name:'C'}],target:[0,0,1,1,0,1,2,2]};

test('Kae art has a finite palette and every scramble conserves exact quantities',()=>{
  assert.equal(art.target.length,art.width*art.height);
  assert.ok(art.colors.length<=12);assert.ok(inventory(art).every(n=>n>0));
  for(let seed=0;seed<50;seed++){
    const board=scramble(art,seed);
    assert.ok(validBoard(art,board));assert.deepEqual(inventory(art,board),inventory(art));
    assert.ok(placedCount(art,board)<board.length);
    assert.deepEqual(board,scramble(art,seed),'Restart reproduces initial scramble');
  }
  assert.notDeepEqual(scramble(art,10),scramble(art,11));
});

test('lifting only touches orthogonally connected wrong beads, never locked ones',()=>{
  const board=[1,1,0,0,0,2,2,1];
  const group=move(fixture,board,0);
  assert.deepEqual(group.board,[EMPTY,EMPTY,0,0,0,2,2,1]);
  assert.equal(group.count,2);assert.equal(group.selected,1);
  assert.deepEqual(trayCounts(fixture,group.board),[0,2,0]);
  assert.equal(move(fixture,board,4),null,'Correct pixel is locked');
  assert.equal(move(fixture,board,6),null,'Correct pixel is locked');
  assert.deepEqual(move(fixture,board,0,EMPTY,false).board,[EMPTY,1,0,0,0,2,2,1]);
  assert.deepEqual(board,[1,1,0,0,0,2,2,1],'Moves do not mutate saved snapshots');
});

test('placing a matching group uses only held inventory, returns displaced beads, and increases completion',()=>{
  const board=[EMPTY,EMPTY,0,0,0,2,2,1];
  const result=move(fixture,board,2,1);
  assert.equal(result.action,'place');assert.equal(result.count,2);
  assert.deepEqual(result.board,[EMPTY,EMPTY,1,1,0,2,2,1]);
  assert.deepEqual(trayCounts(fixture,result.board),[2,0,0]);
  assert.equal(result.selected,EMPTY);
  assert.equal(placedCount(fixture,result.board),placedCount(fixture,board)+2);
  const single=move(fixture,board,2,1,false);
  assert.equal(single.count,1);assert.equal(single.selected,1);
  assert.equal(move(fixture,board,0,1),null,'Cannot place wrong color into an empty slot');
});

test('small tray stack places only the available count, even into a larger destination',()=>{
  const board=[EMPTY,1,0,1,0,1,2,2];
  const result=move(fixture,board,0,0);
  assert.equal(result.count,1);assert.equal(result.board[0],0);
  assert.equal(result.board[1],1);assert.equal(result.selected,EMPTY);
  assert.deepEqual(trayCounts(fixture,result.board),[0,0,0]);
});

test('all seeded puzzles are restorable via legal lift/place moves with no dead ends',()=>{
  for(let seed=0;seed<20;seed++){
    let board=scramble(art,seed), moves=0;
    while(placedCount(art,board)<board.length && moves++<art.target.length*2){
      const previous=placedCount(art,board);
      const held=trayCounts(art,board);
      const destination=art.target.findIndex((color,i)=>board[i]!==color&&held[color]>0);
      const result=destination>=0?move(art,board,destination,art.target[destination]):move(art,board,board.findIndex((color,i)=>color!==EMPTY&&color!==art.target[i]));
      assert.ok(result);board=result.board;
      assert.ok(validBoard(art,board));assert.ok(placedCount(art,board)>=previous);
      for(const [c,total] of inventory(art).entries())assert.equal(inventory(art,board)[c]+trayCounts(art,board)[c],total);
    }
    assert.deepEqual(board,art.target);assert.deepEqual(trayCounts(art,board),Array(art.colors.length).fill(0));
  }
});

test('save restore validates inventory, artwork identity, seed and bounded undo history',()=>{
  const seed=17,initial=scramble(art,seed),index=initial.findIndex((color,i)=>color!==art.target[i]);
  const board=move(art,initial,index).board;
  const saved={art:art.id,seed,board,undo:[...Array(HISTORY_LIMIT+5).fill(initial),[0],initial]};
  const resumed=restoreSave(art,JSON.stringify(saved));
  assert.deepEqual(resumed.board,board);
  assert.equal(resumed.seed,seed);assert.equal(resumed.undo.length,HISTORY_LIMIT);
  assert.deepEqual(resumed.undo.at(-1),initial);
  for(const bad of [{...saved,art:'old-art'},{...saved,board:Array(board.length).fill(0)},{...saved,seed:-1},{...saved,board:[0]}]){
    assert.equal(restoreSave(art,JSON.stringify(bad)),null);
  }
  assert.equal(restoreSave(art,'not json'),null);
});
