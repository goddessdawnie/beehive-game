import assert from 'node:assert/strict';
import {test} from 'node:test';
import {grade, readBoard, readCroppedBoard} from '../supabase/functions/wordle-screenshot/board.js';

const rows = [
  {word:'STOIC', colors:'BBBBY'},
  {word:'CLEAR', colors:'GBYYY'},
  {word:'CRANE', colors:'GGGGG'},
];
test('a full board compares the actual guesses as a fallback when prose is unusable', () => {
  const result = readBoard({rows, commentary:'Made up 42% skill', image:'ignored'});
  assert.deepEqual(Object.keys(result).sort(), ['answer','commentary','guesses']);
  assert.equal(result.answer,'CRANE');
  assert.equal(result.guesses,3);
  assert.match(result.commentary,/Yesterday handed you STOIC\. It found C/);
  assert.match(result.commentary,/CLEAR was the key follow-up: it locked C in slot 1/);
  assert.match(result.commentary,/CRANE .*3\/6/);
  assert.equal(result.commentary.split('\n\n').length,3);
  assert.doesNotMatch(result.commentary,/42%/);
});
test('postgame review points out a near guess and the clue it still added', () => {
  const answer='SHALL';
  const guesses=['AUDIO','STARE','SLANT','SHALT',answer];
  const result=readBoard({rows:guesses.map(word=>({word,colors:grade(word,answer)}))});
  assert.match(result.commentary,/SHALT reused already gray T/);
  assert.match(result.commentary,/locked H in slot 2 and L in slot 4/);
  assert.match(result.commentary,/SHALL used L rather than T in slot 5/);
});
test('postgame review handles duplicate-gray letters and a first-guess win', () => {
  const answer='PASTY';
  const guesses=['SASSY','PANSY','PATSY',answer];
  const result=readBoard({rows:guesses.map(word=>({word,colors:grade(word,answer)}))});
  assert.match(result.commentary,/exactly 1 S/);
  assert.doesNotMatch(result.commentary,/ruled out S/);
  assert.match(readBoard({rows:[{word:'QUIET',colors:'GGGGG'}]}).commentary,/five greens on the first guess/);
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

import {findWordleGrid} from '../js/wordle-grid.js';

test('cropped board extracts a valid final word even with an unreadable earlier row', () => {
  const colors=rows.map(r=>r.colors);
  assert.deepEqual(readCroppedBoard({words:rows.map(r=>r.word),last_word:'crane'},colors),readBoard({rows}));
  const partial=readCroppedBoard({last_word:'CRANE',words:[null,'CLEAR','CRANE'],commentary:'not grounded'},colors);
  assert.doesNotMatch(partial.commentary,/CLEAR|not grounded/);
  assert.equal(readCroppedBoard({last_word:'CRANE',words:[null,'CLEAR','CRANE']},colors).answer,'CRANE');
  assert.equal(readCroppedBoard({last_word:'CRANE'},colors.slice(0,-1)),null);
  assert.equal(readCroppedBoard({last_word:'abc123'},colors),null);
});

function screenshot(colors,{width=360,height=780,palette={B:[58,58,60],Y:[181,159,58],G:[82,141,77]}}={}) {
  const data=new Uint8ClampedArray(width*height*4);
  data.fill(18);
  const paint=(left,top,w,h,rgb)=>{
    for(let y=top;y<top+h;y++)for(let x=left;x<left+w;x++){
      data.set(rgb,(y*width+x)*4);data[(y*width+x)*4+3]=255;
    }
  };
  // A tall whole-phone screenshot with header, board, and page controls.
  for(let r=0;r<colors.length;r++)for(let c=0;c<5;c++){
    const left=16+c*66,top=104+r*66;
    paint(left,top,61,61,palette[colors[r][c]]);
    paint(left+23,top+13,10,33,[248,248,248]);
  }
  return {data,width,height};
}

test('whole portrait screenshot crops to the grid and recognizes colors without OCR',()=>{
  const colors=['BBBBB','BBBBB','BBBYB','YBGBY','YBGBG','GGGGG'];
  const result=findWordleGrid(screenshot(colors));
  assert.deepEqual(result.colors,colors);
  assert.ok(result.y>=99 && result.y<=104 && result.height>=390 && result.height<=400);
  assert.equal(findWordleGrid(screenshot(colors.slice(0,-1))),null);
  const highContrast={B:[120,124,126],G:[249,128,42],Y:[133,192,249]};
  assert.deepEqual(findWordleGrid(screenshot(colors,{palette:highContrast})).colors,colors);
});

test('verified postgames show Kae’s prose in either screenshot path without changing the answer', () => {
  const commentary = "Yesterday dealt you STOIC. CLEAR pinned C and found E, A and R. Obnoxiously efficient.";
  const expected = {answer:'CRANE',guesses:3,commentary};
  assert.deepEqual(readBoard({rows,commentary}),expected);
  assert.deepEqual(readCroppedBoard({words:rows.map(r=>r.word),last_word:'CRANE',commentary},rows.map(r=>r.colors)),expected);
  assert.equal(readBoard({rows:rows.slice(0,-1),commentary}),null);
  for (const invalid of ['x'.repeat(851),'<script>CLEAR is not actually a script tag</script>','A generic note with no reference to any guess.']) {
    assert.equal(readBoard({rows,commentary:invalid}).commentary,readBoard({rows}).commentary);
  }
  const partial=readCroppedBoard({words:['STOIC','CLEAR','CRANE'],last_word:'SLATE',commentary},rows.map(r=>r.colors));
  assert.notEqual(partial.commentary,commentary);
});

import {readHelperBoard} from '../supabase/functions/wordle-screenshot/board.js';
test('in-progress crop keeps aligned completed rows, including dark and high contrast grids',()=>{
 const patterns=['BBGBY','YYGBB','GGGBG'];
 const dark=screenshot(patterns);
 assert.equal(findWordleGrid(dark),null);
 assert.deepEqual(findWordleGrid(dark,{helper:true}).colors,patterns);
 const highContrast={B:[120,124,126],G:[249,128,42],Y:[133,192,249]};
 assert.deepEqual(findWordleGrid(screenshot(patterns,{palette:highContrast}),{helper:true}).colors,patterns);
 assert.deepEqual(readHelperBoard({words:['STARE',null,'GHOST']},patterns),{rows:[
  {word:'STARE',colors:'BBGBY'},{word:'',colors:'YYGBB'},{word:'GHOST',colors:'GGGBG'}]});
 assert.equal(readHelperBoard({words:['STARE']},patterns),null);
 assert.equal(readHelperBoard({rows:[{word:'',colors:'?????'}]}),null);
 assert.deepEqual(readHelperBoard({rows:[{word:'STARE',colors:'GBXYB'}]}),{rows:[{word:'STARE',colors:''}]});
});
