'use strict';

const crypto = require('crypto');
const config = require('../config');
const db = require('../db/pool');
const { ApiError } = require('../middleware/errors');
const passwords = require('./passwords');
const presenters = require('./presenters');

/**
 * Join links and setup codes.
 *
 * An administrator never sees a password. They copy a URL or read out six
 * digits; the person sets their own password on /join. The same record covers
 * first-time setup and a forgotten-password reset.
 */

const TTL_HOURS = 48;

function invalid() {
  return ApiError.badRequest('That join link or code is not valid, or it has expired.');
}

function joinUrl(token) {
  return `${config.appUrl}/join/${token}`;
}

function presentSecrets(invite) {
  return {
    joinUrl: joinUrl(invite.token),
    code: invite.code,
    expiresAt: presenters.toIso(invite.expires_at),
  };
}

function randomToken() {
  return crypto.randomBytes(16).toString('hex');
}

function randomCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

async function uniqueCode() {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = randomCode();
    const clash = await db.queryOne(
      `SELECT id FROM user_invites
        WHERE code = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()`,
      [code]
    );
    if (!clash) return code;
  }
  throw new Error('Could not allocate a unique setup code');
}

/**
 * Issues a fresh invite and immediately expires any unused one for this person,
 * so only the latest link and code work.
 */
async function issue(userId, createdBy) {
  await db.execute(
    `UPDATE user_invites
        SET expires_at = UTC_TIMESTAMP()
      WHERE user_id = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()`,
    [userId]
  );

  const token = randomToken();
  const code = await uniqueCode();
  const id = await db.insert(
    `INSERT INTO user_invites (user_id, token, code, expires_at, created_by)
     VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR), ?)`,
    [userId, token, code, TTL_HOURS, createdBy || null]
  );

  const row = await db.queryOne('SELECT * FROM user_invites WHERE id = ?', [id]);
  return presentSecrets(row);
}

async function loadValidByToken(token) {
  if (!token || !/^[a-f0-9]{32}$/i.test(token)) return null;
  return db.queryOne(
    `SELECT i.*, u.username, u.full_name, u.is_active
       FROM user_invites i
       JOIN users u ON u.id = i.user_id
      WHERE i.token = ?
        AND i.used_at IS NULL
        AND i.expires_at > UTC_TIMESTAMP()`,
    [token]
  );
}

async function loadValidByUsernameAndCode(username, code) {
  if (!username || !/^\d{6}$/.test(code)) return null;
  return db.queryOne(
    `SELECT i.*, u.username, u.full_name, u.is_active
       FROM user_invites i
       JOIN users u ON u.id = i.user_id
      WHERE u.username = ?
        AND i.code = ?
        AND i.used_at IS NULL
        AND i.expires_at > UTC_TIMESTAMP()`,
    [username, code]
  );
}

async function preview(token) {
  const invite = await loadValidByToken(token);
  if (!invite || !invite.is_active) throw invalid();
  return {
    username: invite.username,
    fullName: invite.full_name,
    expiresAt: presenters.toIso(invite.expires_at),
  };
}

/**
 * Consumes a valid invite, sets the password, and returns a signed-in session
 * so they do not have to go back to the login screen.
 */
async function complete({ token, username, code, password }) {
  passwords.assertStrongPassword(password, 'password');

  let invite;
  if (token) invite = await loadValidByToken(token);
  else if (username && code) invite = await loadValidByUsernameAndCode(username, code);

  if (!invite || !invite.is_active) throw invalid();

  const passwordHash = await passwords.hashPassword(password);

  await db.transaction(async (tx) => {
    const locked = await tx.queryOne(
      'SELECT id, used_at, expires_at FROM user_invites WHERE id = ? FOR UPDATE',
      [invite.id]
    );
    if (!locked || locked.used_at || new Date(locked.expires_at) <= new Date()) {
      throw invalid();
    }

    await tx.execute(
      `UPDATE users
          SET password_hash = ?,
              must_change_password = 0,
              joined_at = UTC_TIMESTAMP(),
              failed_login_attempts = 0,
              locked_until = NULL,
              token_version = token_version + 1
        WHERE id = ?`,
      [passwordHash, invite.user_id]
    );

    await tx.execute('UPDATE user_invites SET used_at = UTC_TIMESTAMP() WHERE id = ?', [invite.id]);
  });

  const user = await db.queryOne(
    `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.id = ?`,
    [invite.user_id]
  );

  return user;
}

module.exports = { issue, preview, complete, TTL_HOURS };
