// tests/integration.test.js
// Tests the full flow: creation -> parse -> session start -> set log -> finish -> next session prefill

import { strict as assert } from 'assert';
import { parseWorkout }      from '../lib/parser.js';

// Polyfill localStorage for Node.js test environment
const store = new Map();
global.localStorage = {
  getItem: (key) => store.get(key) || null,
  setItem: (key, val) => store.set(key, String(val)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear()
};

const {
  saveWorkout,
  getWorkouts,
  saveSession,
  getSessions,
  saveActiveSession,
  getActiveSession,
  clearActiveSession,
  getLastExerciseEntry
} = await import('../lib/storage.js');

console.log('\n--- Running Integration Test: Definition of Done Flow ---');

// 1. Create the example workout from the spec
const exampleBody = `Chest, triceps, shoulders
bench press - 2x5 70kg
incline dumbbell bench press - 2x6-8 25kg
cable lateral raises - 2x8-10 5kg
tricep push downs with a straight bar - 2x6-8 28kg
tricep overhead extensions on a cable v bar - 1x8-10 17.5 kg`;

const workout = {
  id: 'workout-1',
  body: exampleBody,
  updatedAt: new Date().toISOString()
};

saveWorkout(workout);
const workouts = getWorkouts();
assert.equal(workouts.length, 1);
assert.equal(workouts[0].id, 'workout-1');
console.log('✓ Workout saved to storage');

// 2. Parse exercises
const parsedRows = parseWorkout(workout.body).filter(r => r.parsed);
assert.equal(parsedRows.length, 5);
assert.equal(parsedRows[0].name, 'bench press');
assert.equal(parsedRows[0].sets, 2);
assert.equal(parsedRows[0].repsMin, 5);
assert.equal(parsedRows[0].weight, 70);
console.log('✓ All 5 exercises parsed correctly from body');

// 3. Start Session 1 (no previous history, should prefill from plan)
const session1 = {
  id: 'session-1',
  workoutId: workout.id,
  startedAt: new Date(Date.now() - 3600000).toISOString(),
  finishedAt: null,
  entries: parsedRows.map(row => {
    const lastEntry = getLastExerciseEntry(row.exerciseKey);
    const plannedSets = row.sets || 1;
    const sets = [];
    for (let i = 0; i < plannedSets; i++) {
      const prevSet = lastEntry?.sets?.[i];
      const weight = prevSet?.weight !== undefined ? prevSet.weight : row.weight;
      const reps = prevSet?.reps !== undefined ? prevSet.reps : row.repsMin;
      sets.push({ weight, reps, done: false });
    }
    return {
      exerciseKey: row.exerciseKey,
      name: row.name,
      unit: row.unit || 'kg',
      sets
    };
  })
};

// Verify initial prefill is from plan
assert.equal(session1.entries[0].sets[0].weight, 70);
assert.equal(session1.entries[0].sets[0].reps, 5);
assert.equal(session1.entries[4].sets[0].weight, 17.5);
console.log('✓ Session 1 initialized with plan values');

// 4. Test active session persistence
saveActiveSession(session1);
const restoredActive = getActiveSession();
assert.equal(restoredActive.id, 'session-1');
assert.equal(restoredActive.entries.length, 5);
console.log('✓ Active session persistence & restoration verified');

// 5. Log all sets in Session 1 with progressed numbers (e.g. 72.5kg on bench)
session1.entries[0].sets[0].weight = 72.5;
session1.entries[0].sets[0].reps = 5;
session1.entries[0].sets[0].done = true;

session1.entries[0].sets[1].weight = 72.5;
session1.entries[0].sets[1].reps = 4;
session1.entries[0].sets[1].done = true;

// Mark remaining entries as done
for (let i = 1; i < session1.entries.length; i++) {
  session1.entries[i].sets.forEach(s => s.done = true);
}

// 6. Finish Session 1
session1.finishedAt = new Date().toISOString();
saveSession(session1);
clearActiveSession();

assert.equal(getActiveSession(), null);
assert.equal(getSessions().length, 1);
console.log('✓ Session 1 finished and logged to history');

// 7. Start Session 2 (Next time) — must prefill last session's logged values!
const session2 = {
  id: 'session-2',
  workoutId: workout.id,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  entries: parsedRows.map(row => {
    const lastEntry = getLastExerciseEntry(row.exerciseKey);
    const plannedSets = row.sets || 1;
    const sets = [];
    for (let i = 0; i < plannedSets; i++) {
      const prevSet = lastEntry?.sets?.[i];
      const weight = prevSet?.weight !== undefined ? prevSet.weight : row.weight;
      const reps = prevSet?.reps !== undefined ? prevSet.reps : row.repsMin;
      const lastDisplay = prevSet
        ? `Last: ${prevSet.weight != null ? prevSet.weight + ' ' + (row.unit || 'kg') : 'BW'} × ${prevSet.reps}`
        : null;
      sets.push({ weight, reps, done: false, lastDisplay });
    }
    return {
      exerciseKey: row.exerciseKey,
      name: row.name,
      unit: row.unit || 'kg',
      sets
    };
  })
};

// VERIFY Session 2 Prefill:
// Set 1 should be 72.5kg x 5 reps (from session 1)
assert.equal(session2.entries[0].sets[0].weight, 72.5, 'Bench press set 1 weight should prefill 72.5');
assert.equal(session2.entries[0].sets[0].reps, 5, 'Bench press set 1 reps should prefill 5');
assert.equal(session2.entries[0].sets[0].lastDisplay, 'Last: 72.5 kg × 5');

// Set 2 should be 72.5kg x 4 reps (from session 1)
assert.equal(session2.entries[0].sets[1].weight, 72.5, 'Bench press set 2 weight should prefill 72.5');
assert.equal(session2.entries[0].sets[1].reps, 4, 'Bench press set 2 reps should prefill 4');
assert.equal(session2.entries[0].sets[1].lastDisplay, 'Last: 72.5 kg × 4');

console.log('✓ Session 2 prefilled last session\'s numbers successfully (72.5kg × 5, 72.5kg × 4)!');

console.log('\n========================================');
console.log('  ALL INTEGRATION TESTS PASSED 100%');
console.log('========================================\n');

