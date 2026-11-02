// lib/parser.js
// Pure parser for workout text lines. No side effects, no DOM, no storage.

// Regex breakdown:
//
//   ^(.+?)           exercise name — non-greedy; the engine backtracks until
//                    the rest of the pattern matches, so names with hyphens
//                    ("push-ups") are safe as long as their hyphen has no
//                    surrounding spaces.
//
//   \s+[-–]\s+       separator: one or more spaces, a hyphen OR en-dash,
//                    one or more spaces.
//
//   (\d+)            set count (e.g. "3")
//
//   \s*[x×]\s*       "x" or "×" (U+00D7) with optional surrounding spaces
//
//   (\d+)            reps — fixed count or lower bound of range
//
//   (?:-(\d+))?      optional upper bound of rep range (e.g. "-8")
//
//   \s*              optional space before weight
//
//   ([\d.,]+)?       optional weight; allows decimal dot OR comma ("17,5")
//
//   \s*              optional space between weight and unit
//
//   (kg|lb)?         optional unit (case-insensitive); default is "kg"
//
//   \s*$             optional trailing whitespace

const LINE_RE =
  /^(.+?)\s+[-–]\s+(\d+)\s*[x×]\s*(\d+)(?:-(\d+))?\s*([\d.,]+)?\s*(kg|lb)?\s*$/i;

/**
 * Normalize an exercise name into a stable storage key.
 * Rules: lowercase → trim → collapse internal whitespace.
 *
 * @param {string} name
 * @returns {string}
 */
export function toExerciseKey(name) {
  return name.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Parse a single workout line.
 *
 * A line that does not match the format is returned with parsed=false and all
 * fields null. It is never dropped and never throws.
 *
 * @param {string} raw
 * @param {string} [defaultUnit='kg']
 * @returns {{
 *   raw:         string,
 *   parsed:      boolean,
 *   name:        string|null,
 *   exerciseKey: string|null,
 *   sets:        number|null,
 *   repsMin:     number|null,
 *   repsMax:     number|null,
 *   weight:      number|null,
 *   unit:        string|null,
 * }}
 */
export function parseLine(raw, defaultUnit = 'kg') {
  const m = LINE_RE.exec(raw);

  if (!m) {
    return {
      raw, parsed: false,
      name: null, exerciseKey: null,
      sets: null, repsMin: null, repsMax: null,
      weight: null, unit: null,
    };
  }

  const [, rawName, rawSets, rawRepsMin, rawRepsMax, rawWeight, rawUnit] = m;

  const name        = rawName.trim();
  const exerciseKey = toExerciseKey(name);
  const sets        = parseInt(rawSets, 10);
  const repsMin     = parseInt(rawRepsMin, 10);
  // If no upper bound was captured, it equals the lower bound (fixed reps).
  const repsMax     = rawRepsMax !== undefined ? parseInt(rawRepsMax, 10) : repsMin;

  // No weight token → bodyweight exercise (weight: null).
  const weight =
    rawWeight !== undefined && rawWeight !== ''
      ? parseFloat(rawWeight.replace(',', '.'))
      : null;

  // Unit defaults to preferred default unit when omitted.
  const unit = rawUnit ? rawUnit.toLowerCase() : defaultUnit;

  return { raw, parsed: true, name, exerciseKey, sets, repsMin, repsMax, weight, unit };
}

/**
 * Parse all lines of a workout body text.
 * Each line is parsed independently; non-matching lines are plain-text rows.
 *
 * @param {string} body
 * @param {string} [defaultUnit='kg']
 * @returns {Array<ReturnType<parseLine>>}
 */
export function parseWorkout(body, defaultUnit = 'kg') {
  if (!body) return [];
  return body.replace(/\r\n/g, '\n').split('\n').map(line => parseLine(line, defaultUnit));
}

