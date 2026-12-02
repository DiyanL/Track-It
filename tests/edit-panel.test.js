// tests/edit-panel.test.js
// Unit & DOM-shim tests for the Edit Workout panel, persistence, and highlighting

import { strict as assert } from 'assert';
import { highlightWorkoutText, esc } from '../lib/highlight.js';
import { parseWorkout } from '../lib/parser.js';

// ---------------------------------------------------------------------------
// Minimal localStorage + DOM shim (zero external dependencies)
// ---------------------------------------------------------------------------

const store = new Map();
global.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, val) => store.set(key, String(val)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

function makeClassList(initial = '') {
  const set = new Set(initial.split(/\s+/).filter(Boolean));
  return {
    add: (...cls) => cls.forEach(c => set.add(c)),
    remove: (...cls) => cls.forEach(c => set.delete(c)),
    contains: (c) => set.has(c),
  };
}

function makeElement(tag = 'div', id = '') {
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    id,
    className: '',
    classList: makeClassList(),
    style: {},
    value: '',
    textContent: '',
    disabled: false,
    scrollTop: 0,
    scrollLeft: 0,
    focused: false,
    removed: false,
    children,
    _innerHTML: '',
    set innerHTML(val) {
      this._innerHTML = val;
    },
    get innerHTML() {
      return this._innerHTML;
    },
    appendChild(child) {
      children.push(child);
      child.parentNode = this;
      return child;
    },
    remove() {
      this.removed = true;
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
      }
    },
    focus() {
      this.focused = true;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const event = { target: this, ...evt };
      for (const fn of [...(listeners.get(event.type) || [])]) {
        fn(event);
      }
    },
    querySelector(selector) {
      return this._nodes?.[selector] || null;
    },
  };
  return el;
}

const docListeners = new Map();
global.document = {
  createElement(tag) {
    const overlay = makeElement(tag);
    const sheet = makeElement('div');
    const textarea = makeElement('textarea', 'edit-panel-textarea');
    const backdrop = makeElement('div', 'edit-panel-backdrop');
    const error = makeElement('p', 'edit-panel-error');
    const saveBtn = makeElement('button', 'edit-panel-btn-save');
    const closeBtn = makeElement('button', 'edit-panel-btn-close');
    const cancelBtn = makeElement('button', 'edit-panel-btn-cancel');

    overlay._nodes = {
      '.edit-panel-sheet': sheet,
      '#edit-panel-textarea': textarea,
      '#edit-panel-backdrop': backdrop,
      '#edit-panel-error': error,
      '#edit-panel-btn-save': saveBtn,
      '#edit-panel-btn-close': closeBtn,
      '#edit-panel-btn-cancel': cancelBtn,
    };
    return overlay;
  },
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
  removeEventListener(type, fn) {
    const list = docListeners.get(type);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  },
  dispatchEvent(evt) {
    for (const fn of [...(docListeners.get(evt.type) || [])]) {
      fn(evt);
    }
  },
};

global.window = {
  visualViewport: {
    height: 800,
    _listeners: [],
    addEventListener(type, fn) {
      if (type === 'resize') this._listeners.push(fn);
    },
    removeEventListener(type, fn) {
      const idx = this._listeners.indexOf(fn);
      if (idx >= 0) this._listeners.splice(idx, 1);
    },
  },
};

global.requestAnimationFrame = (cb) => cb();

const {
  saveWorkout,
  getWorkouts,
  saveSession,
  getLastExerciseEntry,
} = await import('../lib/storage.js');
const { openEditPanel } = await import('../screens/edit-panel.js');

