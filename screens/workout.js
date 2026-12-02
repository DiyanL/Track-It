// screens/workout.js — Workout mode: live tracking, prefill, running timer, persistence

import {
  getWorkouts,
  saveSession,
  getActiveSession,
  saveActiveSession,
  clearActiveSession,
  getLastExerciseEntry,
  getSettings
} from '../lib/storage.js';
import { parseWorkout }  from '../lib/parser.js';
import { generateId }    from '../lib/utils.js';
import { openEditPanel } from './edit-panel.js';

// ─── SVG Icons ───────────────────────────────────────────────────────────────

const ICON_BACK = `
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <polyline points="15 18 9 12 15 6"></polyline>
  </svg>`;

const ICON_MORE = `
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="5" r="2"/>
    <circle cx="12" cy="12" r="2"/>
    <circle cx="12" cy="19" r="2"/>
  </svg>`;

const ICON_CHECK = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
       stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>`;

const ICON_CHEVRON_DOWN = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <polyline points="6 9 12 15 18 9"></polyline>
  </svg>`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function workoutTitle(body) {
  if (!body) return 'Workout';
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const firstNonEmpty = lines.find(l => l.trim().length > 0);
  return firstNonEmpty ? firstNonEmpty.trim() : 'Workout';
}

function formatTimer(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const remM = m % 60;
    return `${h}:${String(remM).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─── Bottom sheet & Confirm modal ───────────────────────────────────────────

function openSheet($root, items) {
  return new Promise(resolve => {
    const $el = document.createElement('div');
    $el.className = 'sheet-overlay';
    $el.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="sheet-handle"></div>
        ${items.map(it => `
          <button class="sheet-item${it.cls ? ' ' + it.cls : ''}" data-key="${esc(it.key)}">
            ${esc(it.label)}
          </button>`).join('')}
      </div>`;

    $root.appendChild($el);
    requestAnimationFrame(() => $el.classList.add('sheet-overlay--visible'));

    function close(key) {
      $el.classList.remove('sheet-overlay--visible');
      setTimeout(() => { $el.remove(); resolve(key); }, 280);
    }

    $el.addEventListener('click', e => {
      const btn = e.target.closest('[data-key]');
      close(btn?.dataset.key ?? null);
    });
  });
}

