// screens/editor.js — Editor screen with mirrored syntax-highlighting layer and autosave

import { getWorkouts, saveWorkout } from '../lib/storage.js';
import { generateId } from '../lib/utils.js';
import { highlightWorkoutText } from '../lib/highlight.js';

const ICON_BACK = `
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <polyline points="15 18 9 12 15 6"></polyline>
  </svg>`;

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
  $backdrop.innerHTML = highlightWorkoutText(workout.body, { emphasizeFirstLine: true });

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
    if (!$textarea.isConnected) {
      cleanupListeners();
      return;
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
    $backdrop.innerHTML = highlightWorkoutText($textarea.value, { emphasizeFirstLine: true });
    syncScroll();
    scheduleAutosave();
  });

  $textarea.addEventListener('scroll', syncScroll);

  function cleanupListeners() {
    window.removeEventListener('beforeunload', saveImmediately);
    window.removeEventListener('pagehide', saveImmediately);
  }

  $backBtn.addEventListener('click', () => {
    cleanupListeners();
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

