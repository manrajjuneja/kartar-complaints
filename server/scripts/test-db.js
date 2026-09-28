'use strict';

/**
 * Tests how this machine can reach MariaDB/MySQL. Run from server folder:
 *   node scripts/test-db.js
 */

require('../src/config');
const mysql = require('mysql2/promise');
const config = require('../src/config');

const password = config.db.password;

const attempts = [
  { label: 'TCP 127.0.0.1 (from .env)', options: { host: '127.0.0.1', port: config.db.port } },
  { label: 'TCP localhost', options: { host: 'localhost', port: config.db.port } },
  { label: 'Named pipe MySQL', options: { socketPath: '\\\\.\\pipe\\MySQL' } },
  { label: 'Named pipe MariaDB', options: { socketPath: '\\\\.\\pipe\\MariaDB' } },
];

if (config.db.socketPath) {
  attempts.unshift({
    label: 'DB_SOCKET from .env',
    options: { socketPath: config.db.socketPath },
  });
}

async function tryConnect(label, options) {
  let connection;
  try {
    connection = await mysql.createConnection({
      ...options,
      user: config.db.user,
      password,
      database: config.db.database,
      connectTimeout: 5000,
    });
    const [rows] = await connection.query('SELECT USER() AS connectedAs, DATABASE() AS db');
    console.log(`OK  ${label}`);
    console.log(`    connected as: ${rows[0].connectedAs}`);
    console.log(`    database:     ${rows[0].db}`);
    return true;
  } catch (error) {
    console.log(`FAIL ${label}`);
    console.log(`    ${error.code || 'ERROR'}: ${error.message}`);
    return false;
  } finally {
    if (connection) await connection.end().catch(() => {});
  }
}

(async () => {
  console.log('Database connection test');
  console.log(`  user:     ${config.db.user}`);
  console.log(`  database: ${config.db.database}`);
  console.log(`  password: ${password.length} characters${password ? '' : ' (EMPTY — set DB_PASSWORD in .env)'}`);
  console.log('');

  let anyOk = false;
  for (const attempt of attempts) {
    // eslint-disable-next-line no-await-in-loop
    if (await tryConnect(attempt.label, attempt.options)) anyOk = true;
    console.log('');
  }

  if (!anyOk) {
    console.log('None of these worked.');
    console.log('');
    console.log('In MySQL Workbench (where you ARE connected), run:');
    console.log("  SET PASSWORD FOR 'root'@'127.0.0.1' = 'exact-same-password-as-workbench';");
    console.log("  SET PASSWORD FOR 'root'@'localhost' = 'exact-same-password-as-workbench';");
    console.log('');
    console.log('Or create a dedicated app user (skip FLUSH PRIVILEGES if it errors):');
    console.log("  CREATE USER 'kartar_complaints'@'127.0.0.1' IDENTIFIED BY 'your-password';");
    console.log("  GRANT ALL PRIVILEGES ON kartar_complaints.* TO 'kartar_complaints'@'127.0.0.1';");
    console.log('');
    console.log('Then set DB_USER=kartar_complaints and DB_PASSWORD in server/.env');
    process.exit(1);
  }
})();
