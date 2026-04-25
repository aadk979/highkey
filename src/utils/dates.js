/**
 * Date utility helpers.
 */

function isDateInRange(date, start, end) {
  const d = new Date(date);
  return d >= new Date(start) && d <= new Date(end);
}

function parseRefreshTtlToMs(ttl) {
  const match = ttl.match(/^(\d+)(d|h|m|s)$/);
  if (!match) return 30 * 24 * 60 * 60 * 1000; // default 30d
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return value * multipliers[unit];
}

module.exports = { isDateInRange, parseRefreshTtlToMs };
