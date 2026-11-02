// screens/home.js — Home screen: workout list, long-press context menu, delete confirm

import { getWorkouts, deleteWorkout, getActiveSession } from '../lib/storage.js';
import { parseWorkout }               from '../lib/parser.js';
import { formatHeaderDate, timeAgo }  from '../lib/utils.js';
import { openSettingsSheet }          from './settings.js';

// ─── SVG icons ───────────────────────────────────────────────────────────────

const ICON_SETTINGS = `
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <circle cx="12" cy="12" r="3"></circle>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
  </svg>`;

const ICON_PLUS = `
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
    <line x1="12" y1="5" x2="12" y2="19"/>
    <line x1="5"  y1="12" x2="19" y2="12"/>
  </svg>`;

const ICON_PENCIL = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
  </svg>`;

const ICON_GRID = `
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="1.8"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3"  y="3"  width="7" height="7" rx="1.5"/>
    <rect x="14" y="3"  width="7" height="7" rx="1.5"/>
    <rect x="3"  y="14" width="7" height="7" rx="1.5"/>
    <rect x="14" y="14" width="7" height="7" rx="1.5"/>
  </svg>`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function workoutTitle(body) {
  if (!body) return 'Untitled workout';
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const firstNonEmpty = lines.find(l => l.trim().length > 0);
  return firstNonEmpty ? firstNonEmpty.trim() : 'Untitled workout';
}

function exerciseCount(body) {
  if (!body) return 0;
  return parseWorkout(body).filter(r => r.parsed).length;
}

// ─── Workout card HTML ───────────────────────────────────────────────────────

function cardHtml(w) {
  const title = workoutTitle(w.body);
  const count = exerciseCount(w.body);
  const noun  = count === 1 ? 'exercise' : 'exercises';
  const meta  = `${count} ${noun} · ${timeAgo(w.updatedAt)}`;

  return `
    <li class="workout-card" data-id="${esc(w.id)}">
      <div class="workout-card-body">
        <p class="workout-title">${esc(title)}</p>
        <p class="workout-meta">${meta}</p>
      </div>
      <button class="icon-btn workout-edit-btn"
              aria-label="Edit ${esc(title)}"
              data-id="${esc(w.id)}">
        ${ICON_PENCIL}
      </button>
    </li>`;
}

// ─── Bottom sheet (iOS-style action sheet) ───────────────────────────────────

/**
 * Show a bottom sheet with given items and resolve with the chosen key (or null).
 * @param {HTMLElement} $root
 * @param {{ key: string, label: string, cls?: string }[]} items
 * @returns {Promise<string|null>}
 */
function openSheet($root, items) {
  return new Promise(resolve => {
    const $el = document.createElement('div');
    $el.className = 'sheet-overlay';
    $el.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Workout options">
        <div class="sheet-handle"></div>
        ${items.map(it => `
          <button class="sheet-item${it.cls ? ' ' + it.cls : ''}"
                  data-key="${esc(it.key)}">
            ${esc(it.label)}
          </button>`).join('')}
      </div>`;

    $root.appendChild($el);
    requestAnimationFrame(() => $el.classList.add('sheet-overlay--visible'));

    function close(key) {
      $el.classList.remove('sheet-overlay--visible');
      setTimeout(() => { $el.remove(); resolve(key); }, 280);
    }

    // Close on backdrop tap or any button
    $el.addEventListener('click', e => {
      const btn = e.target.closest('[data-key]');
      close(btn?.dataset.key ?? null);
    });
  });
}

// ─── Confirm modal ───────────────────────────────────────────────────────────

/**
 * Show a confirmation modal and resolve with true (confirm) or false (cancel).
 * @param {HTMLElement} $root
 * @param {string} title
 * @param {string} message
 * @returns {Promise<boolean>}
 */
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
          <button class="btn btn--danger"    data-key="confirm">Delete</button>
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
      // Clicking the backdrop (no data-key) does nothing — confirm is intentional
    });
  });
}

// ─── Main render ─────────────────────────────────────────────────────────────

/**
 * Render the Home screen into $root.
 * @param {HTMLElement} $root
 * @param {(path: string) => void} navigate
 */
