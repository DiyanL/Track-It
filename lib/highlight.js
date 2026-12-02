// lib/highlight.js — Shared HTML escaping and syntax highlighting for workout notes

/**
 * Escape HTML special characters for safe innerHTML rendering.
 * @param {string} s
 * @returns {string}
 */
export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Highlight a single workout note line without altering character positions.
 * @param {string} line
 * @param {number} index
 * @param {{ emphasizeFirstLine?: boolean }} [options]
 * @returns {string}
 */
function highlightLine(line, index, options = {}) {
  if (index === 0) {
    const cls = options.emphasizeFirstLine ? 'editor-line--first' : 'hl-title';
    return `<span class="${cls}">${esc(line)}</span>`;
  }

  const lineMatch = line.match(/^(.+?\s+[-–]\s+)(\d+\s*[x×]\s*\d+(?:-\d+)?)(.*)$/i);
  if (!lineMatch) {
    return `<span class="hl-dim">${esc(line)}</span>`;
  }

  const [, prefix, setsReps, rest] = lineMatch;
  let html = `<span class="hl-dim">${esc(prefix)}</span><span class="hl-sets-reps">${esc(setsReps)}</span>`;

  if (rest) {
    const weightMatch = rest.match(/^(\s*)([\d.,]+(?:\s*(?:kg|lb))?)(.*)$/i);
    if (weightMatch) {
      const [, spaceBefore, weightToken, trailing] = weightMatch;
      if (spaceBefore) html += `<span class="hl-dim">${esc(spaceBefore)}</span>`;
      html += `<span class="hl-weight">${esc(weightToken)}</span>`;
      if (trailing) html += `<span class="hl-dim">${esc(trailing)}</span>`;
    } else {
      html += `<span class="hl-dim">${esc(rest)}</span>`;
    }
  }

  return html;
}

/**
 * Build mirrored highlight HTML for a workout note text.
 * @param {string} text
 * @param {{ emphasizeFirstLine?: boolean }} [options]
 * @returns {string}
 */
export function highlightWorkoutText(text, options = {}) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const highlighted = lines.map((line, idx) => highlightLine(line, idx, options)).join('\n');
  return normalized.endsWith('\n') ? highlighted + ' ' : highlighted;
}

