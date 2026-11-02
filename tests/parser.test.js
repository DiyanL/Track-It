// tests/parser.test.js
// Run with: node tests/parser.test.js
// Uses only Node built-ins — no test framework, no npm deps.

import { strict as assert } from 'assert';
import { parseLine, parseWorkout, toExerciseKey } from '../lib/parser.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function test(label, fn) {
  try {
    fn();
    console.log(`  ✓  ${label}`);
    passed++;
  } catch (err) {
    console.error(`  ✗  ${label}`);
    console.error(`       ${err.message}`);
    failed++;
  }
}

// Assert a subset of fields on the result — keeps test cases concise.
function assertFields(result, expected) {
  for (const [key, val] of Object.entries(expected)) {
    assert.deepEqual(
      result[key], val,
      `field "${key}": expected ${JSON.stringify(val)}, got ${JSON.stringify(result[key])}`
    );
  }
}

// ---------------------------------------------------------------------------
// Spec cases (exactly as listed in the spec)
// ---------------------------------------------------------------------------

console.log('\nSpec cases:');

test('bench press - 2x5 70kg', () => {
  const r = parseLine('bench press - 2x5 70kg');
  assert.equal(r.raw,         'bench press - 2x5 70kg');
  assert.equal(r.parsed,      true);
  assert.equal(r.name,        'bench press');
  assert.equal(r.exerciseKey, 'bench press');
  assert.equal(r.sets,        2);
  assert.equal(r.repsMin,     5);
  assert.equal(r.repsMax,     5);
  assert.equal(r.weight,      70);
  assert.equal(r.unit,        'kg');
});

test('incline db press - 2x6-8 25kg', () => {
  const r = parseLine('incline db press - 2x6-8 25kg');
  assertFields(r, {
    parsed: true, name: 'incline db press', exerciseKey: 'incline db press',
    sets: 2, repsMin: 6, repsMax: 8, weight: 25, unit: 'kg',
  });
});

test('cable v bar - 1x8-10 17.5 kg  (decimal dot, space before unit)', () => {
  const r = parseLine('cable v bar - 1x8-10 17.5 kg');
  assertFields(r, {
    parsed: true, name: 'cable v bar', exerciseKey: 'cable v bar',
    sets: 1, repsMin: 8, repsMax: 10, weight: 17.5, unit: 'kg',
  });
});

test('push-ups - 3x10  (bodyweight, name with hyphen)', () => {
  const r = parseLine('push-ups - 3x10');
  assertFields(r, {
    parsed: true, name: 'push-ups', exerciseKey: 'push-ups',
    sets: 3, repsMin: 10, repsMax: 10,
    weight: null,   // bodyweight
    unit: 'kg',     // default unit
  });
});

test('squat - 3x5 100,5kg  (decimal comma)', () => {
  const r = parseLine('squat - 3x5 100,5kg');
  assertFields(r, {
    parsed: true, name: 'squat', exerciseKey: 'squat',
    sets: 3, repsMin: 5, repsMax: 5, weight: 100.5, unit: 'kg',
  });
});

test('garbage line — kept as plain-text row, never an error', () => {
  const r = parseLine('This is just a note, not an exercise!');
  assertFields(r, {
    parsed: false,
    name: null, exerciseKey: null,
    sets: null, repsMin: null, repsMax: null,
    weight: null, unit: null,
  });
  // raw is always preserved exactly
  assert.equal(r.raw, 'This is just a note, not an exercise!');
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

console.log('\nEdge cases:');

test('× (U+00D7 multiplication sign) instead of x', () => {
  const r = parseLine('bench press - 3×8 60kg');
  assertFields(r, { parsed: true, sets: 3, repsMin: 8, repsMax: 8, weight: 60 });
});

test('– (en-dash) as separator', () => {
  const r = parseLine('deadlift – 1x5 140kg');
  assertFields(r, { parsed: true, name: 'deadlift', sets: 1, repsMin: 5, weight: 140 });
});

test('lb unit', () => {
  const r = parseLine('bench press - 3x5 155lb');
  assertFields(r, { parsed: true, weight: 155, unit: 'lb' });
});

test('LB unit is lowercased', () => {
  const r = parseLine('bench press - 3x5 155LB');
  assertFields(r, { parsed: true, unit: 'lb' });
});

test('long name with hyphens — full example workout line', () => {
  const r = parseLine('tricep overhead extensions on a cable v bar - 1x8-10 17.5 kg');
  assertFields(r, {
    parsed: true,
    name: 'tricep overhead extensions on a cable v bar',
    exerciseKey: 'tricep overhead extensions on a cable v bar',
    sets: 1, repsMin: 8, repsMax: 10, weight: 17.5, unit: 'kg',
  });
});

test('weight without unit defaults to kg', () => {
  const r = parseLine('bench press - 2x5 70');
  assertFields(r, { parsed: true, weight: 70, unit: 'kg' });
});

test('decimal weight without space before unit', () => {
  const r = parseLine('squat - 3x5 102.5kg');
  assertFields(r, { parsed: true, weight: 102.5, unit: 'kg' });
});

test('leading/trailing whitespace in raw is preserved; name is trimmed', () => {
  const raw = '  bench press - 2x5 70kg  ';
  const r = parseLine(raw);
  assert.equal(r.raw, raw);
  assertFields(r, { parsed: true, name: 'bench press', weight: 70 });
});

test('empty line → plain-text row, no error', () => {
  const r = parseLine('');
  assert.equal(r.parsed, false);
  assert.equal(r.raw, '');
});

test('toExerciseKey normalises case, trims, collapses spaces', () => {
  assert.equal(toExerciseKey('  Bench  Press  '), 'bench press');
  assert.equal(toExerciseKey('PUSH-UPS'),         'push-ups');
});

// ---------------------------------------------------------------------------
// parseWorkout integration
// ---------------------------------------------------------------------------

console.log('\nparseWorkout integration:');

test('parses each line independently; non-matching lines become plain-text rows', () => {
  const body = [
    'Chest, triceps, shoulders',          // plain text (title)
    'bench press - 2x5 70kg',             // exercise
    'push-ups - 3x10',                    // bodyweight exercise
    '',                                   // empty line
  ].join('\n');

  const rows = parseWorkout(body);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].parsed, false);   // title line
  assert.equal(rows[0].raw, 'Chest, triceps, shoulders');
  assert.equal(rows[1].parsed, true);
  assert.equal(rows[1].name, 'bench press');
  assert.equal(rows[2].parsed, true);
  assert.equal(rows[2].weight, null);
  assert.equal(rows[3].parsed, false);   // empty line
});

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

console.log(`\n${'─'.repeat(40)}`);
console.log(`  ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

