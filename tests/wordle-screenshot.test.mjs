import assert from 'node:assert/strict';
import {test} from 'node:test';
import {grade, readBoard} from '../supabase/functions/wordle-screenshot/board.js';

const rows = [
  {word:'STOIC', colors:'BBBBY'},
  {word:'CLEAR', colors:'GBYYY'},
  {word:'CRANE', colors:'GGGGG'},
];
test('a full board earns commentary without saving guesses or image', () => {
  assert.deepEqual(readBoard({rows, commentary:'A last-guess win!', image:'ignored'}), {
    answer:'CRANE', guesses:3, commentary:'A last-guess win!',
  });
});
test('reject unsolved, unreadable, inconsistent and extra rows', () => {
  assert.equal(readBoard({rows:rows.slice(0,-1)}), null);
  assert.equal(readBoard({rows:[...rows, rows.at(-1)]}), null);
  assert.equal(readBoard({rows:[{word:'STOIC',colors:'YBGBY'},rows.at(-1)]}), null);
  assert.equal(readBoard({rows:[{word:'qu!et',colors:'GGGGG'}]}), null);
});
test('duplicate guesses consume only actual answer letters', () => {
  assert.equal(grade('EERIE', 'SERVE'), 'BGGBG');
  assert.equal(grade('EERIE', 'EAGLE'), 'GBBBG');
  assert.equal(grade('EAGLE', 'SERVE'), 'YBBBG');
});
