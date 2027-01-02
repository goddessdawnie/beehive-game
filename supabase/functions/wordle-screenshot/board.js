import {reviewSolvedBoard} from './review.js';

// Recompute Wordle feedback, including duplicate letters, before offering to save.
import {grade} from '../../../js/wordle-grade.js';
export {grade};

function selectCommentary(value, fallback, rows) {
  if (typeof value !== 'string') return fallback;
  const prose = value.trim();
  // Optional prose must never invalidate a recognized board or participate in saving.
  return prose.length >= 35 && prose.length <= 850 && !/[<>]/.test(prose) &&
    rows.some(({word}) => new RegExp(`\\b${word}\\b`, 'i').test(prose)) ? prose : fallback;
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
    commentary: selectCommentary(result.commentary, reviewSolvedBoard(rows), rows),
  };
}

// The browser supplied colors from five regular tile columns in the image.
// A misread earlier guess must not defeat a readable all-green final row.
export function readCroppedBoard(result, colors) {
  if (!Array.isArray(colors) || colors.length < 1 || colors.length > 6 ||
      !colors.every(row => /^[BGY]{5}$/.test(row)) || colors.at(-1) !== 'GGGGG') return null;
  const words = Array.isArray(result?.words) ? result.words.map(normalizeWord) : [];
  const final = normalizeWord(result?.last_word);
  const derived = words.length === colors.length && words.every(Boolean) ?
    readBoard({rows:colors.map((row,i)=>({word:words[i],colors:row})), commentary:result?.commentary}) : null;
  if (derived && (!final || derived.answer === final)) return derived;
  if (!final) return null;
  return { answer:final, guesses:colors.length,
    commentary:'I could read the winning row, but not the earlier guesses well enough to comment on them.' };
}

function normalizeWord(value) {
  if (typeof value !== 'string') return '';
  const word = value.trim().toUpperCase();
  return /^[A-Z]{5}$/.test(word) ? word : '';
}

// Helper transcription is only evidence for an editable preview, never a save or answer.
export function readHelperBoard(result, colors = null) {
  const rows = colors ? (Array.isArray(result?.words) && result.words.length === colors.length ? colors.map((c,i)=>({word:result.words[i],colors:c})) : null) : result?.rows;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 6) return null;
  if (colors && !colors.every(c=>/^[BGY]{5}$/.test(c))) return null;
  const normalized = rows.map(row=>({word:normalizeWord(row?.word),colors:typeof row?.colors==='string'&&/^[BGY]{5}$/.test(row.colors)?row.colors:''}));
  if (normalized.every(r=>!r.word && !r.colors)) return null;
  return {rows:normalized};
}
