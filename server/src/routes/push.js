'use strict';

const express = require('express');
const config = require('../config');
const logger = require('../logger');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const push = require('../services/push');
const presenters = require('../services/presenters');

const router = express.Router();

/**
 * GET /api/push/public-key
 *
 * The browser needs the VAPID public key before it can create a subscription.
 */
router.get(
  '/public-key',
  asyncHandler(async (req, res) => {
    res.json({
      publicKey: config.push.publicKey || null,
      enabled: config.push.enabled,
    });
  })
);

/**
 * POST /api/push/subscribe
 */
router.post(
  '/subscribe',
  asyncHandler(async (req, res) => {
    if (!config.push.enabled) {
      throw new ApiError(
        503,
        'PUSH_NOT_CONFIGURED',
        'Push notifications are not set up on the server yet.'
      );
    }

    const subscription = req.body && req.body.subscription;
    if (
      !subscription ||
      typeof subscription.endpoint !== 'string' ||
      !subscription.keys ||
      typeof subscription.keys.p256dh !== 'string' ||
      typeof subscription.keys.auth !== 'string'
    ) {
      throw ApiError.badRequest('That push subscription is not in the expected format.');
    }

    if (subscription.endpoint.length > 2000) {
      throw ApiError.badRequest('That push subscription endpoint is too long.');
    }

    await push.saveSubscription(req.user.id, subscription, {
      userAgent: req.get('user-agent'),
      platform: typeof req.body.platform === 'string' ? req.body.platform : null,
    });

    logger.info('Push subscription registered', {
      userId: req.user.id,
      platform: req.body.platform,
    });

    res.status(201).json({ ok: true });
  })
);

/**
 * POST /api/push/unsubscribe
 */
router.post(
  '/unsubscribe',
  validate({ body: { endpoint: V.string({ required: true, max: 2000, label: 'Endpoint' }) } }),
  asyncHandler(async (req, res) => {
    await push.removeSubscription(req.valid.body.endpoint);
    res.status(204).end();
  })
);

/**
 * GET /api/push/status
 *
 * Feeds the "are notifications actually working for me?" panel. Deliberately
 * explicit, because on iPhone the answer is usually "you have not added the
 * app to your Home Screen yet" and people need to be told that plainly.
 */
router.get(
  '/status',
  asyncHandler(async (req, res) => {
    const devices = await push.listSubscriptions(req.user.id);

    res.json({
      serverConfigured: config.push.enabled,
      deviceCount: devices.length,
      devices: devices.map((device) => ({
        id: device.id,
        platform: device.platform || null,
        userAgent: device.user_agent || null,
        registeredAt: presenters.toIso(device.created_at),
      })),
      whatsappFallback: config.whatsapp.provider !== 'logger',
    });
  })
);

/**
 * POST /api/push/test
 *
 * Sends a notification to the person asking, so they can confirm end to end
 * that it reaches their phone rather than hoping it does.
 */
router.post(
  '/test',
  asyncHandler(async (req, res) => {
    const result = await push.sendToUser(req.user.id, {
      title: 'Notifications are working',
      body: 'This is a test from Kartar Complaints. You will be alerted here when a complaint needs you.',
      url: '/',
      type: 'TEST',
    });

    if (result.skipped) {
      throw ApiError.badRequest(
        result.reason === 'no registered devices'
          ? 'This device is not registered for notifications yet. Turn them on first.'
          : 'Push notifications are not set up on the server yet.'
      );
    }

    res.json({ sent: result.sent, failed: result.failed, removed: result.removed });
  })
);

module.exports = router;
