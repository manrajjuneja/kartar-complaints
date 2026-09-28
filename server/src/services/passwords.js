'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { ApiError } = require('../middleware/errors');

function assertStrongPassword(password, field = 'newPassword') {
  if (typeof password !== 'string' || password.length === 0) {
    throw ApiError.badRequest('Please enter a password.', { field });
  }
  if (password.length < 8) {
    throw ApiError.badRequest('Use at least 8 characters.', { field });
  }
  if (password.length > 128) {
    throw ApiError.badRequest('That password is too long.', { field });
  }
}

function hashPassword(password) {
  return bcrypt.hash(password, config.auth.bcryptRounds);
}

function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/** Readable temporary password for a new account. */
function generateTemporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(10);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

module.exports = {
  assertStrongPassword,
  hashPassword,
  verifyPassword,
  generateTemporaryPassword,
};
