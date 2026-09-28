'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const config = require('./config');
const logger = require('./logger');
const db = require('./db/pool');
const { notFoundHandler, errorHandler, asyncHandler } = require('./middleware/errors');
const { authenticate, requirePasswordChanged } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const departmentRoutes = require('./routes/departments');
const complaintRoutes = require('./routes/complaints');
const catalogRoutes = require('./routes/catalogs');
const attachmentRoutes = require('./routes/attachments');
const notificationRoutes = require('./routes/notifications');
const pushRoutes = require('./routes/push');
const dashboardRoutes = require('./routes/dashboard');
const reportRoutes = require('./routes/reports');

const app = express();

// Nginx sits in front, so req.ip must come from X-Forwarded-For or every
// client looks like 127.0.0.1 and the rate limiter becomes useless.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    // The API only ever returns JSON and file downloads; the CSP that matters
    // is the one nginx sets for the web app itself.
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  })
);

// In production the web app is served from the same origin by nginx, so CORS
// is only really needed for the Vite dev server.
app.use(
  cors({
    origin: config.isProduction ? [config.appUrl] : true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    // Health checks every few seconds would drown out everything else.
    if (req.originalUrl === '/api/health') return;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level](`${req.method} ${req.originalUrl} ${res.statusCode}`, {
      durationMs,
      userId: req.user ? req.user.id : null,
      ip: req.ip,
    });
  });
  next();
});

app.get(
  '/api/health',
  asyncHandler(async (req, res) => {
    const databaseOk = await db.healthCheck().catch(() => false);
    res.status(databaseOk ? 200 : 503).json({
      status: databaseOk ? 'ok' : 'degraded',
      database: databaseOk ? 'ok' : 'unreachable',
      pushConfigured: config.push.enabled,
      whatsappProvider: config.whatsapp.provider,
      time: new Date().toISOString(),
    });
  })
);

app.use('/api/auth', authRoutes);

// Everything below needs a signed-in user who has already replaced their
// temporary password.
const api = express.Router();
api.use(authenticate, requirePasswordChanged);

api.use('/users', userRoutes);
api.use('/departments', departmentRoutes);
api.use('/complaints', complaintRoutes);
api.use('/catalogs', catalogRoutes);
api.use('/attachments', attachmentRoutes);
api.use('/notifications', notificationRoutes);
api.use('/push', pushRoutes);
api.use('/dashboard', dashboardRoutes);
api.use('/reports', reportRoutes);

app.use('/api', api);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
