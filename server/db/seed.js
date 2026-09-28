'use strict';

/**
 * Creates the very first SUPER_ADMIN so somebody can log in and add everyone
 * else. Safe to run more than once: it does nothing if a SUPER_ADMIN exists.
 *
 *   npm run seed
 *
 * Optional overrides:
 *   SEED_ADMIN_USERNAME, SEED_ADMIN_NAME, SEED_ADMIN_PHONE, SEED_ADMIN_PASSWORD
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const db = require('../src/db/pool');

function generatePassword() {
  // Ambiguous characters removed so it can be read out over the phone.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(14);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

async function main() {
  const existing = await db.queryOne(
    "SELECT id, username FROM users WHERE role = 'SUPER_ADMIN' LIMIT 1"
  );

  if (existing) {
    console.log(
      `\nA SUPER_ADMIN already exists (username: ${existing.username}). Nothing to do.\n` +
        `If you are locked out, reset the password with:\n` +
        `  node db/reset-password.js ${existing.username}\n`
    );
    return;
  }

  const username = (process.env.SEED_ADMIN_USERNAME || 'admin').toLowerCase().trim();
  const fullName = process.env.SEED_ADMIN_NAME || 'System Administrator';
  const phone = process.env.SEED_ADMIN_PHONE || null;
  const password = process.env.SEED_ADMIN_PASSWORD || generatePassword();
  const generated = !process.env.SEED_ADMIN_PASSWORD;

  const passwordHash = await bcrypt.hash(password, config.auth.bcryptRounds);

  await db.execute(
    `INSERT INTO users (username, full_name, password_hash, role, phone_e164, must_change_password, is_active, joined_at)
     VALUES (?, ?, ?, 'SUPER_ADMIN', ?, 1, 1, UTC_TIMESTAMP())`,
    [username, fullName, passwordHash, phone]
  );

  console.log('\n' + '='.repeat(64));
  console.log('  First administrator created');
  console.log('='.repeat(64));
  console.log(`  Username : ${username}`);
  console.log(`  Password : ${password}`);
  if (generated) {
    console.log('\n  This password was generated now and is not stored anywhere');
    console.log('  else. Copy it before closing this window.');
  }
  console.log('\n  You will be asked to change it the first time you log in.');
  console.log('='.repeat(64) + '\n');
}

main()
  .then(async () => {
    await db.close();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error('\nSeed failed:', error.message, '\n');
    await db.close().catch(() => {});
    process.exit(1);
  });
