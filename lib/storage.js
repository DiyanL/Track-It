// lib/storage.js — all persistence goes through these pure CRUD functions.
// Raw text is always the source of truth; parsing happens on read, never on write.

const WORKOUTS_KEY = 'trackit:workouts';
const SESSIONS_KEY = 'trackit:sessions';
const ACTIVE_SESSION_KEY = 'trackit:active_session';
const SETTINGS_KEY = 'trackit:settings';

// ─── Settings ────────────────────────────────────────────────────────────────

/**
 * Return user settings (default unit: kg).
 * @returns {{ unit: 'kg'|'lb' }}
 */
export function getSettings() {
  try {
    return Object.assign({ unit: 'kg' }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
  } catch {
    return { unit: 'kg' };
  }
}

/**
 * Save user settings.
 * @param {{ unit: 'kg'|'lb' }} settings
 */
export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('Failed to save settings', err);
  }
}

// ─── Backup & Restore (JSON Export / Import) ─────────────────────────────────

/**
 * Bundle all local data into a serializable object.
 */
export function exportAllData() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    workouts: getWorkouts(),
    sessions: getSessions(),
    settings: getSettings()
  };
}

/**
 * Import backup data. Validates format and merges with local data.
 * @param {object} data
 * @returns {{ workoutsCount: number, sessionsCount: number }}
 */
export function importData(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid backup file: not a JSON object.');
  }

  const incomingWorkouts = Array.isArray(data.workouts) ? data.workouts : [];
  const incomingSessions = Array.isArray(data.sessions) ? data.sessions : [];

  if (incomingWorkouts.length === 0 && incomingSessions.length === 0) {
    throw new Error('Backup file contains no workouts or sessions.');
  }

  // Merge workouts by id (prefer newer updatedAt)
  const currentWorkouts = getWorkouts();
  const workoutMap = new Map(currentWorkouts.map(w => [w.id, w]));
  for (const w of incomingWorkouts) {
    if (w && w.id && typeof w.body === 'string') {
      const existing = workoutMap.get(w.id);
      if (!existing || new Date(w.updatedAt || 0) >= new Date(existing.updatedAt || 0)) {
        workoutMap.set(w.id, w);
      }
    }
  }
  const mergedWorkouts = Array.from(workoutMap.values());
  localStorage.setItem(WORKOUTS_KEY, JSON.stringify(mergedWorkouts));

  // Merge sessions by id
  const currentSessions = getSessions();
  const sessionMap = new Map(currentSessions.map(s => [s.id, s]));
  for (const s of incomingSessions) {
    if (s && s.id) {
      sessionMap.set(s.id, s);
    }
  }
  const mergedSessions = Array.from(sessionMap.values());
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(mergedSessions));

  // Settings
  if (data.settings && (data.settings.unit === 'kg' || data.settings.unit === 'lb')) {
    saveSettings({ unit: data.settings.unit });
  }

  return {
    workoutsCount: incomingWorkouts.length,
    sessionsCount: incomingSessions.length
  };
}

// ─── Workouts ────────────────────────────────────────────────────────────────

/**
 * Return all workouts, most-recently-updated first.
 * @returns {{ id: string, body: string, updatedAt: string }[]}
 */
export function getWorkouts() {
  try {
    return JSON.parse(localStorage.getItem(WORKOUTS_KEY) || '[]');
  } catch {
    return [];
  }
}

/**
 * Upsert a workout. The saved workout always moves to the front of the list
 * so the home screen stays sorted by recency without an explicit sort pass.
 * @param {{ id: string, body: string, updatedAt: string }} workout
 */
export function saveWorkout(workout) {
  const list = getWorkouts().filter(w => w.id !== workout.id);
  list.unshift(workout);
  localStorage.setItem(WORKOUTS_KEY, JSON.stringify(list));
}

/**
 * Delete a workout by ID.
 * Sessions that reference it are intentionally kept so past history survives.
 * @param {string} id
 */
export function deleteWorkout(id) {
  const list = getWorkouts().filter(w => w.id !== id);
  localStorage.setItem(WORKOUTS_KEY, JSON.stringify(list));
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

/**
 * @returns {{
 *   id: string,
 *   workoutId: string,
 *   startedAt: string,
 *   finishedAt: string|null,
 *   entries: Array<{
 *     exerciseKey: string,
 *     name: string,
 *     sets: Array<{ weight: number|null, reps: number, done: boolean }>
 *   }>
 * }[]}
 */
export function getSessions() {
  try {
    return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '[]');
  } catch {
    return [];
  }
}

/**
 * Upsert a completed or logged session.
 * @param {object} session
 */
export function saveSession(session) {
  const list = getSessions().filter(s => s.id !== session.id);
  list.unshift(session);
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(list));
}

/**
 * Return the most recently finished session for a given workout, or null.
 * @param {string} workoutId
 * @returns {object|null}
 */
export function getLastSession(workoutId) {
  const matches = getSessions().filter(s => s.workoutId === workoutId && s.finishedAt);
  if (matches.length === 0) return null;
  return matches.reduce((best, s) =>
    new Date(s.finishedAt || s.startedAt) > new Date(best.finishedAt || best.startedAt) ? s : best
  );
}

/**
 * Return the most recent logged exercise entry across all finished sessions.
 * Editing a workout text never breaks history because history is linked by exerciseKey.
 * @param {string} exerciseKey
 * @returns {{ exerciseKey: string, name: string, sets: Array<{ weight: number|null, reps: number, done: boolean }> }|null}
 */
export function getLastExerciseEntry(exerciseKey) {
  const finished = getSessions().filter(s => s.finishedAt && Array.isArray(s.entries));
  // Sort descending by finishedAt
  finished.sort((a, b) => new Date(b.finishedAt) - new Date(a.finishedAt));

  for (const session of finished) {
    const entry = session.entries.find(e => e.exerciseKey === exerciseKey);
    if (entry && Array.isArray(entry.sets) && entry.sets.length > 0) {
      return entry;
    }
  }
  return null;
}

// ─── Active Session (survives iOS background kills) ──────────────────────────

/**
 * Return the currently in-progress session, if any.
 * @returns {object|null}
 */
export function getActiveSession() {
  try {
    return JSON.parse(localStorage.getItem(ACTIVE_SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

/**
 * Persist the in-progress session on EVERY change.
 * @param {object} session
 */
export function saveActiveSession(session) {
  try {
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  } catch (err) {
    console.error('Failed to save active session', err);
  }
}

/**
 * Clear the in-progress session (on finish or discard).
 */
export function clearActiveSession() {
  localStorage.removeItem(ACTIVE_SESSION_KEY);
}

