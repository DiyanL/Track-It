// lib/utils.js — shared, side-effect-free helpers

/**
 * Generate a short, collision-resistant ID.
 * Format: timestamp (base-36) + 4 random base-36 chars.
 * @returns {string}
 */
export function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/**
 * Format a Date for the app header: "Monday, November 2"
 * @param {Date} d
 * @returns {string}
 */
export function formatHeaderDate(d) {
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month:   'long',
    day:     'numeric',
  });
}

/**
 * Return a human-readable relative date string.
 * @param {string} isoString
 * @returns {string}
 */
export function timeAgo(isoString) {
  if (!isoString) return 'today';
  const time = new Date(isoString).getTime();
  if (isNaN(time)) return 'today';
  const diffMs   = Date.now() - time;
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 30)  return `${diffDays} days ago`;

  return new Date(isoString).toLocaleDateString('en-US', {
    month: 'short',
    day:   'numeric',
  });
}

