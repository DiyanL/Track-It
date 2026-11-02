// screens/editor.js — Editor screen with mirrored syntax-highlighting layer and autosave

import { getWorkouts, saveWorkout } from '../lib/storage.js';
import { generateId } from '../lib/utils.js';

const ICON_BACK = `
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <polyline points="15 18 9 12 15 6"></polyline>
  </svg>`;

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Highlight a line for the backdrop mirroring layer.
 * Preserves the exact character sequence of the input.
 */
function highlightLine(line, index) {
  if (index === 0) {
    // First line is bold and large (title)
    return `<span class="editor-line--first">${esc(line)}</span>`;
  }

  // Check if line matches an exercise pattern
  const lineMatch = line.match(/^(.+?\s+[-–]\s+)(\d+\s*[x×]\s*\d+(?:-\d+)?)(.*)$/i);
  if (!lineMatch) {
    return `<span class="hl-dim">${esc(line)}</span>`;
  }

  const [, prefix, setsReps, rest] = lineMatch;
  let html = `<span class="hl-dim">${esc(prefix)}</span><span class="hl-sets-reps">${esc(setsReps)}</span>`;

  if (rest) {
    const weightMatch = rest.match(/^(\s*)([\d.,]+(?:\s*(?:kg|lb))?)(.*)$/i);
    if (weightMatch) {
      const [, spaceBefore, weightToken, trailing] = weightMatch;
      if (spaceBefore) html += `<span class="hl-dim">${esc(spaceBefore)}</span>`;
      html += `<span class="hl-weight">${esc(weightToken)}</span>`;
      if (trailing) html += `<span class="hl-dim">${esc(trailing)}</span>`;
    } else {
      html += `<span class="hl-dim">${esc(rest)}</span>`;
    }
  }

  return html;
}

/**
 * Build HTML for backdrop layer given raw text.
 */
function highlightText(text) {
  const lines = text.split('\n');
  const highlighted = lines.map((line, idx) => highlightLine(line, idx)).join('\n');
  // Trailing newline needs a break/space so backdrop matches textarea height exactly
  return text.endsWith('\n') ? highlighted + ' ' : highlighted;
}

/**
 * Render the full-screen Editor screen.
 * @param {HTMLElement} $root
 * @param {string} workoutId
 * @param {(path: string) => void} navigate
 */
export function renderEditor($root, workoutId, navigate) {
  const isNew = workoutId === 'new';
  const workouts = getWorkouts();
  let workout = workouts.find(w => w.id === workoutId);

  if (!workout) {
    workout = {
      id: isNew ? generateId() : workoutId,
      body: '',
      updatedAt: new Date().toISOString()
    };
  }

  $root.innerHTML = `
    <div class="screen screen-editor">
      <header class="editor-header">
        <button class="icon-btn" id="editor-btn-back" aria-label="Back">
          ${ICON_BACK}
        </button>
        <span class="editor-status" id="editor-status">Saved</span>
      </header>

      <div class="editor-body">
        <div class="editor-backdrop" id="editor-backdrop" aria-hidden="true"></div>
        <textarea
          class="editor-textarea"
          id="editor-textarea"
          spellcheck="false"
          autocapitalize="sentences"
          autocomplete="off"
          placeholder="Workout title&#10;bench press - 2x5 70kg&#10;incline db press - 2x6-8 25kg"
        ></textarea>
      </div>
    </div>
  `;

  const $textarea = $root.querySelector('#editor-textarea');
  const $backdrop = $root.querySelector('#editor-backdrop');
  const $status = $root.querySelector('#editor-status');
  const $backBtn = $root.querySelector('#editor-btn-back');

  $textarea.value = workout.body;
  $backdrop.innerHTML = highlightText(workout.body);

  let saveTimer = null;

  function setStatus(text) {
    $status.textContent = text;
    $status.style.opacity = text ? '1' : '0';
  }

  function syncScroll() {
    $backdrop.scrollTop = $textarea.scrollTop;
    $backdrop.scrollLeft = $textarea.scrollLeft;
  }

  function saveImmediately() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const body = $textarea.value;
    // Don't save blank new workout
    if (isNew && !body.trim()) {
      return;
    }
    workout.body = body;
    workout.updatedAt = new Date().toISOString();
    saveWorkout(workout);
    setStatus('Saved');
  }

  function scheduleAutosave() {
    setStatus('Saving...');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveImmediately();
    }, 500);
  }

  $textarea.addEventListener('input', () => {
    $backdrop.innerHTML = highlightText($textarea.value);
    syncScroll();
    scheduleAutosave();
  });

  $textarea.addEventListener('scroll', syncScroll);

  $backBtn.addEventListener('click', () => {
    saveImmediately();
    navigate('/');
  });

  window.addEventListener('beforeunload', saveImmediately);
  window.addEventListener('pagehide', saveImmediately);

  // Focus textarea on mount
  requestAnimationFrame(() => {
    $textarea.focus();
    if ($textarea.value) {
      $textarea.setSelectionRange($textarea.value.length, $textarea.value.length);
    }
  });
}

