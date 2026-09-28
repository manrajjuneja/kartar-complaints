'use strict';

/**
 * Emergency password reset from the server console, for when nobody can log in.
 *
 *   node db/reset-password.js <username> [new-password]
 *
 * Without a password argument a strong one is generated and printed. The user
 * is forced to change it at the next login either way, and every existing
 * session for that account is invalidated.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const db = require('../src/db/pool');

function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(14);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

async function main() {
  const username = (process.argv[2] || '').toLowerCase().trim();
  if (!username) {
    console.error('\nUsage: node db/reset-password.js <username> [new-password]\n');
    process.exitCode = 1;
    return;
  }

  const user = await db.queryOne('SELECT id, username, full_name FROM users WHERE username = ?', [
    username,
  ]);
  if (!user) {
    console.error(`\nNo user with username "${username}".\n`);
    process.exitCode = 1;
    return;
  }

  const password = process.argv[3] || generatePassword();
  const passwordHash = await bcrypt.hash(password, config.auth.bcryptRounds);

  await db.execute(
    `UPDATE users
        SET password_hash = ?,
            must_change_password = 1,
            joined_at = UTC_TIMESTAMP(),
            failed_login_attempts = 0,
            locked_until = NULL,
            token_version = token_version + 1
      WHERE id = ?`,
    [passwordHash, user.id]
  );
  await db.execute('DELETE FROM push_subscriptions WHERE user_id = ?', [user.id]);
  await db.execute(
    `UPDATE user_invites SET expires_at = UTC_TIMESTAMP()
      WHERE user_id = ? AND used_at IS NULL`,
    [user.id]
  );

  console.log('\n' + '='.repeat(64));
  console.log(`  Password reset for ${user.full_name} (${user.username})`);
  console.log('='.repeat(64));
  console.log(`  New password : ${password}`);
  console.log('\n  All existing logins for this account have been signed out.');
  console.log('='.repeat(64) + '\n');
}

main()
  .then(async () => {
    await db.close();
  })
  .catch(async (error) => {
    console.error('\nReset failed:', error.message, '\n');
    process.exitCode = 1;
    await db.close().catch(() => {});
  });
