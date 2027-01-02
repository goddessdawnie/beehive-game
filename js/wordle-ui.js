import {prepareWordleImage} from './wordle-grid.js?v=20270102-kaedoku11';

export function connectWordleScreenshot({db, el, easternDate, loadWordle, refreshRewards=()=>{}}) {
  const fileInput = el('wordle-screenshot');
  const answerInput = el('wordle-answer-entry');
  const detected = el('wordle-detected-answer');
  const dateInput = el('wordle-save-date');
  const preview = el('wordle-preview');
  const status = el('wordle-upload-status');
  const commentary = el('wordle-commentary');
  const save = el('wordle-save-answer');
  commentary.style.whiteSpace = 'pre-line';
  let result = null;
  let busy = false;
  const setBusy = value => {
    busy = value;
    fileInput.disabled = value;
    save.disabled = value || !result;
    answerInput.disabled = value;
    dateInput.disabled = value;
  };

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file || busy) return;
    const puzzleDate = easternDate();
    result = null;
    preview.classList.add('hidden');
    commentary.textContent = '';
    status.textContent = '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024) {
      status.textContent = 'Choose a JPEG, PNG, or WebP screenshot up to 6 MB.';
      return;
    }
    setBusy(true);
    status.textContent = 'Reading the screenshot…';
    try {
      const {data, error} = await db.functions.invoke('wordle-screenshot', await prepareWordleImage(file));
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        throw new Error(details?.error || 'Could not read this screenshot. Nothing was saved.');
      }
      if (!/^[A-Z]{5}$/.test(data?.answer ?? '') || !Number.isInteger(data?.guesses) || data.guesses < 1 || data.guesses > 6) {
        throw new Error('Could not verify a solved grid. Nothing was saved.');
      }
      result = data;
      dateInput.max = easternDate();
      dateInput.value = puzzleDate;
      detected.textContent = data.answer + ' · ' + data.guesses + '/6';
      answerInput.value = data.answer;
      commentary.textContent = data.commentary || '';
      preview.classList.remove('hidden');
      status.textContent = 'Check the answer and date before saving.';
    } catch (error) {
      result = {};
      dateInput.max = easternDate();
      dateInput.value = puzzleDate;
      answerInput.value = '';
      detected.textContent = 'Enter the solved word if you want to save it manually.';
      preview.classList.remove('hidden');
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  });

  save.addEventListener('click', async () => {
    if (busy || !result) return;
    if (!dateInput.value || !dateInput.reportValidity()) {
      status.textContent = 'Choose the puzzle date.';
      return;
    }
    const date = dateInput.value;
    const answer = answerInput.value.trim().toUpperCase();
    if (!/^[A-Z]{5}$/.test(answer)) {
      status.textContent = 'Enter the five-letter answer.';
      answerInput.focus();
      return;
    }
    setBusy(true);
    try {
      const {data, error} = await db.rpc('save_wordle_completion', {p_date:date,p_answer:answer});
      if (error || typeof data?.saved!=='boolean' || ![0,2].includes(data.coins)) throw new Error('Could not confirm the save. You can retry.');
      status.textContent = data.saved ? 'Saved ' + answer + ' for ' + date + '.' + (data.coins===2?' Two coins earned.':' Already credited for this date.') : 'A newer answer is already saved. It wasn’t changed.';
      result = null;
      preview.classList.add('hidden');
      if (data.saved) { void loadWordle(); void refreshRewards(); }
    } catch (error) {
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  });
}
