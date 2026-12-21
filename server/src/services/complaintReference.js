'use strict';

/**
 * Complaint reference numbers:
 *   KAR0001-HAR001-K604
 *
 * - KAR + 4-digit global sequence (unique across all complaints)
 * - First 3 letters of the raiser's first name + 3-digit per-raiser sequence
 * - Product code with non-alphanumeric characters removed
 */

function pad(value, width) {
  return String(value).padStart(width, '0');
}

/** First three letters of the first name word, uppercased; pad with X if short. */
function namePrefix(fullName) {
  const first = String(fullName || '')
    .trim()
    .split(/\s+/)[0] || '';
  const letters = first.replace(/[^A-Za-z]/g, '').toUpperCase();
  return (letters + 'XXX').slice(0, 3);
}

/** Product code for the suffix: K-604 → K604 */
function productCodeSuffix(code) {
  const cleaned = String(code || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  return cleaned || 'UNKNOWN';
}

async function nextCounter(tx, counterKey) {
  await tx.execute(
    `INSERT IGNORE INTO complaint_ref_counters (counter_key, value) VALUES (?, 0)`,
    [counterKey]
  );
  await tx.queryOne(
    `SELECT value FROM complaint_ref_counters WHERE counter_key = ? FOR UPDATE`,
    [counterKey]
  );
  await tx.execute(`UPDATE complaint_ref_counters SET value = value + 1 WHERE counter_key = ?`, [
    counterKey,
  ]);
  const row = await tx.queryOne(
    `SELECT value FROM complaint_ref_counters WHERE counter_key = ?`,
    [counterKey]
  );
  return Number(row.value);
}

/**
 * Allocates the next reference inside an open transaction.
 * @param {object} tx
 * @param {{ fullName: string, userId: number }} raiser
 * @param {string} productCode
 */
async function allocateReferenceNumber(tx, raiser, productCode) {
  const globalSeq = await nextCounter(tx, 'global');
  const rshSeq = await nextCounter(tx, `raiser:${raiser.userId}`);
  const prefix = namePrefix(raiser.fullName);
  const product = productCodeSuffix(productCode);
  return `KAR${pad(globalSeq, 4)}-${prefix}${pad(rshSeq, 3)}-${product}`;
}

module.exports = {
  namePrefix,
  productCodeSuffix,
  allocateReferenceNumber,
};
