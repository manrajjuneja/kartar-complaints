'use strict';

/**
 * Applies the numbered .sql files in server/db/migrations in order, once each.
 *
 *   npm run migrate
 *
 * Deliberately not "CREATE TABLE IF NOT EXISTS on boot": that silently skips
 * changes to tables that already exist, so production drifts away from the
 * code. Here every file is recorded in `schema_migrations` after it runs, and
 * anything already recorded is skipped.
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const logger = require('../logger');
const { connectionOptions } = require('./pool');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'db', 'migrations');

async function ensureMigrationsTable(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      filename VARCHAR(255) NOT NULL,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (id),
      UNIQUE KEY uq_schema_migrations_filename (filename)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function listMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

async function run() {
  const connection = await mysql.createConnection(
    connectionOptions({ multipleStatements: true })
  );

  try {
    await connection.query("SET time_zone = '+00:00'");
    await ensureMigrationsTable(connection);

    const [appliedRows] = await connection.query('SELECT filename FROM schema_migrations');
    const applied = new Set(appliedRows.map((row) => row.filename));

    const files = listMigrationFiles();
    const pending = files.filter((file) => !applied.has(file));

    if (pending.length === 0) {
      logger.info('Database is up to date', { applied: applied.size });
      return;
    }

    logger.info(`Applying ${pending.length} migration(s)`);

    for (const file of pending) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8').trim();
      if (!sql) {
        logger.warn(`Skipping empty migration ${file}`);
        continue;
      }

      const startedAt = Date.now();
      try {
        await connection.query(sql);
      } catch (error) {
        logger.error(`Migration failed: ${file}`, { error: error.message });
        throw error;
      }
      const durationMs = Date.now() - startedAt;

      await connection.query('INSERT INTO schema_migrations (filename, duration_ms) VALUES (?, ?)', [
        file,
        durationMs,
      ]);
      logger.info(`  applied ${file}`, { durationMs });
    }

    logger.info('Migrations complete');
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((error) => {
      logger.error('Migration run aborted', { error: error.message });
      process.exit(1);
    });
}

module.exports = { run };
