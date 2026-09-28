'use strict';

const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function str(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return value;
}

function int(name, fallback) {
  const value = parseInt(process.env[name], 10);
  return Number.isFinite(value) ? value : fallback;
}

function bool(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === '1' || value === 'yes';
}

const env = str('NODE_ENV', 'development');
const isProduction = env === 'production';

const jwtSecret = str('JWT_SECRET', '');
if (isProduction && (!jwtSecret || jwtSecret.length < 32)) {
  throw new Error('JWT_SECRET must be set to at least 32 characters in production');
}

const config = {
  env,
  isProduction,
  port: int('PORT', 4101),
  appUrl: str('APP_URL', 'http://localhost:5174').replace(/\/$/, ''),
  appName: str('APP_NAME', 'Kartar Complaints'),
  timezone: str('APP_TIMEZONE', 'Asia/Kolkata'),

  db: {
    host: str('DB_HOST', '127.0.0.1'),
    port: int('DB_PORT', 3306),
    user: str('DB_USER', 'root'),
    password: str('DB_PASSWORD', ''),
    database: str('DB_NAME', 'kartar_complaints'),
    connectionLimit: int('DB_CONNECTION_LIMIT', 10),
    // Windows MariaDB/MySQL: \\.\pipe\MariaDB or \\.\pipe\MySQL — uses root@localhost
    // instead of TCP root@127.0.0.1, which Workbench often does not set up.
    socketPath: str('DB_SOCKET', '') || undefined,
  },

  auth: {
    jwtSecret: jwtSecret || 'insecure-development-secret-do-not-use-in-production',
    jwtExpiresIn: str('JWT_EXPIRES_IN', '30d'),
    bcryptRounds: int('BCRYPT_ROUNDS', 10),
    loginMaxAttempts: int('LOGIN_MAX_ATTEMPTS', 8),
    loginLockoutMinutes: int('LOGIN_LOCKOUT_MINUTES', 15),
  },

  uploads: {
    dir: path.resolve(__dirname, '..', str('UPLOAD_DIR', './uploads')),
    maxBytes: int('MAX_UPLOAD_MB', 10) * 1024 * 1024,
  },

  push: {
    publicKey: str('VAPID_PUBLIC_KEY', ''),
    privateKey: str('VAPID_PRIVATE_KEY', ''),
    subject: str('VAPID_SUBJECT', 'mailto:admin@example.com'),
    get enabled() {
      return Boolean(this.publicKey && this.privateKey);
    },
  },

  whatsapp: {
    provider: str('WHATSAPP_PROVIDER', 'logger'),
    phoneNumberId: str('WHATSAPP_PHONE_NUMBER_ID', ''),
    accessToken: str('WHATSAPP_ACCESS_TOKEN', ''),
    apiVersion: str('WHATSAPP_API_VERSION', 'v21.0'),
    templateLanguage: str('WHATSAPP_TEMPLATE_LANGUAGE', 'en'),
    defaultCountryCode: str('DEFAULT_COUNTRY_CODE', '91'),
  },

  dispatcher: {
    enabled: bool('DISPATCHER_ENABLED', true),
    intervalMs: int('DISPATCHER_INTERVAL_MS', 15000),
    maxAttempts: int('DISPATCHER_MAX_ATTEMPTS', 5),
  },

  scheduler: {
    enabled: bool('SCHEDULER_ENABLED', true),
    dailyDigestTime: str('DAILY_DIGEST_TIME', '09:30'),
  },
};

module.exports = config;
