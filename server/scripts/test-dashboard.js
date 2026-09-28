'use strict';

/**
 * Runs the same SQL the admin dashboard uses. Helpful when the UI shows a 500.
 *   node scripts/test-dashboard.js
 */

require('../src/config');
const db = require('../src/db/pool');
const dates = require('../src/utils/dates');

async function step(label, fn) {
  try {
    await fn();
    console.log(`OK  ${label}`);
  } catch (error) {
    console.log(`FAIL ${label}`);
    console.log(`    ${error.code || 'ERROR'}: ${error.message}`);
    throw error;
  }
}

(async () => {
  const fromDate = `${dates.todayLocal().slice(0, 8)}01`;
  const toDate = dates.todayLocal();
  const rangeParams = [`${fromDate} 00:00:00`, `${toDate} 23:59:59`];

  await step('v_tasks exists', async () => {
    await db.queryOne('SELECT COUNT(*) AS total FROM v_tasks');
  });

  await step('summary query', async () => {
    await db.queryOne(
      `SELECT COUNT(*) AS total FROM v_tasks t WHERE t.created_at >= ? AND t.created_at <= ?`,
      rangeParams
    );
  });

  await step('my queue query', async () => {
    await db.queryOne(
      `SELECT SUM(t.status = 'SUBMITTED') AS awaiting_my_confirmation FROM v_tasks t`,
      []
    );
  });

  await step('person-wise query', async () => {
    const createdRangeSql = 'c.created_at >= ? AND c.created_at <= ?';
    await db.query(
      `SELECT *
         FROM (
           SELECT
             u.id,
             u.full_name,
             COUNT(t.id) AS assigned_total,
             (SELECT COUNT(*) FROM v_tasks c
               WHERE c.created_by = u.id AND ${createdRangeSql}
             ) AS created_total
           FROM users u
           LEFT JOIN v_tasks t
                  ON t.assigned_to = u.id
                 AND t.created_at >= ? AND t.created_at <= ?
           WHERE u.is_active = 1
           GROUP BY u.id, u.full_name
         ) person_stats
        WHERE person_stats.assigned_total > 0 OR person_stats.created_total > 0`,
      [...rangeParams, ...rangeParams]
    );
  });

  const dayExpr = `CAST(CONVERT_TZ(created_at, '+00:00', '+05:30') AS DATE)`;
  await step('trend (created) query', async () => {
    await db.query(
      `SELECT ${dayExpr} AS day, COUNT(*) AS total
         FROM v_tasks
        WHERE created_at >= ? AND created_at <= ?
        GROUP BY ${dayExpr}`,
      rangeParams
    );
  });

  await step('by-priority query', async () => {
    await db.query(
      `SELECT t.priority, COUNT(*) AS total FROM v_tasks t
        WHERE t.created_at >= ? AND t.created_at <= ?
        GROUP BY t.priority`,
      rangeParams
    );
  });

  console.log('');
  console.log('All dashboard queries succeeded.');
  process.exit(0);
})().catch(() => process.exit(1));
