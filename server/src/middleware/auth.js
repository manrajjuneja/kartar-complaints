'use strict';

const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/pool');
const { ApiError, asyncHandler } = require('./errors');

const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  MANAGEMENT: 'MANAGEMENT',
  QC: 'QC',
  BACK_OFFICE: 'BACK_OFFICE',
  RSH: 'RSH',
  SM: 'SM',
};
const ADMIN_ROLES = [ROLES.SUPER_ADMIN, ROLES.MANAGEMENT];
const CREATOR_ROLES = [ROLES.RSH, ROLES.SM, ROLES.SUPER_ADMIN, ROLES.MANAGEMENT];

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, tv: user.token_version },
    config.auth.jwtSecret,
    { expiresIn: config.auth.jwtExpiresIn }
  );
}

function readBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

/**
 * Verifies the JWT and loads the current user row.
 *
 * The row is read on every request on purpose: it is one indexed primary-key
 * lookup, and it means a deactivated account, a changed role or a bumped
 * token_version takes effect immediately instead of whenever the 30-day token
 * happens to expire.
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const token = readBearerToken(req);
  if (!token) throw ApiError.unauthorized('Please sign in to continue.');

  let payload;
  try {
    payload = jwt.verify(token, config.auth.jwtSecret);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Your session has expired. Please sign in again.');
    }
    throw ApiError.unauthorized('Your session is not valid. Please sign in again.');
  }

  const user = await db.queryOne(
    `SELECT u.id, u.username, u.full_name, u.role, u.phone_e164, u.department_id,
            u.reports_to_user_id, u.designation, u.must_change_password, u.token_version,
            u.is_active, d.name AS department_name,
            mgr.full_name AS reports_to_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN users mgr ON mgr.id = u.reports_to_user_id
      WHERE u.id = ?`,
    [payload.sub]
  );

  if (!user) throw ApiError.unauthorized('Your account no longer exists.');
  if (!user.is_active) {
    throw ApiError.forbidden('Your account has been deactivated. Contact an administrator.');
  }
  if (user.token_version !== payload.tv) {
    throw ApiError.unauthorized('You were signed out. Please sign in again.');
  }

  req.user = user;
  next();
});

function requireRole(...roles) {
  const allowed = roles.flat();
  return function roleGuard(req, res, next) {
    if (!req.user) return next(ApiError.unauthorized());
    if (!allowed.includes(req.user.role)) {
      return next(ApiError.forbidden('This area is restricted.'));
    }
    next();
  };
}

const requireAdmin = requireRole(ADMIN_ROLES);
const requireSuperAdmin = requireRole(ROLES.SUPER_ADMIN);

/**
 * Blocks everything except the change-password flow while a temporary password
 * is still in place, so a shared starter password cannot be used to work.
 */
function requirePasswordChanged(req, res, next) {
  if (req.user && req.user.must_change_password) {
    return next(
      new ApiError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'Please choose a new password before continuing.'
      )
    );
  }
  next();
}

/** Desk roles: company-wide dashboards, catalogs, reports. */
function isAdmin(user) {
  return ADMIN_ROLES.includes(user.role);
}

/** Management and super admin see every complaint. */
function seesEverything(user) {
  return user.role === ROLES.SUPER_ADMIN || user.role === ROLES.MANAGEMENT;
}

function canCreateComplaints(user) {
  return CREATOR_ROLES.includes(user.role);
}

function isQc(user) {
  return user.role === ROLES.QC || user.role === ROLES.SUPER_ADMIN;
}

function isBackOffice(user) {
  return user.role === ROLES.BACK_OFFICE || user.role === ROLES.SUPER_ADMIN;
}

function isManagement(user) {
  return user.role === ROLES.MANAGEMENT || user.role === ROLES.SUPER_ADMIN;
}

function isRsh(user) {
  return user.role === ROLES.RSH;
}

function isSm(user) {
  return user.role === ROLES.SM;
}

/** SQL fragment: complaints this RSH owns or that their SMs raised. */
function rshTeamCreatedBySql(alias = '') {
  const col = alias ? `${alias}.created_by` : 'created_by';
  return `(${col} = ? OR ${col} IN (SELECT id FROM users WHERE reports_to_user_id = ?))`;
}

module.exports = {
  ROLES,
  ADMIN_ROLES,
  CREATOR_ROLES,
  signToken,
  authenticate,
  requireRole,
  requireAdmin,
  requireSuperAdmin,
  requirePasswordChanged,
  isAdmin,
  seesEverything,
  canCreateComplaints,
  isQc,
  isBackOffice,
  isManagement,
  isRsh,
  isSm,
  rshTeamCreatedBySql,
};
