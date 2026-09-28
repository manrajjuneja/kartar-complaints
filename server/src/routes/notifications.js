'use strict';

const express = require('express');
const db = require('../db/pool');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const presenters = require('../services/presenters');

const router = express.Router();

/**
 * GET /api/notifications
 */
router.get(
  '/',
  validate({
    query: {
      unreadOnly: V.bool({ default: false }),
      limit: V.int({ min: 1, max: 100, default: 40 }),
    },
  }),
  asyncHandler(async (req, res) => {
    const { unreadOnly, limit } = req.valid.query;

    const rows = await db.query(
      `SELECT * FROM notifications
        WHERE user_id = ?
        ${unreadOnly ? 'AND read_at IS NULL' : ''}
        ORDER BY created_at DESC
        LIMIT ${limit}`,
      [req.user.id]
    );

    const unread = await db.queryOne(
      'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    );

    res.json({
      notifications: rows.map(presenters.notification),
      unreadCount: Number(unread.total),
    });
  })
);

/**
 * GET /api/notifications/unread-count
 *
 * Polled by the app for the badge on the bell, so it stays deliberately cheap.
 */
router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const row = await db.queryOne(
      'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    );
    res.json({ unreadCount: Number(row.total) });
  })
);

/**
 * POST /api/notifications/:id/read
 */
router.post(
  '/:id/read',
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const result = await db.execute(
      'UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ? AND read_at IS NULL',
      [req.valid.params.id, req.user.id]
    );

    if (result.affectedRows === 0) {
      const exists = await db.queryOne('SELECT id FROM notifications WHERE id = ? AND user_id = ?', [
        req.valid.params.id,
        req.user.id,
      ]);
      if (!exists) throw ApiError.notFound('That notification does not exist.');
    }

    res.status(204).end();
  })
);

/**
 * POST /api/notifications/read-all
 */
router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await db.execute(
      'UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL',
      [req.user.id]
    );
    res.status(204).end();
  })
);

module.exports = router;
