'use strict';

const mysql = require('mysql2/promise');
const config = require('../config');
const logger = require('../logger');

function connectionOptions(extra = {}) {
  const base = {
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    charset: 'utf8mb4_unicode_ci',
    ...extra,
  };
  if (config.db.socketPath) return { ...base, socketPath: config.db.socketPath };
  return { ...base, host: config.db.host, port: config.db.port };
}

const pool = mysql.createPool(
  connectionOptions({
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    // The whole app stores and compares timestamps in UTC; the browser converts
    // to IST for display. Forcing the session zone keeps NOW() and CURDATE()
    // consistent no matter how the server or MySQL is configured.
    timezone: 'Z',
    dateStrings: ['DATE'],
    supportBigNumbers: true,
    namedPlaceholders: false,
  })
);
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows.length ? rows[0] : null;
}

async function insert(sql, params = []) {
  const [result] = await pool.execute(sql, params);
  return result.insertId;
}

async function execute(sql, params = []) {
  const [result] = await pool.execute(sql, params);
  return result;
}

/**
 * Runs `fn` inside a transaction, passing it a connection with the same
 * helper shape as this module. Rolls back on any thrown error.
 */
async function transaction(fn) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const tx = {
      query: async (sql, params = []) => {
        const [rows] = await connection.execute(sql, params);
        return rows;
      },
      queryOne: async (sql, params = []) => {
        const [rows] = await connection.execute(sql, params);
        return rows.length ? rows[0] : null;
      },
      insert: async (sql, params = []) => {
        const [result] = await connection.execute(sql, params);
        return result.insertId;
      },
      execute: async (sql, params = []) => {
        const [result] = await connection.execute(sql, params);
        return result;
      },
    };

    const result = await fn(tx);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      logger.error('Transaction rollback failed', { error: rollbackError });
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function healthCheck() {
  const row = await queryOne('SELECT 1 AS ok');
  return Boolean(row && row.ok === 1);
}

async function close() {
  await pool.end();
}

module.exports = { pool, query, queryOne, insert, execute, transaction, healthCheck, close, connectionOptions };
