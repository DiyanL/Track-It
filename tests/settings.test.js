// tests/settings.test.js
// Tests Settings, Export & Import logic

import { strict as assert } from 'assert';

// Polyfill localStorage
const store = new Map();
global.localStorage = {
  getItem: (key) => store.get(key) || null,
  setItem: (key, val) => store.set(key, String(val)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear()
};

const {
  getSettings,
  saveSettings,
  saveWorkout,
  getWorkouts,
  saveSession,
  getSessions,
  exportAllData,
  importData
} = await import('../lib/storage.js');

console.log('\n--- Running Settings, Export & Import Tests ---');

// 1. Settings default unit
assert.equal(getSettings().unit, 'kg');
saveSettings({ unit: 'lb' });
assert.equal(getSettings().unit, 'lb');
console.log('✓ Settings get & save unit works (kg/lb)');

// 2. Export data
saveWorkout({ id: 'w1', body: 'Legs\nsquat - 3x5 100kg', updatedAt: '2026-11-01T10:00:00Z' });
saveSession({
  id: 's1',
  workoutId: 'w1',
  startedAt: '2026-11-01T10:00:00Z',
  finishedAt: '2026-11-01T10:45:00Z',
  entries: []
});

const backup = exportAllData();
assert.equal(backup.version, 1);
assert.equal(backup.settings.unit, 'lb');
assert.equal(backup.workouts.length, 1);
assert.equal(backup.sessions.length, 1);
console.log('✓ Export all data creates valid full bundle');

// 3. Import data into clean database
global.localStorage.clear();
assert.equal(getWorkouts().length, 0);

const incomingBackup = {
  version: 1,
  exportedAt: new Date().toISOString(),
  settings: { unit: 'kg' },
  workouts: [
    { id: 'w10', body: 'Pull\npull-ups - 3x10', updatedAt: '2026-11-02T12:00:00Z' }
  ],
  sessions: [
    { id: 's10', workoutId: 'w10', startedAt: '2026-11-02T12:00:00Z', finishedAt: '2026-11-02T12:30:00Z', entries: [] }
  ]
};

const importResult = importData(incomingBackup);
assert.equal(importResult.workoutsCount, 1);
assert.equal(importResult.sessionsCount, 1);
assert.equal(getWorkouts().length, 1);
assert.equal(getWorkouts()[0].id, 'w10');
assert.equal(getSessions().length, 1);
assert.equal(getSettings().unit, 'kg');
console.log('✓ Import data merges workouts, sessions, and settings cleanly');

// 4. Invalid data rejection
assert.throws(() => {
  importData(null);
}, /Invalid backup file/);

assert.throws(() => {
  importData({ workouts: [], sessions: [] });
}, /Backup file contains no workouts or sessions/);

console.log('✓ Corrupt/empty backups safely rejected');

console.log('\n========================================');
console.log('  ALL SETTINGS TESTS PASSED 100%');
console.log('========================================\n');

