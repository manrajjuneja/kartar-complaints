'use strict';

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function parseEnv(filePath) {
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) out[match[1]] = match[2];
  }
  return out;
}

async function main() {
  const app = parseEnv(path.join(__dirname, '..', '.env'));
  const password = app.DB_PASSWORD;
  const dbName = app.DB_NAME || 'kartar_complaints';
  const dbUser = app.DB_USER || 'kartar_complaints';

  const root = await mysql.createConnection({
    user: 'root',
    password,
    host: '127.0.0.1',
    port: Number(app.DB_PORT || 3306),
  });

  await root.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );

  for (const host of ['localhost', '127.0.0.1']) {
    await root.query(`CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?`, [dbUser, host, password]);
    await root.query(`GRANT ALL PRIVILEGES ON \`${dbName}\`.* TO ?@?`, [dbUser, host]);
  }

  try {
    await root.query('FLUSH PRIVILEGES');
  } catch (error) {
    console.log('FLUSH PRIVILEGES skipped:', error.message);
  }

  await root.end();

  const check = await mysql.createConnection({
    user: dbUser,
    password,
    host: '127.0.0.1',
    port: Number(app.DB_PORT || 3306),
    database: dbName,
  });
  const [rows] = await check.query('SELECT DATABASE() AS db, USER() AS connectedAs');
  console.log('Database ready:', rows[0]);
  await check.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
