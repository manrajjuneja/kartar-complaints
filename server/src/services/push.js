'use strict';

const crypto = require('crypto');
const webpush = require('web-push');
const config = require('../config');
const db = require('../db/pool');
const logger = require('../logger');

/**
 * Web push delivery.
 *
 * One row per device in push_subscriptions, so somebody with a phone and a
 * desktop gets both. Endpoints that the browser vendor tells us are dead are
 * deleted immediately, otherwise the outbox would retry them forever.
 */

let configured = false;

function init() {
  if (!config.push.enabled) {
    configured = false;
    return false;
  }
  webpush.setVapidDetails(config.push.subject, config.push.publicKey, config.push.privateKey);
  configured = true;
  return true;
}

function isConfigured() {
  return configured;
}

function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

async function saveSubscription(userId, subscription, { userAgent, platform } = {}) {
  const endpointHash = hashEndpoint(subscription.endpoint);

  // The same endpoint can move between accounts on a shared phone, so the
  // user_id is updated rather than the insert being ignored.
  await db.execute(
    `INSERT INTO push_subscriptions
       (user_id, endpoint, endpoint_hash, p256dh, auth, user_agent, platform)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       p256dh = VALUES(p256dh),
       auth = VALUES(auth),
       user_agent = VALUES(user_agent),
       platform = VALUES(platform),
       failure_count = 0,
       last_seen_at = UTC_TIMESTAMP()`,
    [
      userId,
      subscription.endpoint,
      endpointHash,
      subscription.keys.p256dh,
      subscription.keys.auth,
      (userAgent || '').slice(0, 255) || null,
      (platform || '').slice(0, 40) || null,
    ]
  );

  return endpointHash;
}

async function removeSubscription(endpoint) {
  await db.execute('DELETE FROM push_subscriptions WHERE endpoint_hash = ?', [
    hashEndpoint(endpoint),
  ]);
}

async function listSubscriptions(userId) {
  return db.query(
    'SELECT id, endpoint, endpoint_hash, p256dh, auth, user_agent, platform, created_at FROM push_subscriptions WHERE user_id = ?',
    [userId]
  );
}

/**
 * Sends one notification to every device a person has registered.
 *
 * Resolves with a summary rather than throwing when some devices fail: a dead
 * laptop subscription should not stop the phone from being notified, and the
 * dispatcher should only retry when nothing at all got through.
 */
async function sendToUser(userId, payload) {
  if (!configured) {
    return { sent: 0, failed: 0, removed: 0, skipped: true, reason: 'VAPID keys are not configured' };
  }

  const subscriptions = await listSubscriptions(userId);
  if (subscriptions.length === 0) {
    return { sent: 0, failed: 0, removed: 0, skipped: true, reason: 'no registered devices' };
  }

  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  let removed = 0;
  let lastError = null;

  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        body,
        { TTL: 24 * 60 * 60, urgency: 'high' }
      );
      sent += 1;
    } catch (error) {
      const status = error.statusCode;

      // 404 and 410 mean the browser has thrown the subscription away: the app
      // was uninstalled, or notifications were switched off.
      if (status === 404 || status === 410) {
        await db.execute('DELETE FROM push_subscriptions WHERE id = ?', [subscription.id]);
        removed += 1;
        continue;
      }

      failed += 1;
      lastError = error;
      await db.execute(
        'UPDATE push_subscriptions SET failure_count = failure_count + 1 WHERE id = ?',
        [subscription.id]
      );
      logger.warn('Push delivery failed', {
        userId,
        subscriptionId: subscription.id,
        status,
        message: error.body || error.message,
      });
    }
  }

  return {
    sent,
    failed,
    removed,
    skipped: false,
    error: sent === 0 && failed > 0 ? lastError : null,
  };
}

module.exports = {
  init,
  isConfigured,
  hashEndpoint,
  saveSubscription,
  removeSubscription,
  listSubscriptions,
  sendToUser,
};
