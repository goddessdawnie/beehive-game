// Executable games are installed in source, never loaded from database-provided URLs.
const sourceGames=['three', 'wordle', 'sudoku', 'wumpus', '2048', 'kaedoku', 'gem-vault', 'cryptogram', 'nonogram', 'pixel-paint', 'acrostic', 'hex-wumpus'];
// A still-cached older HTML shell may load a fresh registry. Only intersect
// the source-defined executable choices with the actual shell markup.
export const installedGames=Object.freeze(sourceGames.filter(key=>typeof document==='undefined'||
 (document.getElementById('open-'+key)&&document.getElementById('play-'+key))));
export function enabledGames(records) {
  const disabled = new Set(records.filter(row => row.enabled === false).map(row => row.game_key));
  return new Set(installedGames.filter(key => !disabled.has(key)));
}
export function renderGameRegistry(document, enabled) {
  for (const key of installedGames) {
    const button = document.getElementById('open-' + key);
    const panel = document.getElementById('play-' + key);
    if(!button||!panel)continue;
    button.classList.toggle('game-registry-hidden', !enabled.has(key));
    button.disabled = !enabled.has(key);
    if (!enabled.has(key) && !panel.classList.contains('hidden')) {
      panel.classList.add('hidden');
      document.getElementById('play-library').classList.remove('hidden');
    }
  }
}
