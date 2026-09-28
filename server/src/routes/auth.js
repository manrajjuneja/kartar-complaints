'use strict';

const crypto = require('crypto');
const express = require('express');
const config = require('../config');
const db = require('../db/pool');
const logger = require('../logger');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { rateLimit } = require('../middleware/rateLimit');
const { authenticate, signToken } = require('../middleware/auth');
const passwords = require('../services/passwords');
const invites = require('../services/invites');
const presenters = require('../services/presenters');

const router = express.Router();

// A burst limit on the login endpoint itself, on top of the per-account
// lockout below. This one stops someone spraying many usernames from one IP.
const loginRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `login:${req.ip}`,
  message: 'Too many sign-in attempts from this device. Please wait five minutes.',
});

function minutesUntil(date) {
  return Math.max(1, Math.ceil((new Date(date).getTime() - Date.now()) / 60000));
}

// A syntactically valid hash that nothing will ever match. Comparing against
// it when the username does not exist keeps the response time similar to a
// real check, so timing cannot be used to enumerate usernames.
const DUMMY_HASH = '$2a$10$abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQ';

async function burnTime(password) {
  try {
    await passwords.verifyPassword(password, DUMMY_HASH);
  } catch {
    /* the comparison only exists for its duration */
  }
}

/**
 * POST /api/auth/login
 */
router.post(
  '/login',
  loginRateLimit,
  validate({
    body: {
      username: V.string({ required: true, max: 50, lowercase: true, label: 'Username' }),
      password: V.string({ required: true, max: 128, trim: false, label: 'Password' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const { username, password } = req.valid.body;

    const user = await db.queryOne(
      `SELECT id, username, full_name, password_hash, role, phone_e164, department_id,
              designation, must_change_password, token_version, is_active,
              failed_login_attempts, locked_until, joined_at
         FROM users
        WHERE username = ?`,
      [username]
    );

    // The same message for "no such user" and "wrong password", so the login
    // screen cannot be used to discover who works here.
    const invalid = ApiError.unauthorized('Incorrect username or password.');

    if (!user) {
      await burnTime(password);
      throw invalid;
    }

    if (!user.is_active) {
      throw ApiError.forbidden('This account has been deactivated. Please contact an administrator.');
    }

    if (!user.joined_at) {
      throw ApiError.forbidden(
        'This account is not set up yet. Open the join link or enter the setup code from your administrator.'
      );
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw ApiError.tooMany(
        `Too many failed attempts. Try again in ${minutesUntil(user.locked_until)} minute(s), ` +
          `or ask an administrator to reset your password.`
      );
    }

    const matches = await passwords.verifyPassword(password, user.password_hash);

    if (!matches) {
      const attempts = user.failed_login_attempts + 1;
      const shouldLock = attempts >= config.auth.loginMaxAttempts;

      await db.execute(
        `UPDATE users
            SET failed_login_attempts = ?,
                locked_until = ${shouldLock ? 'DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)' : 'NULL'}
          WHERE id = ?`,
        shouldLock
          ? [attempts, config.auth.loginLockoutMinutes, user.id]
          : [attempts, user.id]
      );

      logger.warn('Failed login', { username, attempts, locked: shouldLock, ip: req.ip });

      if (shouldLock) {
        throw ApiError.tooMany(
          `Too many failed attempts. This account is locked for ${config.auth.loginLockoutMinutes} minutes.`
        );
      }
      throw invalid;
    }

    await db.execute(
      `UPDATE users
          SET failed_login_attempts = 0,
              locked_until = NULL,
              last_login_at = UTC_TIMESTAMP()
        WHERE id = ?`,
      [user.id]
    );

    const departmentRow = user.department_id
      ? await db.queryOne('SELECT name FROM departments WHERE id = ?', [user.department_id])
      : null;

    logger.info('Login', { userId: user.id, username: user.username, role: user.role });

    res.json({
      token: signToken(user),
      user: presenters.currentUser({
        ...user,
        department_name: departmentRow ? departmentRow.name : null,
      }),
    });
  })
);

/**
 * GET /api/auth/me
 */
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: presenters.currentUser(req.user) });
  })
);

