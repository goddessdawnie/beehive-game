import assert from 'node:assert/strict';
import {test} from 'node:test';
import {grade, readBoard, readCroppedBoard} from '../supabase/functions/wordle-screenshot/board.js';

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

import {findWordleGrid} from '../js/wordle-grid.js';

test('cropped board extracts a valid final word even with an unreadable earlier row', () => {
  const colors=rows.map(r=>r.colors);
  assert.equal(readCroppedBoard({words:rows.map(r=>r.word),last_word:'crane'},colors).answer,'CRANE');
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
