'use strict';

const config = require('../config');
const logger = require('../logger');

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new ApiError(400, 'BAD_REQUEST', message, details);
  }

  static unauthorized(message = 'You are not signed in.') {
    return new ApiError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'You do not have permission to do that.') {
    return new ApiError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Not found.') {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static conflict(message, details) {
    return new ApiError(409, 'CONFLICT', message, details);
  }

  static tooMany(message, details) {
    return new ApiError(429, 'TOO_MANY_REQUESTS', message, details);
  }
}

/** Wraps an async route handler so rejected promises reach the error handler. */
function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function notFoundHandler(req, res, next) {
  next(ApiError.notFound(`No route for ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  if (error instanceof ApiError) {
    if (error.status >= 500) {
      logger.error(error.message, { code: error.code, path: req.originalUrl, error });
    }
    return res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
  }

  // Body parser rejects malformed JSON with this shape.
  if (error.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({ error: { code: 'BAD_JSON', message: 'The request body was not valid JSON.' } });
  }

  if (error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: { code: 'FILE_TOO_LARGE', message: 'That file is larger than the allowed limit.' },
    });
  }

  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      error: { code: 'DUPLICATE', message: 'That record already exists.' },
    });
  }

  logger.error('Unhandled error', {
    path: req.originalUrl,
    method: req.method,
    userId: req.user ? req.user.id : null,
    error,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side. Please try again.',
      // Stack traces are useful locally and a liability in production.
      details: config.isProduction ? undefined : { message: error.message, stack: error.stack },
    },
  });
}

module.exports = { ApiError, asyncHandler, notFoundHandler, errorHandler };
