'use strict';

const cron = require('node-cron');
const config = require('../config');
const db = require('../db/pool');
const logger = require('../logger');
const notify = require('./notify');
const { ROLES } = require('../middleware/auth');

const TIMEZONE = 'Asia/Kolkata';
const jobs = [];

function parseDigestTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return { hour: 9, minute: 30 };
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return { hour: 9, minute: 30 };
  return { hour, minute };
}

async function sendDailyDigest() {
  const users = await db.query(
    `SELECT id, full_name, role FROM users WHERE is_active = 1`
  );

  let recipients = 0;
  for (const user of users) {
    let awaitingCount = 0;
    let label = 'waiting on you';

    if (user.role === ROLES.BACK_OFFICE || user.role === ROLES.SUPER_ADMIN) {
      const row = await db.queryOne(
        `SELECT COUNT(*) AS total FROM v_complaints
          WHERE status = 'AWAITING_MATERIAL'
             OR (status = 'AWAITING_BO_RSH_CONFIRM' AND bo_confirmed_at IS NULL)`
      );
      awaitingCount = Number(row.total);
      label = 'waiting on Back Office';
    } else if (user.role === ROLES.QC) {
      const row = await db.queryOne(
        `SELECT COUNT(*) AS total FROM v_complaints
          WHERE status IN ('AWAITING_OBSERVATIONS','OBSERVATIONS')`
      );
      awaitingCount = Number(row.total);
      label = 'waiting on QC';
    } else if (user.role === ROLES.MANAGEMENT) {
      const row = await db.queryOne(
        `SELECT COUNT(*) AS total FROM v_complaints WHERE status = 'AWAITING_CLOSURE'`
      );
      awaitingCount = Number(row.total);
      label = 'waiting for closure';
    } else if (user.role === ROLES.RSH) {
      const row = await db.queryOne(
        `SELECT COUNT(*) AS total FROM v_complaints
          WHERE status = 'AWAITING_BO_RSH_CONFIRM' AND rsh_confirmed_at IS NULL
            AND (created_by = ? OR created_by IN (
                  SELECT id FROM users WHERE reports_to_user_id = ?
                ))`,
        [user.id, user.id]
      );
      awaitingCount = Number(row.total);
      label = 'waiting for your confirmation';
    }

    if (!awaitingCount) continue;
    try {
      await notify.dailyReminder(user, { awaitingCount, label });
      recipients += 1;
    } catch (error) {
      logger.error('Failed to queue a daily digest', { userId: user.id, error: error.message });
    }
  }

  logger.info('Daily digest queued', { recipients });
  return { recipients };
}

async function cleanUpOldRows() {
  const notifications = await db.execute(
    `DELETE FROM notifications
      WHERE read_at IS NOT NULL
        AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 90 DAY)`
  );
  const outbox = await db.execute(
    `DELETE FROM notification_outbox
      WHERE status IN ('SENT', 'SKIPPED')
        AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)`
  );

  logger.info('Cleaned up old notification rows', {
    notifications: notifications.affectedRows,
    outbox: outbox.affectedRows,
  });
}

function schedule(expression, name, handler) {
  const job = cron.schedule(
    expression,
    async () => {
      const startedAt = Date.now();
      try {
        await handler();
        logger.info(`Scheduled job finished: ${name}`, { durationMs: Date.now() - startedAt });
      } catch (error) {
        logger.error(`Scheduled job failed: ${name}`, { error: error.message });
      }
    },
    { scheduled: true, timezone: TIMEZONE }
  );
  jobs.push(job);
  return job;
}

function start() {
  if (!config.scheduler.enabled) {
    logger.warn('Scheduler is disabled by configuration');
    return;
  }
  if (jobs.length) return;

  const { hour, minute } = parseDigestTime(config.scheduler.dailyDigestTime);
  schedule(`${minute} ${hour} * * *`, 'daily digest', sendDailyDigest);
  schedule('0 3 * * 0', 'clean up old notifications', cleanUpOldRows);

  logger.info('Scheduler started', {
    timezone: TIMEZONE,
    dailyDigestAt: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  });
}

function stop() {
  for (const job of jobs) job.stop();
  jobs.length = 0;
}

module.exports = { start, stop, sendDailyDigest, cleanUpOldRows };
