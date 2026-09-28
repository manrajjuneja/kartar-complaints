'use strict';

const config = require('../config');
const db = require('../db/pool');
const logger = require('../logger');
const push = require('./push');
const whatsapp = require('./whatsapp');

/**
 * Drains notification_outbox.
 *
 * Task actions never send anything themselves; they write a row here and
 * return. This loop picks the rows up a few seconds later. That separation is
 * what makes "WhatsApp was down" a delayed message instead of a failed task,
 * and it means a restart mid-send loses nothing.
 *
 * Failures back off: 1 minute, then 5, 15, 60, 240. After DISPATCHER_MAX_ATTEMPTS
 * the row is marked FAILED and left in the table for inspection.
 */

const BACKOFF_MINUTES = [1, 5, 15, 60, 240];
const BATCH_SIZE = 50;

let timer = null;
let running = false;

function parsePayload(row) {
  if (typeof row.payload === 'string') {
    try {
      return JSON.parse(row.payload);
    } catch {
      return null;
    }
  }
  return row.payload || null;
}

async function markSent(row, { messageId = null } = {}) {
  await db.execute(
    `UPDATE notification_outbox
        SET status = 'SENT', sent_at = UTC_TIMESTAMP(), attempts = attempts + 1,
            provider_message_id = ?, last_error = NULL
      WHERE id = ?`,
    [messageId, row.id]
  );
}

async function markSkipped(row, reason) {
  await db.execute(
    `UPDATE notification_outbox
        SET status = 'SKIPPED', attempts = attempts + 1, last_error = ?
      WHERE id = ?`,
    [String(reason).slice(0, 500), row.id]
  );
}

async function markFailure(row, error, { retryable = true } = {}) {
  const attempts = Number(row.attempts) + 1;
  const message = String(error && error.message ? error.message : error).slice(0, 500);
  const giveUp = !retryable || attempts >= config.dispatcher.maxAttempts;

  if (giveUp) {
    await db.execute(
      `UPDATE notification_outbox
          SET status = 'FAILED', attempts = ?, last_error = ?
        WHERE id = ?`,
      [attempts, message, row.id]
    );
    logger.error('Giving up on a notification', {
      outboxId: Number(row.id),
      channel: row.channel,
      userId: row.user_id,
      attempts,
      error: message,
    });
    return;
  }

  const delayMinutes = BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)];
  await db.execute(
    `UPDATE notification_outbox
        SET attempts = ?, last_error = ?,
            next_attempt_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
      WHERE id = ?`,
    [attempts, message, delayMinutes, row.id]
  );
}

async function deliverPush(row, payload) {
  const result = await push.sendToUser(row.user_id, payload);

  if (result.skipped) {
    // Not an error: this person simply has not installed the app or has not
    // allowed notifications. WhatsApp is their channel.
    await markSkipped(row, result.reason);
    return;
  }
  if (result.sent > 0) {
    await markSent(row);
    return;
  }
  if (result.removed > 0 && result.failed === 0) {
    await markSkipped(row, 'every device had unsubscribed');
    return;
  }
  await markFailure(row, result.error || new Error('Push delivery failed on all devices'));
}

async function deliverWhatsApp(row, payload) {
  try {
    const result = await whatsapp.send(payload);
    if (result.skipped) {
      await markSkipped(row, result.reason || 'provider is not sending');
      return;
    }
    await markSent(row, { messageId: result.messageId });
  } catch (error) {
    await markFailure(row, error, { retryable: error.retryable !== false });
  }
}

async function processRow(row) {
  const payload = parsePayload(row);
  if (!payload) {
    await markFailure(row, new Error('Payload could not be read'), { retryable: false });
    return;
  }

  if (row.channel === 'PUSH') {
    await deliverPush(row, payload);
  } else if (row.channel === 'WHATSAPP') {
    await deliverWhatsApp(row, payload);
  } else {
    await markFailure(row, new Error(`Unknown channel ${row.channel}`), { retryable: false });
  }
}

/** Processes one batch. Exposed so it can be triggered manually or in tests. */
async function drainOnce() {
  const rows = await db.query(
    `SELECT id, user_id, complaint_id, channel, template, payload, attempts
       FROM notification_outbox
      WHERE status = 'QUEUED'
        AND next_attempt_at <= UTC_TIMESTAMP()
      ORDER BY id ASC
      LIMIT ${BATCH_SIZE}`
  );

  for (const row of rows) {
    try {
      await processRow(row);
    } catch (error) {
      logger.error('Dispatcher failed on a row', { outboxId: Number(row.id), error: error.message });
      await markFailure(row, error).catch(() => {});
    }
  }

  return rows.length;
}

async function tick() {
  // A slow batch must not overlap with the next tick, or a message could be
  // sent twice.
  if (running) return;
  running = true;
  try {
    const processed = await drainOnce();
    if (processed > 0) logger.debug('Dispatcher processed a batch', { processed });
  } catch (error) {
    logger.error('Dispatcher tick failed', { error: error.message });
  } finally {
    running = false;
  }
}

function start() {
  if (!config.dispatcher.enabled) {
    logger.warn('Notification dispatcher is disabled by configuration');
    return;
  }
  if (timer) return;

  timer = setInterval(tick, config.dispatcher.intervalMs);
  if (timer.unref) timer.unref();

  logger.info('Notification dispatcher started', {
    intervalMs: config.dispatcher.intervalMs,
    whatsappProvider: whatsapp.providerName(),
    pushConfigured: push.isConfigured(),
  });

  // Send anything that was queued while the process was down.
  setTimeout(tick, 2000).unref();
}

function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { start, stop, tick, drainOnce };
