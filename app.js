// app.js — App root, service worker registration, client-side routing

import { renderHome }    from './screens/home.js';
import { renderEditor }  from './screens/editor.js';
import { renderWorkout } from './screens/workout.js';

// --- Service worker registration ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('[SW] registered, scope:', reg.scope))
      .catch(err => console.error('[SW] registration failed:', err));
  });
}

const $app = document.getElementById('app');

/**
 * Navigate to a given route path (e.g. '/' or '/edit/123').
 * Uses hash for robust history and back-button support on mobile Safari.
 * @param {string} path
 */
export function navigate(path) {
  const targetHash = '#' + (path.startsWith('/') ? path : '/' + path);
  if (window.location.hash === targetHash) {
    handleRoute();
  } else {
    window.location.hash = targetHash;
  }
}

function handleRoute() {
  const hash = window.location.hash.slice(1) || '/';
  const cleanPath = hash.startsWith('/') ? hash : '/' + hash;

  if (cleanPath === '/' || cleanPath === '') {
    renderHome($app, navigate);
    return;
  }

  if (cleanPath.startsWith('/edit/')) {
    const id = cleanPath.slice('/edit/'.length);
    renderEditor($app, id, navigate);
    return;
  }

  if (cleanPath.startsWith('/workout/')) {
    const id = cleanPath.slice('/workout/'.length);
    renderWorkout($app, id, navigate);
    return;
  }

  // Fallback to home
  renderHome($app, navigate);
}

window.addEventListener('hashchange', handleRoute);
window.addEventListener('DOMContentLoaded', handleRoute);

// Handle initial call if DOM already loaded
if (document.readyState !== 'loading') {
  handleRoute();
}
