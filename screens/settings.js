// screens/settings.js — Settings bottom sheet: kg/lb toggle, JSON export & import

import { getSettings, saveSettings, exportAllData, importData } from '../lib/storage.js';

const ICON_CLOSE = `
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  </svg>`;

const ICON_DOWNLOAD = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
    <polyline points="7 10 12 15 17 10"></polyline>
    <line x1="12" y1="15" x2="12" y2="3"></line>
  </svg>`;

const ICON_UPLOAD = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
       stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
       aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
    <polyline points="17 8 12 3 7 8"></polyline>
    <line x1="12" y1="3" x2="12" y2="15"></line>
  </svg>`;

/**
 * Open the settings sheet over the current view.
 * @param {HTMLElement} $root
 * @param {() => void} onUpdate Callback when data or settings change
 */
export function openSettingsSheet($root, onUpdate) {
  let settings = getSettings();

  const $overlay = document.createElement('div');
  $overlay.className = 'sheet-overlay';
  $overlay.innerHTML = `
    <div class="sheet settings-sheet" role="dialog" aria-modal="true" aria-label="Settings">
      <div class="sheet-handle"></div>

      <header class="settings-header">
        <span class="settings-title">Settings</span>
        <button class="icon-btn settings-close-btn" id="settings-btn-close" aria-label="Close settings">
          ${ICON_CLOSE}
        </button>
      </header>

      <div class="settings-content">
        <!-- Unit Preference -->
        <div class="settings-group">
          <div class="settings-row">
            <span class="settings-label">Default unit</span>
            <div class="segmented-control" role="radiogroup" aria-label="Default weight unit">
              <button class="segment-btn ${settings.unit === 'kg' ? 'segment-btn--active' : ''}" data-unit="kg">
                kg
              </button>
              <button class="segment-btn ${settings.unit === 'lb' ? 'segment-btn--active' : ''}" data-unit="lb">
                lb
              </button>
            </div>
          </div>
        </div>

        <!-- Data Backup & Restore -->
        <div class="settings-group">
          <p class="settings-section-title">Data & Storage</p>

          <button class="settings-action-btn" id="btn-export">
            <span class="settings-action-icon">${ICON_DOWNLOAD}</span>
            <span class="settings-action-text">Export data (JSON)</span>
          </button>

          <button class="settings-action-btn" id="btn-import">
            <span class="settings-action-icon">${ICON_UPLOAD}</span>
            <span class="settings-action-text">Import data (JSON)</span>
          </button>

          <input type="file" id="settings-file-input" accept=".json,application/json" style="display:none;" />
        </div>

        <div class="settings-status" id="settings-status"></div>
      </div>
    </div>
  `;

  $root.appendChild($overlay);
  requestAnimationFrame(() => $overlay.classList.add('sheet-overlay--visible'));

  function closeSheet() {
    $overlay.classList.remove('sheet-overlay--visible');
    setTimeout(() => {
      $overlay.remove();
    }, 280);
  }

  const $status = $overlay.querySelector('#settings-status');

  function showStatus(msg, isError = false) {
    $status.textContent = msg;
    $status.className = 'settings-status ' + (isError ? 'settings-status--error' : 'settings-status--success');
    setTimeout(() => {
      if ($status) $status.textContent = '';
    }, 4000);
  }

  // Close handlers
  $overlay.querySelector('#settings-btn-close').addEventListener('click', closeSheet);
  $overlay.addEventListener('click', e => {
    if (e.target === $overlay) closeSheet();
  });

  // kg / lb toggle
  $overlay.querySelectorAll('[data-unit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const unit = btn.dataset.unit;
      settings.unit = unit;
      saveSettings(settings);

      $overlay.querySelectorAll('[data-unit]').forEach(b => {
        b.classList.toggle('segment-btn--active', b.dataset.unit === unit);
      });

      if (typeof onUpdate === 'function') onUpdate();
    });
  });

  // Export JSON
  $overlay.querySelector('#btn-export').addEventListener('click', () => {
    try {
      const data = exportAllData();
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const today = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trackit-export-${today}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showStatus('Backup file downloaded.');
    } catch (err) {
      showStatus('Export failed: ' + err.message, true);
    }
  });

  // Import JSON trigger
  const $fileInput = $overlay.querySelector('#settings-file-input');
  $overlay.querySelector('#btn-import').addEventListener('click', () => {
    $fileInput.value = '';
    $fileInput.click();
  });

  // File chosen
  $fileInput.addEventListener('change', async () => {
    const file = $fileInput.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const result = importData(data);

      showStatus(`Imported ${result.workoutsCount} workouts and ${result.sessionsCount} sessions.`);
      if (typeof onUpdate === 'function') onUpdate();
      setTimeout(closeSheet, 1200);
    } catch (err) {
      showStatus('Import error: ' + err.message, true);
    }
  });
}

