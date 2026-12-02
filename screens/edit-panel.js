// screens/edit-panel.js — Minimalist Edit Workout panel with explicit Update button

import { getWorkouts, saveWorkout } from '../lib/storage.js';
import { highlightWorkoutText }     from '../lib/highlight.js';

const ICON_CLOSE = `
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  </svg>`;

/**
 * Open a slide-up panel to edit an existing workout note and save changes explicitly.
 * @param {HTMLElement} $root
 * @param {string} workoutId
 * @param {(updatedWorkout: { id: string, body: string, updatedAt: string }) => void} [onSaved]
 */
export function openEditPanel($root, workoutId, onSaved) {
  const workout = getWorkouts().find(w => w.id === workoutId);
  if (!workout) return;

  const $overlay = document.createElement('div');
  $overlay.className = 'sheet-overlay edit-panel-overlay';
  $overlay.innerHTML = `
    <div class="sheet edit-panel-sheet" role="dialog" aria-modal="true" aria-label="Edit workout">
      <div class="sheet-handle"></div>

      <header class="edit-panel-header">
        <span class="edit-panel-title">Edit workout</span>
        <button class="icon-btn edit-panel-close-btn" id="edit-panel-btn-close" aria-label="Close">
          ${ICON_CLOSE}
        </button>
      </header>

      <div class="edit-panel-body">
        <div class="editor-backdrop edit-panel-backdrop" id="edit-panel-backdrop" aria-hidden="true"></div>
        <textarea
          class="editor-textarea edit-panel-textarea"
          id="edit-panel-textarea"
          spellcheck="false"
          autocapitalize="sentences"
          autocomplete="off"
          placeholder="Workout title&#10;bench press - 2x5 70kg"
        ></textarea>
      </div>

      <p class="edit-panel-error" id="edit-panel-error" role="alert"></p>

      <footer class="edit-panel-footer">
        <button class="btn btn--secondary edit-panel-cancel" id="edit-panel-btn-cancel">
          Cancel
        </button>
        <button class="btn btn--primary edit-panel-save" id="edit-panel-btn-save">
          Update
        </button>
      </footer>
    </div>
  `;

  $root.appendChild($overlay);
  requestAnimationFrame(() => $overlay.classList.add('sheet-overlay--visible'));

  const $sheet    = $overlay.querySelector('.edit-panel-sheet');
  const $textarea = $overlay.querySelector('#edit-panel-textarea');
  const $backdrop = $overlay.querySelector('#edit-panel-backdrop');
  const $error    = $overlay.querySelector('#edit-panel-error');
  const $saveBtn  = $overlay.querySelector('#edit-panel-btn-save');

  $textarea.value = workout.body || '';
  $backdrop.innerHTML = highlightWorkoutText($textarea.value, { emphasizeFirstLine: false });

  function syncScroll() {
    $backdrop.scrollTop  = $textarea.scrollTop;
    $backdrop.scrollLeft = $textarea.scrollLeft;
  }

  function updateViewportHeight() {
    if (!window.visualViewport) return;
    const vh = window.visualViewport.height;
    $sheet.style.maxHeight = `${Math.floor(vh * 0.92)}px`;
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      closePanel();
    }
  }

  let closed = false;
  function closePanel() {
    if (closed) return;
    closed = true;
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', updateViewportHeight);
    }
    document.removeEventListener('keydown', onKeyDown);
    $overlay.classList.remove('sheet-overlay--visible');
    setTimeout(() => $overlay.remove(), 280);
  }

  updateViewportHeight();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateViewportHeight);
  }
  document.addEventListener('keydown', onKeyDown);

  $textarea.addEventListener('input', () => {
    $backdrop.innerHTML = highlightWorkoutText($textarea.value, { emphasizeFirstLine: false });
    syncScroll();
    if ($error.textContent) {
      $error.textContent = '';
    }
    $saveBtn.disabled = !$textarea.value.trim();
  });

  $textarea.addEventListener('scroll', syncScroll);

  $overlay.querySelector('#edit-panel-btn-close').addEventListener('click', closePanel);
  $overlay.querySelector('#edit-panel-btn-cancel').addEventListener('click', closePanel);
  $overlay.addEventListener('click', e => {
    if (e.target === $overlay) closePanel();
  });

  $saveBtn.addEventListener('click', () => {
    const body = $textarea.value;
    if (!body.trim()) {
      $error.textContent = 'Workout note cannot be empty.';
      $textarea.focus();
      return;
    }

    const updated = {
      id: workout.id,
      body,
      updatedAt: new Date().toISOString()
    };
    saveWorkout(updated);
    closePanel();
    if (typeof onSaved === 'function') {
      onSaved(updated);
    }
  });
}

