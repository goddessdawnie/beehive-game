// Recompute Wordle feedback, including duplicate letters, before offering to save.
export function grade(guess, answer) {
  const colors = Array(5).fill('B');
  const remaining = new Map();
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) colors[i] = 'G';
    else remaining.set(answer[i], (remaining.get(answer[i]) ?? 0) + 1);
  }
  for (let i = 0; i < 5; i++) {
    if (colors[i] === 'G' || !remaining.get(guess[i])) continue;
    colors[i] = 'Y';
    remaining.set(guess[i], remaining.get(guess[i]) - 1);
  }
  return colors.join('');
}

export function readBoard(result) {
  const rows = result?.rows;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 6) return null;
  if (!rows.every(row => typeof row?.word === 'string' && /^[A-Z]{5}$/.test(row.word)
    && typeof row.colors === 'string' && /^[BGY]{5}$/.test(row.colors))) return null;
  const winner = rows.at(-1);
  if (winner.colors !== 'GGGGG' || rows.slice(0, -1).some(row => row.colors === 'GGGGG')) return null;
  if (!rows.every(row => grade(row.word, winner.word) === row.colors)) return null;
  return {
    answer: winner.word,
    guesses: rows.length,
    commentary: typeof result.commentary === 'string' ? result.commentary.trim().slice(0, 600) : '',
  };
}
