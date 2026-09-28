'use strict';

/**
 * Date helpers for a business that works in one timezone.
 *
 * Timestamps are UTC everywhere. Calendar dates (due_date, estimated_date) are
 * IST calendar dates, because "finish it by the 12th" means the 12th in the
 * factory, not an instant in time. These helpers convert between the two
 * without pulling in a date library.
 */

const IST_OFFSET_MINUTES = 330; // +05:30, and India has no daylight saving.

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Today's date in IST, as YYYY-MM-DD. */
function todayLocal() {
  const shifted = new Date(Date.now() + IST_OFFSET_MINUTES * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** The current wall-clock time in IST, as { hour, minute, weekday, dayOfMonth }. */
function nowLocalParts() {
  const shifted = new Date(Date.now() + IST_OFFSET_MINUTES * 60_000);
  return {
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
    dayOfMonth: shifted.getUTCDate(),
    date: shifted.toISOString().slice(0, 10),
  };
}

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`. Negative when `to` is in the past. */
function daysBetween(from, to) {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** 2026-03-15 -> "15 Mar 2026". Used in notification copy. */
function formatDate(isoDate) {
  if (!isoDate) return 'no date set';
  const date = new Date(`${String(isoDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function weekdayName(index) {
  return WEEKDAYS[index] || '';
}

/** "today", "tomorrow", "in 3 days", "2 days late" - for short mobile copy. */
function describeDueDate(isoDate, referenceDate = todayLocal()) {
  if (!isoDate) return 'No date set';
  const diff = daysBetween(referenceDate, isoDate);
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  if (diff === -1) return '1 day late';
  if (diff < 0) return `${Math.abs(diff)} days late`;
  if (diff <= 7) return `Due in ${diff} days`;
  return `Due ${formatDate(isoDate)}`;
}

/** Clamps a day-of-month to a month that does not have it (31st of April). */
function clampDayOfMonth(year, monthIndex, day) {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Math.min(day, lastDay);
}

module.exports = {
  IST_OFFSET_MINUTES,
  todayLocal,
  nowLocalParts,
  addDays,
  daysBetween,
  isValidDate,
  formatDate,
  weekdayName,
  describeDueDate,
  clampDayOfMonth,
};
