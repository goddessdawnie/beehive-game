export function connectWordleScreenshot({db, el, easternDate, loadWordle}) {
  const fileInput = el('wordle-screenshot');
  const dateInput = el('wordle-save-date');
  const preview = el('wordle-preview');
  const status = el('wordle-upload-status');
  const commentary = el('wordle-commentary');
  const save = el('wordle-save-answer');
  let result = null;
  let busy = false;
  const setBusy = value => {
    busy = value;
    fileInput.disabled = value;
    save.disabled = value || !result;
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
      const {data, error} = await db.functions.invoke('wordle-screenshot', {body:file});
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
      el('wordle-detected-answer').textContent = data.answer + ' · ' + data.guesses + '/6';
      commentary.textContent = data.commentary || '';
      preview.classList.remove('hidden');
      status.textContent = 'Check the answer and date before saving.';
    } catch (error) {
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
    setBusy(true);
    try {
      const {data, error} = await db.rpc('save_wordle_latest_answer', {p_date:date,p_answer:result.answer});
      if (error) throw new Error('Could not confirm the save. You can retry.');
      status.textContent = data ? 'Saved ' + result.answer + ' for ' + date + '.' : 'A newer answer is already saved. It wasn’t changed.';
      result = null;
      preview.classList.add('hidden');
      if (data) void loadWordle();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  });
}
