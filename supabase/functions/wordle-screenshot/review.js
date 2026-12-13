// Build a small postgame review from checked tile evidence, not an estimated answer pool.
const list = values => new Intl.ListFormat('en', {style:'long',type:'conjunction'}).format(values);
const slot = i => 'slot ' + (i + 1);
const pattern = fixed => fixed.map(x => x || '·').join(' ');

function describe(move) {
  const wins = [];
  if (move.greens.length) wins.push('locked ' + list(move.greens.map(i => move.word[i] + ' in ' + slot(i))));
  if (move.yellows.length) wins.push('found ' + list(move.yellows) + ' in the word, but in the wrong ' +
    (move.yellows.length === 1 ? 'spot' : 'spots'));
  if (move.limits.length) wins.push('showed there ' + (move.limits.length === 1 ? 'was ' : 'were ') +
    'exactly ' + list(move.limits.map(([letter,count]) => count + ' ' + letter + (count === 1 ? '' : 's'))));
  if (move.newGray.length) wins.push('ruled out ' + list(move.newGray));
  return wins.length ? list(wins) : '';
}

function reviewMoves(rows) {
  const known = new Map(); // Greatest proven count for each letter.
  const upper = new Map(); // Absent letters or counts bounded by gray duplicates.
  const fixed = Array(5).fill(null);
  return rows.map(({word,colors}) => {
    const move = {word, greens:[], yellows:[], limits:[], newGray:[], recycledGray:[], abandoned:[],
      before:fixed.slice(), after:null, gain:0};
    const evidence = new Map();
    for (let i=0; i<5; i++) {
      const letter = word[i];
      if (!evidence.has(letter)) evidence.set(letter,{hits:0, misplaced:false, gray:0});
      const entry = evidence.get(letter);
      if (fixed[i] && fixed[i] !== letter) move.abandoned.push(i);
      if (colors[i] === 'G') {
        entry.hits++;
        if (!fixed[i]) move.greens.push(i);
        fixed[i] = letter;
      } else if (colors[i] === 'Y') {
        entry.hits++;
        entry.misplaced = true;
      } else {
        entry.gray++;
        if (upper.get(letter) === 0 && !move.recycledGray.includes(letter))
          move.recycledGray.push(letter);
      }
    }
    for (const [letter,{hits,misplaced,gray}] of evidence) {
      if (hits > (known.get(letter) ?? 0)) {
        if (misplaced && !move.greens.some(i => word[i] === letter)) move.yellows.push(letter);
        known.set(letter,hits);
      }
      if (gray > 0 && (!upper.has(letter) || hits < upper.get(letter))) {
        upper.set(letter,hits);
        if (hits === 0) move.newGray.push(letter);
        else move.limits.push([letter,hits]);
      }
    }
    move.after=fixed.slice();
    move.gain=move.greens.length*4+move.yellows.length*3+move.limits.length*2+move.newGray.length;
    return move;
  });
}

export function reviewSolvedBoard(rows) {
  if (rows.length === 1) return rows[0].word + ' went straight through: five greens on the first guess. ' +
    'No narrowing phase to review; the board can’t tell us whether it was a hunch or a lucky opener.';
  const moves = reviewMoves(rows.slice(0,-1));
  const paragraphs=[];
  const opening = moves[0];
  paragraphs.push(opening.word + ' ' + describe(opening) +
    (opening.greens.length ? ', leaving ' + pattern(opening.after) + '.' : '.'));

  if (moves.length > 1) {
    // Separate the opener and focus on the best informative follow-up, weighing placement more than elimination.
    const turn = moves.slice(1).reduce((best,move) => move.gain >= best.gain ? move : best);
    const detail=describe(turn);
    if (detail) paragraphs.push(turn.word + (turn.gain > 0 ? ' was the key follow-up: it ' : ' ') + detail +
      (turn.greens.length ? ', taking the pattern from ' + pattern(turn.before) + ' to ' + pattern(turn.after) : '') + '.');

    const other = moves.filter(move => move !== turn && move !== opening);
    const probe = other.reduce((best,move) => {
      const score= move.recycledGray.length * 2 + move.abandoned.length + move.greens.length;
      return !best || score > best.score ? {move,score} : best;
    },null)?.move;
    if (probe) {
      const tradeoffs = [];
      if (probe.recycledGray.length) tradeoffs.push('reused already gray ' + list(probe.recycledGray));
      if (probe.abandoned.length) tradeoffs.push('moved off ' + list(probe.abandoned.map(i=>probe.before[i]+' in '+slot(i))));
      const clue = describe(probe);
      if (tradeoffs.length) paragraphs.push(probe.word + ' ' + list(tradeoffs) + '. ' +
        (clue ? 'The trade-off was still useful: it '+clue+'.' : 'It didn’t add any new letter or green-position clues in this review.'));
      else if (clue) paragraphs.push(probe.word + ' also ' + clue + '.');
    }
  }

  const last=moves.at(-1);
  const answer=rows.at(-1).word;
  const locked=last.after.filter(Boolean).length;
  if (locked === 5) {
    paragraphs.push('The finish: every slot had turned green somewhere across the earlier guesses. '+answer+
      ' put all five together in one row to close it out in '+rows.length+'/6.');
  } else if (locked === 4) {
    const i=last.after.findIndex(x=>!x);
    const changed=last.word[i]!==answer[i];
    paragraphs.push('The finish: ' + pattern(last.after) + ' had one slot left. ' + answer +
      (changed ? ' used ' + answer[i] + ' rather than ' + last.word[i] + ' in ' + slot(i) : ' supplied ' + answer[i] + ' in ' + slot(i)) +
      ' to close it out in ' + rows.length + '/6.');
  } else {
    paragraphs.push('The finish: ' + (locked ? answer+' fit '+pattern(last.after) : answer+' put the letters in place without a green slot already fixed') +
      ' and took it to five greens in ' + rows.length + '/6.');
  }
  return paragraphs.join('\n\n');
}