function openConfirm($root, title, message) {
  return new Promise(resolve => {
    const $el = document.createElement('div');
    $el.className = 'modal-overlay';
    $el.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <p class="modal-title">${esc(title)}</p>
        <p class="modal-body">${esc(message)}</p>
        <div class="modal-actions">
          <button class="btn btn--secondary" data-key="cancel">Cancel</button>
          <button class="btn btn--danger" data-key="confirm">Discard</button>
        </div>
      </div>`;

    $root.appendChild($el);
    requestAnimationFrame(() => $el.classList.add('modal-overlay--visible'));

    function close(confirmed) {
      $el.classList.remove('modal-overlay--visible');
      setTimeout(() => { $el.remove(); resolve(confirmed); }, 220);
    }

    $el.addEventListener('click', e => {
      const key = e.target.closest('[data-key]')?.dataset.key;
      if (key === 'confirm') close(true);
      else if (key === 'cancel') close(false);
    });
  });
}

// ─── Session Initialization ──────────────────────────────────────────────────

function buildEntriesForWorkout(workout, existingEntries = []) {
  const settings = getSettings();
  const parsedRows = parseWorkout(workout.body, settings.unit).filter(r => r.parsed);

  return parsedRows.map(row => {
    const existingEntry = existingEntries.find(e => e.exerciseKey === row.exerciseKey);
    const lastEntry = getLastExerciseEntry(row.exerciseKey);
    const plannedSets = row.sets || 1;
    const sets = [];

    for (let i = 0; i < plannedSets; i++) {
      const existingSet = existingEntry?.sets?.[i];
      if (existingSet) {
        sets.push(existingSet);
        continue;
      }

      const prevSet = lastEntry?.sets?.[i];

      // Prefill: last session's value for the same exerciseKey and set index, else plan
      const weight = prevSet?.weight !== undefined ? prevSet.weight : row.weight;
      const reps   = prevSet?.reps !== undefined ? prevSet.reps : (row.repsMin ?? 10);

      let lastDisplay = null;
      if (prevSet) {
        const wtStr = prevSet.weight != null ? `${prevSet.weight} ${row.unit || 'kg'}` : 'BW';
        lastDisplay = `Last: ${wtStr} × ${prevSet.reps}`;
      }

      sets.push({
        weight,
        reps,
        done: false,
        lastDisplay
      });
    }

    return {
      exerciseKey: row.exerciseKey,
      name: row.name,
      unit: row.unit || 'kg',
      sets
    };
  });
}

function buildInitialSession(workout) {
  return {
    id: generateId(),
    workoutId: workout.id,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    entries: buildEntriesForWorkout(workout)
  };
}

// ─── Main Render ─────────────────────────────────────────────────────────────

export function renderWorkout($root, workoutId, navigate) {
  const workouts = getWorkouts();
  const workout = workouts.find(w => w.id === workoutId);

  if (!workout) {
    navigate('/');
    return;
  }

  // Restore active session if matching, otherwise build fresh
  let activeSession = getActiveSession();
  if (!activeSession || activeSession.workoutId !== workoutId || activeSession.finishedAt) {
    activeSession = buildInitialSession(workout);
    saveActiveSession(activeSession);
  }

  // First exercise with incomplete sets is initially expanded
  let expandedIndex = activeSession.entries.findIndex(e => e.sets.some(s => !s.done));
  if (expandedIndex === -1) expandedIndex = 0;

  const title = workoutTitle(workout.body);

  function getElapsedSeconds() {
    return Math.max(0, Math.floor((Date.now() - new Date(activeSession.startedAt).getTime()) / 1000));
  }

  $root.innerHTML = `
    <div class="screen screen-workout">
      <header class="workout-header">
        <button class="icon-btn" id="workout-btn-back" aria-label="Home">
          ${ICON_BACK}
        </button>
        <div class="workout-header-center">
          <span class="workout-header-title">${esc(title)}</span>
          <span class="workout-timer num" id="workout-timer">${formatTimer(getElapsedSeconds())}</span>
        </div>
        <button class="icon-btn" id="workout-btn-more" aria-label="Options">
          ${ICON_MORE}
        </button>
      </header>

      <main class="workout-content" id="workout-content">
        <div class="exercise-list" id="exercise-list"></div>
      </main>

      <footer class="workout-footer">
        <button class="btn-finish" id="btn-finish">
          Finish workout
        </button>
      </footer>
    </div>
  `;

  // ── Timer loop ─────────────────────────────────────────────────────────────

  const $timer = $root.querySelector('#workout-timer');
  const timerInterval = setInterval(() => {
    if (!$root.querySelector('#workout-timer')) {
      clearInterval(timerInterval);
      return;
    }
    $timer.textContent = formatTimer(getElapsedSeconds());
  }, 1000);

  // ── Exercise List Rendering ────────────────────────────────────────────────

  const $list = $root.querySelector('#exercise-list');

  function renderList() {
    $list.innerHTML = activeSession.entries.map((entry, exIdx) => {
      const isExpanded = exIdx === expandedIndex;
      const completedCount = entry.sets.filter(s => s.done).length;
      const totalCount = entry.sets.length;
      const allDone = completedCount === totalCount;

      return `
        <section class="exercise-card ${isExpanded ? 'exercise-card--expanded' : ''}" data-ex-idx="${exIdx}">
          <header class="exercise-card-header" data-action="toggle-exercise" data-ex-idx="${exIdx}">
            <div class="exercise-card-title-group">
              <span class="exercise-card-name ${allDone ? 'exercise-card-name--done' : ''}">${esc(entry.name)}</span>
              ${!isExpanded ? `<span class="exercise-card-summary num">${completedCount} of ${totalCount}</span>` : ''}
            </div>
            <span class="exercise-card-chevron ${isExpanded ? 'chevron--open' : ''}">
              ${ICON_CHEVRON_DOWN}
            </span>
          </header>

          ${isExpanded ? `
            <div class="exercise-card-body">
              <div class="set-rows">
                ${entry.sets.map((set, setIdx) => {
                  return `
                    <div class="set-row ${set.done ? 'set-row--done' : ''}" data-set-idx="${setIdx}">
                      <div class="set-col-label">
                        <span class="set-num">Set ${setIdx + 1}</span>
                        ${set.lastDisplay ? `<span class="set-last text-secondary num">${esc(set.lastDisplay)}</span>` : ''}
                      </div>

                      <div class="set-col-inputs">
                        <div class="input-wrap">
                          <input
                            type="text"
                            inputmode="decimal"
                            pattern="[0-9]*[.,]?[0-9]*"
                            class="set-input num"
                            data-field="weight"
                            data-ex-idx="${exIdx}"
                            data-set-idx="${setIdx}"
                            value="${set.weight != null ? set.weight : ''}"
                            placeholder="BW"
                          />
                          <span class="input-unit">${esc(entry.unit)}</span>
                        </div>

                        <span class="set-multiply">×</span>

                        <div class="input-wrap">
                          <input
                            type="text"
                            inputmode="decimal"
                            pattern="[0-9]*"
                            class="set-input num"
                            data-field="reps"
                            data-ex-idx="${exIdx}"
                            data-set-idx="${setIdx}"
                            value="${set.reps != null ? set.reps : ''}"
                            placeholder="0"
                          />
                          <span class="input-unit">reps</span>
                        </div>
                      </div>

                      <div class="set-col-check">
                        <button
                          class="set-check-btn ${set.done ? 'set-check-btn--done' : ''}"
                          data-action="toggle-set"
                          data-ex-idx="${exIdx}"
                          data-set-idx="${setIdx}"
                          aria-label="Toggle set ${setIdx + 1}"
                        >
                          ${set.done ? ICON_CHECK : ''}
                        </button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      `;
    }).join('');
  }

  renderList();

  // ── Event Handlers ─────────────────────────────────────────────────────────

  // Expand/collapse accordion
  $list.addEventListener('click', e => {
    const header = e.target.closest('[data-action="toggle-exercise"]');
    if (header) {
      const idx = parseInt(header.dataset.exIdx, 10);
      expandedIndex = expandedIndex === idx ? -1 : idx;
      renderList();
      return;
    }

    // Toggle set done
    const checkBtn = e.target.closest('[data-action="toggle-set"]');
    if (checkBtn) {
      const exIdx = parseInt(checkBtn.dataset.exIdx, 10);
      const setIdx = parseInt(checkBtn.dataset.setIdx, 10);
      const currentSet = activeSession.entries[exIdx].sets[setIdx];

      currentSet.done = !currentSet.done;
      saveActiveSession(activeSession);
      renderList();
    }
  });

  // Input changes (weight & reps)
  $list.addEventListener('input', e => {
    const input = e.target.closest('.set-input');
    if (!input) return;

    const exIdx = parseInt(input.dataset.exIdx, 10);
    const setIdx = parseInt(input.dataset.setIdx, 10);
    const field = input.dataset.field;
    const currentSet = activeSession.entries[exIdx].sets[setIdx];

    const val = input.value.trim();
    if (field === 'weight') {
      currentSet.weight = val === '' ? null : parseFloat(val.replace(',', '.')) || 0;
    } else if (field === 'reps') {
      currentSet.reps = val === '' ? 0 : parseInt(val, 10) || 0;
    }

    saveActiveSession(activeSession);
  });

  // Header Back Button: Returns to Home while keeping active session alive
  $root.querySelector('#workout-btn-back').addEventListener('click', () => {
    clearInterval(timerInterval);
    navigate('/');
  });

  // More options ("..." -> Edit workout / Discard)
  $root.querySelector('#workout-btn-more').addEventListener('click', async () => {
    const action = await openSheet($root, [
      { key: 'edit',    label: 'Edit workout' },
      { key: 'discard', label: 'Discard workout', cls: 'sheet-item--danger' },
      { key: 'cancel',  label: 'Cancel', cls: 'sheet-item--cancel' },
    ]);

    if (action === 'edit') {
      openEditPanel($root, workoutId, updatedWorkout => {
        activeSession.entries = buildEntriesForWorkout(updatedWorkout, activeSession.entries);
        saveActiveSession(activeSession);
        const $headerTitle = $root.querySelector('.workout-header-title');
        if ($headerTitle) $headerTitle.textContent = workoutTitle(updatedWorkout.body);
        if (expandedIndex >= activeSession.entries.length) {
          expandedIndex = Math.max(0, activeSession.entries.length - 1);
        }
        renderList();
      });
      return;
    }

    if (action === 'discard') {
      const confirmed = await openConfirm(
        $root,
        'Discard workout?',
        'All logged sets from this session will be lost.'
      );
      if (confirmed) {
        clearInterval(timerInterval);
        clearActiveSession();
        navigate('/');
      }
    }
  });

  // Finish Workout: finalize and save to history
  $root.querySelector('#btn-finish').addEventListener('click', () => {
    clearInterval(timerInterval);
    activeSession.finishedAt = new Date().toISOString();
    saveSession(activeSession);
    clearActiveSession();
    navigate('/');
  });
}

