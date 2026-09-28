'use strict';

const { ApiError } = require('./errors');

/**
 * A fixed-window rate limiter held in memory.
 *
 * PM2 runs this API as a single instance (the notification dispatcher must not
 * run twice), so a shared store like Redis would buy nothing here. If the app
 * is ever scaled to multiple instances this needs to move to the database.
 */
function rateLimit({ windowMs, max, keyGenerator, message }) {
  const hits = new Map();

  // Drop expired buckets now and then so the map cannot grow without bound.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of hits) {
      if (bucket.resetAt <= now) hits.delete(key);
    }
  }, Math.max(windowMs, 60_000));
  if (sweeper.unref) sweeper.unref();

  return function rateLimitMiddleware(req, res, next) {
    const key = keyGenerator ? keyGenerator(req) : req.ip;
    const now = Date.now();

    let bucket = hits.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      hits.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(max - bucket.count, 0);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > max) {
      const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(
        ApiError.tooMany(message || 'Too many requests. Please wait a moment and try again.', {
          retryAfterSeconds,
        })
      );
    }

    next();
  };
}

module.exports = { rateLimit };
