// src/utils/dates.js

/**
 * Format a calendar date such as '2027-03-12' (or '2027-03-12T…') for display without a timezone
 * shift. `new Date('2027-03-12')` is UTC midnight, which shows as the previous day west of UTC.
 * Returns '' for empty values and the input unchanged if it is not a date.
 */
export function formatDateOnly(value, options) {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return String(value);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString(undefined, options);
}
