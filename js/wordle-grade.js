// Wordle feedback consumes greens first, then remaining letter counts.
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