export function renderHome($root, navigate) {
  const workouts = getWorkouts();
  const activeSession = getActiveSession();

  $root.innerHTML = `
    <div class="screen screen-home">
      <header class="app-header">
        <span class="header-date">${formatHeaderDate(new Date())}</span>
        <span class="wordmark">TrackIt</span>
        <button class="icon-btn" id="btn-new" aria-label="New workout">
          ${ICON_PLUS}
        </button>
      </header>
      <main class="screen-content" id="home-content">
        ${activeSession && !activeSession.finishedAt
          ? `<div class="active-workout-banner" id="banner-active" data-id="${esc(activeSession.workoutId)}">
               <span class="active-workout-badge">Workout in progress</span>
               <span class="active-workout-action">Resume →</span>
             </div>`
          : ''}
        ${workouts.length === 0
          ? `<div class="empty-state">
               <p>No workouts yet.</p>
               <p class="empty-secondary">Tap + to create your first workout.</p>
             </div>`
          : `<ul class="workout-list" aria-label="Your workouts">
               ${workouts.map(cardHtml).join('')}
             </ul>`}
      </main>
    </div>
    <nav class="tab-bar" role="navigation" aria-label="Main">
      <button class="tab tab--active" aria-current="page" aria-label="Workouts">
        ${ICON_GRID}
        <span>Workouts</span>
      </button>
      <button class="tab" id="tab-btn-settings" aria-label="Settings">
        ${ICON_SETTINGS}
        <span>Settings</span>
      </button>
    </nav>`;

  const $content = $root.querySelector('#home-content');

  // ── Settings sheet trigger ────────────────────────────────────────────────
  $root.querySelector('#tab-btn-settings').addEventListener('click', () => {
    openSettingsSheet($root, () => {
      renderHome($root, navigate);
    });
  });

  // ── New workout ───────────────────────────────────────────────────────────

  $root.querySelector('#btn-new').addEventListener('click', () => {
    navigate('/edit/new');
  });

  // ── Tap to start / tap pencil to edit (delegation) ───────────────────────

  $content.addEventListener('click', e => {
    // Active workout resume banner
    const banner = e.target.closest('#banner-active');
    if (banner) {
      navigate(`/workout/${banner.dataset.id}`);
      return;
    }

    // Pencil icon button → editor
    const editBtn = e.target.closest('.workout-edit-btn');
    if (editBtn) {
      e.stopPropagation();
      navigate(`/edit/${editBtn.dataset.id}`);
      return;
    }

    // Card body tap → start workout (Phase 4)
    const card = e.target.closest('.workout-card');
    if (card) {
      navigate(`/workout/${card.dataset.id}`);
    }
  });

  // ── Long-press → context menu ─────────────────────────────────────────────

  let lpTimer  = null;
  let lpStartX = 0;
  let lpStartY = 0;

  $content.addEventListener('touchstart', e => {
    const card = e.target.closest('.workout-card');
    // Ignore long-press on the pencil button itself
    if (!card || e.target.closest('.workout-edit-btn')) return;

    lpStartX = e.touches[0].clientX;
    lpStartY = e.touches[0].clientY;

    lpTimer = setTimeout(async () => {
      lpTimer = null;

      const id = card.dataset.id;
      const w  = getWorkouts().find(w => w.id === id);
      if (!w) return;

      const title = workoutTitle(w.body);

      const key = await openSheet($root, [
        { key: 'edit',   label: 'Edit' },
        { key: 'delete', label: 'Delete', cls: 'sheet-item--danger' },
        { key: 'cancel', label: 'Cancel', cls: 'sheet-item--cancel' },
      ]);

      if (key === 'edit') {
        navigate(`/edit/${id}`);
        return;
      }

      if (key === 'delete') {
        const confirmed = await openConfirm(
          $root,
          'Delete workout?',
          `"${title}" will be permanently removed.`,
        );
        if (confirmed) {
          deleteWorkout(id);
          renderHome($root, navigate); // refresh list
        }
      }
    }, 500);
  }, { passive: true });

  function cancelLp() {
    clearTimeout(lpTimer);
    lpTimer = null;
  }

  $content.addEventListener('touchmove', e => {
    if (!lpTimer) return;
    const dx = Math.abs(e.touches[0].clientX - lpStartX);
    const dy = Math.abs(e.touches[0].clientY - lpStartY);
    if (dx > 8 || dy > 8) cancelLp();
  }, { passive: true });

  $content.addEventListener('touchend',    cancelLp, { passive: true });
  $content.addEventListener('touchcancel', cancelLp, { passive: true });

  // Context menu for desktop mouse support
  $content.addEventListener('contextmenu', async e => {
    const card = e.target.closest('.workout-card');
    if (!card) return;
    e.preventDefault();
    const id = card.dataset.id;
    const w  = getWorkouts().find(w => w.id === id);
    if (!w) return;

    const title = workoutTitle(w.body);
    const key = await openSheet($root, [
      { key: 'edit',   label: 'Edit' },
      { key: 'delete', label: 'Delete', cls: 'sheet-item--danger' },
      { key: 'cancel', label: 'Cancel', cls: 'sheet-item--cancel' },
    ]);

    if (key === 'edit') {
      navigate(`/edit/${id}`);
    } else if (key === 'delete') {
      const confirmed = await openConfirm(
        $root,
        'Delete workout?',
        `"${title}" will be permanently removed.`,
      );
      if (confirmed) {
        deleteWorkout(id);
        renderHome($root, navigate);
      }
    }
  });
}

