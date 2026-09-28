'use strict';

const config = require('./config');

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = LEVELS[config.isProduction ? 'info' : 'debug'];

function write(level, message, meta) {
  if (LEVELS[level] < threshold) return;

  const entry = {
    time: new Date().toISOString(),
    level,
    msg: message,
  };

  if (meta && typeof meta === 'object') {
    for (const [key, value] of Object.entries(meta)) {
      entry[key] = value instanceof Error ? { message: value.message, stack: value.stack } : value;
    }
  }

  const line = config.isProduction
    ? JSON.stringify(entry)
    : `${entry.time} ${level.toUpperCase().padEnd(5)} ${message}${meta ? ' ' + JSON.stringify(meta) : ''}`;

  if (level === 'error' || level === 'warn') process.stderr.write(line + '\n');
  else process.stdout.write(line + '\n');
}

module.exports = {
  debug: (msg, meta) => write('debug', msg, meta),
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