/**
 * POST /api/auth/change-password
 *
 * Bumps token_version, which signs out every other device, then issues a fresh
 * token for the device that made the change so the person is not kicked out of
 * the screen they are standing on.
 */
router.post(
  '/change-password',
  authenticate,
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    keyGenerator: (req) => `pwd:${req.user ? req.user.id : req.ip}`,
    message: 'Too many password change attempts. Please wait a few minutes.',
  }),
  validate({
    body: {
      currentPassword: V.string({ required: true, max: 128, trim: false, label: 'Current password' }),
      newPassword: V.string({ required: true, max: 128, trim: false, label: 'New password' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.valid.body;

    const row = await db.queryOne('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const matches = await passwords.verifyPassword(currentPassword, row.password_hash);
    if (!matches) {
      throw ApiError.badRequest('Your current password is not correct.', {
        field: 'currentPassword',
      });
    }

    if (currentPassword === newPassword) {
      throw ApiError.badRequest('Your new password must be different from the old one.', {
        field: 'newPassword',
      });
    }

    passwords.assertStrongPassword(newPassword);

    const passwordHash = await passwords.hashPassword(newPassword);

    await db.execute(
      `UPDATE users
          SET password_hash = ?,
              must_change_password = 0,
              token_version = token_version + 1
        WHERE id = ?`,
      [passwordHash, req.user.id]
    );

    const updated = { ...req.user, must_change_password: 0, token_version: req.user.token_version + 1 };

    logger.info('Password changed', { userId: req.user.id });

    res.json({
      token: signToken(updated),
      user: presenters.currentUser(updated),
    });
  })
);

/**
 * POST /api/auth/logout
 *
 * Tokens are stateless, so the client discards it. If the device sends its
 * push endpoint we also unsubscribe it, otherwise a shared phone would keep
 * receiving the previous person's task notifications.
 */
router.post(
  '/logout',
  authenticate,
  validate({ body: { endpoint: V.string({ max: 1000, label: 'Endpoint' }) } }),
  asyncHandler(async (req, res) => {
    const { endpoint } = req.valid.body;
    if (endpoint) {
      const hash = crypto.createHash('sha256').update(endpoint).digest('hex');
      await db.execute('DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND user_id = ?', [
        hash,
        req.user.id,
      ]);
    }
    res.status(204).end();
  })
);

/**
 * POST /api/auth/logout-everywhere
 */
router.post(
  '/logout-everywhere',
  authenticate,
  asyncHandler(async (req, res) => {
    await db.execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [
      req.user.id,
    ]);
    await db.execute('DELETE FROM push_subscriptions WHERE user_id = ?', [req.user.id]);
    res.status(204).end();
  })
);

const joinRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `join:${req.ip}`,
  message: 'Too many join attempts from this device. Please wait a few minutes.',
});

/**
 * GET /api/auth/join/:token
 *
 * Confirms a link is still live so the join screen can greet the person by
 * name. The same vague error is used for missing, used and expired tokens so
 * the URL cannot be used to probe for valid invites.
 */
router.get(
  '/join/:token',
  joinRateLimit,
  validate({ params: { token: V.string({ required: true, max: 64, lowercase: true, label: 'Token' }) } }),
  asyncHandler(async (req, res) => {
    const preview = await invites.preview(req.valid.params.token);
    res.json(preview);
  })
);

/**
 * POST /api/auth/join
 *
 * Either the URL token or username + 6-digit code, plus the password they want.
 */
router.post(
  '/join',
  joinRateLimit,
  validate({
    body: {
      token: V.string({ max: 64, lowercase: true, label: 'Join link' }),
      username: V.string({ max: 50, lowercase: true, label: 'Username' }),
      code: V.string({ max: 6, label: 'Setup code' }),
      password: V.string({ required: true, max: 128, trim: false, label: 'Password' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const { token, username, code, password } = req.valid.body;
    const user = await invites.complete({
      token,
      username,
      code: code ? String(code).replace(/\s/g, '') : null,
      password,
    });

    logger.info('Account joined', { userId: user.id, username: user.username });

    res.json({
      token: signToken(user),
      user: presenters.currentUser(user),
    });
  })
);

module.exports = router;