// ---------------------------------------------------------------------------
// Test Runner
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function test(label, fn) {
  localStorage.clear();
  docListeners.clear();
  global.window.visualViewport._listeners.length = 0;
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

console.log('\nEdit Workout panel tests:');

test('1. Pre-fills textarea and backdrop with existing workout note', () => {
  const body = 'Push Day\nbench press - 2x5 70kg\nincline db press - 2x8 25kg';
  saveWorkout({ id: 'w-1', body, updatedAt: '2026-11-01T10:00:00Z' });

  const $root = makeElement('div', 'app');
  openEditPanel($root, 'w-1');

  assert.equal($root.children.length, 1);
  const $overlay = $root.children[0];
  const $textarea = $overlay.querySelector('#edit-panel-textarea');
  const $backdrop = $overlay.querySelector('#edit-panel-backdrop');

  assert.equal($textarea.value, body);
  assert.ok($backdrop.innerHTML.includes('Push Day'));
  assert.ok($backdrop.innerHTML.includes('<span class="hl-sets-reps">2x5</span>'));
  assert.ok($backdrop.innerHTML.includes('<span class="hl-weight">70kg</span>'));
});

test('2. Ignores unknown workout ID without mounting panel', () => {
  const $root = makeElement('div', 'app');
  openEditPanel($root, 'does-not-exist');
  assert.equal($root.children.length, 0);
});

test('3. Cancel discards edits and keeps stored workout untouched', () => {
  const originalBody = 'Pull Day\npull-ups - 3x10';
  saveWorkout({ id: 'w-2', body: originalBody, updatedAt: '2026-11-01T10:00:00Z' });

  const $root = makeElement('div', 'app');
  let onSavedCalled = false;
  openEditPanel($root, 'w-2', () => { onSavedCalled = true; });

  const $overlay = $root.children[0];
  const $textarea = $overlay.querySelector('#edit-panel-textarea');
  const $cancelBtn = $overlay.querySelector('#edit-panel-btn-cancel');

  $textarea.value = 'Completely different text';
  $textarea.dispatchEvent({ type: 'input' });
  $cancelBtn.dispatchEvent({ type: 'click' });

  assert.equal(onSavedCalled, false);
  assert.equal(getWorkouts()[0].body, originalBody);
});

test('4. Rejects empty/whitespace-only workout note with inline error', () => {
  const originalBody = 'Legs\nsquat - 3x5 100kg';
  saveWorkout({ id: 'w-3', body: originalBody, updatedAt: '2026-11-01T10:00:00Z' });

  const $root = makeElement('div', 'app');
  let onSavedCalled = false;
  openEditPanel($root, 'w-3', () => { onSavedCalled = true; });

  const $overlay = $root.children[0];
  const $textarea = $overlay.querySelector('#edit-panel-textarea');
  const $saveBtn = $overlay.querySelector('#edit-panel-btn-save');
  const $error = $overlay.querySelector('#edit-panel-error');

  $textarea.value = '   \n  ';
  $textarea.dispatchEvent({ type: 'input' });
  assert.equal($saveBtn.disabled, true);

  $saveBtn.dispatchEvent({ type: 'click' });
  assert.equal(onSavedCalled, false);
  assert.equal($error.textContent, 'Workout note cannot be empty.');
  assert.equal($textarea.focused, true);
  assert.equal(getWorkouts()[0].body, originalBody);
});

test('5. Update button persists edited note, updates timestamp, and invokes onSaved', () => {
  const originalBody = 'Push Day\nbench press - 2x5 70kg';
  const updatedBody = 'Push Day v2\nbench press - 3x5 75kg\ncable fly - 2x12 15kg';
  saveWorkout({ id: 'w-4', body: originalBody, updatedAt: '2026-11-01T10:00:00Z' });

  const $root = makeElement('div', 'app');
  let savedResult = null;
  openEditPanel($root, 'w-4', (updated) => { savedResult = updated; });

  const $overlay = $root.children[0];
  const $textarea = $overlay.querySelector('#edit-panel-textarea');
  const $saveBtn = $overlay.querySelector('#edit-panel-btn-save');

  $textarea.value = updatedBody;
  $textarea.dispatchEvent({ type: 'input' });
  assert.equal($saveBtn.disabled, false);

  $saveBtn.dispatchEvent({ type: 'click' });

  const stored = getWorkouts();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].id, 'w-4');
  assert.equal(stored[0].body, updatedBody);
  assert.notEqual(stored[0].updatedAt, '2026-11-01T10:00:00Z');
  assert.equal(savedResult?.body, updatedBody);

  const parsed = parseWorkout(stored[0].body).filter(r => r.parsed);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].sets, 3);
  assert.equal(parsed[1].name, 'cable fly');
});

test('6. Preserves past session history linked by exerciseKey after workout edit', () => {
  saveWorkout({
    id: 'w-5',
    body: 'Push\nbench press - 2x5 70kg',
    updatedAt: '2026-11-01T10:00:00Z',
  });
  saveSession({
    id: 's-5',
    workoutId: 'w-5',
    startedAt: '2026-11-01T10:00:00Z',
    finishedAt: '2026-11-01T10:45:00Z',
    entries: [
      {
        exerciseKey: 'bench press',
        name: 'bench press',
        unit: 'kg',
        sets: [{ weight: 72.5, reps: 5, done: true }],
      },
    ],
  });

  const $root = makeElement('div', 'app');
  openEditPanel($root, 'w-5');
  const $overlay = $root.children[0];
  $overlay.querySelector('#edit-panel-textarea').value = 'Push Renamed\nbench press - 3x5 75kg';
  $overlay.querySelector('#edit-panel-btn-save').dispatchEvent({ type: 'click' });

  const lastBench = getLastExerciseEntry('bench press');
  assert.ok(lastBench);
  assert.equal(lastBench.sets[0].weight, 72.5);
});

test('7. Escape key closes panel and cleans up visualViewport listener', () => {
  saveWorkout({ id: 'w-6', body: 'Upper\nrows - 3x8 60kg', updatedAt: '2026-11-01T10:00:00Z' });
  const $root = makeElement('div', 'app');
  openEditPanel($root, 'w-6');

  assert.equal(global.window.visualViewport._listeners.length, 1);
  global.document.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(global.window.visualViewport._listeners.length, 0);
});

test('8. highlightWorkoutText escapes HTML and preserves trailing newline space', () => {
  const html = highlightWorkoutText('Push <Day>\nbench press - 3x5 75kg\n', { emphasizeFirstLine: false });
  assert.ok(html.includes('&lt;Day&gt;'));
  assert.ok(html.includes('hl-title'));
  assert.ok(html.includes('<span class="hl-sets-reps">3x5</span>'));
  assert.ok(html.includes('<span class="hl-weight">75kg</span>'));
  assert.ok(html.endsWith(' '));
  assert.equal(esc('a & "b"'), 'a &amp; &quot;b&quot;');
});

console.log(`\n${'─'.repeat(40)}`);
console.log(`  ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
