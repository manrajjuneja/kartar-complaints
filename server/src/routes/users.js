'use strict';

const express = require('express');
const db = require('../db/pool');
const logger = require('../logger');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { ROLES, requireAdmin, requireSuperAdmin } = require('../middleware/auth');
const passwords = require('../services/passwords');
const invites = require('../services/invites');
const presenters = require('../services/presenters');

const router = express.Router();

const ROLE_VALUES = [
  ROLES.SUPER_ADMIN,
  ROLES.MANAGEMENT,
  ROLES.QC,
  ROLES.BACK_OFFICE,
  ROLES.RSH,
  ROLES.SM,
];
const USERNAME_PATTERN = /^[a-z0-9._-]+$/;
const OPEN_STATUSES = [
  'AWAITING_MATERIAL',
  'MATERIAL_RECEIVED',
  'AWAITING_OBSERVATIONS',
  'OBSERVATIONS',
  'SOLUTION',
  'AWAITING_BO_RSH_CONFIRM',
  'AWAITING_CLOSURE',
];

async function loadUser(id) {
  const row = await db.queryOne(
    `SELECT u.*, d.name AS department_name, mgr.full_name AS reports_to_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN users mgr ON mgr.id = u.reports_to_user_id
      WHERE u.id = ?`,
    [id]
  );
  if (!row) throw ApiError.notFound('That person is not in the system.');
  return row;
}

async function assertValidReportsTo(role, reportsToUserId, excludeUserId = null) {
  if (role === ROLES.SM) {
    if (!reportsToUserId) {
      throw ApiError.badRequest('A Sales Manager must report to an RSH.', {
        field: 'reportsToUserId',
      });
    }
    if (excludeUserId && Number(reportsToUserId) === Number(excludeUserId)) {
      throw ApiError.badRequest('A Sales Manager cannot report to themselves.', {
        field: 'reportsToUserId',
      });
    }
    const manager = await db.queryOne(
      'SELECT id, role, is_active FROM users WHERE id = ?',
      [reportsToUserId]
    );
    if (!manager || manager.role !== ROLES.RSH) {
      throw ApiError.badRequest('Reports-to must be an RSH account.', {
        field: 'reportsToUserId',
      });
    }
    if (!manager.is_active) {
      throw ApiError.badRequest('That RSH is inactive. Choose an active RSH.', {
        field: 'reportsToUserId',
      });
    }
    return reportsToUserId;
  }
  if (reportsToUserId) {
    throw ApiError.badRequest('Only a Sales Manager can have a reports-to RSH.', {
      field: 'reportsToUserId',
    });
  }
  return null;
}

async function countReportingSms(rshUserId) {
  const row = await db.queryOne(
    "SELECT COUNT(*) AS total FROM users WHERE reports_to_user_id = ? AND role = 'SM'",
    [rshUserId]
  );
  return Number(row.total);
}

async function countOtherActiveSuperAdmins(excludeUserId) {
  const row = await db.queryOne(
    "SELECT COUNT(*) AS total FROM users WHERE role = 'SUPER_ADMIN' AND is_active = 1 AND id <> ?",
    [excludeUserId]
  );
  return Number(row.total);
}

async function countOpenWork(userId) {
  const row = await db.queryOne(
    `SELECT COUNT(*) AS total
       FROM complaints
      WHERE deleted_at IS NULL
        AND status IN (${OPEN_STATUSES.map(() => '?').join(', ')})
        AND created_by = ?`,
    [...OPEN_STATUSES, userId]
  );
  return Number(row.total);
}

/**
 * GET /api/users
 *
 * The people directory. Admins need it to delegate work and to see who can
 * actually receive a push notification.
 */
router.get(
  '/',
  requireAdmin,
  validate({
    query: {
      includeInactive: V.bool({ default: false }),
      role: V.enum(ROLE_VALUES, { label: 'Role' }),
      departmentId: V.id({ label: 'Department' }),
      search: V.string({ max: 80 }),
    },
  }),
  asyncHandler(async (req, res) => {
    const { includeInactive, role, departmentId, search } = req.valid.query;

    const where = [];
    const params = [];

    if (!includeInactive) where.push('u.is_active = 1');
    if (role) {
      where.push('u.role = ?');
      params.push(role);
    }
    if (departmentId) {
      where.push('u.department_id = ?');
      params.push(departmentId);
    }
    if (search) {
      where.push('(u.full_name LIKE ? OR u.username LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    const rows = await db.query(
      `SELECT u.id, u.username, u.full_name, u.role, u.phone_e164, u.designation,
              u.department_id, u.reports_to_user_id, u.is_active, u.must_change_password,
              u.last_login_at, u.joined_at, u.created_at,
              d.name AS department_name,
              mgr.full_name AS reports_to_name,
              (SELECT COUNT(*) FROM push_subscriptions p WHERE p.user_id = u.id) AS device_count,
              (SELECT COUNT(*) FROM complaints t
                WHERE t.deleted_at IS NULL
                  AND t.status IN ('AWAITING_MATERIAL','MATERIAL_RECEIVED','AWAITING_OBSERVATIONS','OBSERVATIONS','SOLUTION','AWAITING_BO_RSH_CONFIRM','AWAITING_CLOSURE')
                  AND t.created_by = u.id) AS open_task_count
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         LEFT JOIN users mgr ON mgr.id = u.reports_to_user_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY u.is_active DESC, u.full_name ASC`,
      params
    );

    res.json({
      users: rows.map((row) => ({
        ...presenters.publicUser(row, { includeContact: true }),
        // Whether this person can be reached by push, i.e. has installed the
        // app and allowed notifications on at least one device.
        deviceCount: Number(row.device_count),
        pushEnabled: Number(row.device_count) > 0,
        openTaskCount: Number(row.open_task_count),
      })),
    });
  })
);

/**
 * GET /api/users/:id
 */
router.get(
  '/:id',
  requireAdmin,
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const row = await loadUser(req.valid.params.id);
    res.json({ user: presenters.publicUser(row, { includeContact: true }) });
  })
);

/**
 * POST /api/users
 *
 * Creates an account and returns a join link plus a 6-digit setup code. The
 * person sets their own password; an administrator never sees one.
 */
router.post(
  '/',
  requireSuperAdmin,
  validate({
    body: {
      username: V.string({
        required: true,
        min: 3,
        max: 50,
        lowercase: true,
        pattern: USERNAME_PATTERN,
        patternMessage:
          'Usernames can only contain lowercase letters, numbers, dots, dashes and underscores.',
        label: 'Username',
      }),
      fullName: V.string({ required: true, min: 2, max: 120, label: 'Full name' }),
      role: V.enum(ROLE_VALUES, { default: ROLES.RSH, label: 'Role' }),
      phone: V.phone({ label: 'Mobile number' }),
      designation: V.string({ max: 100 }),
      departmentId: V.id({ label: 'Department' }),
      reportsToUserId: V.id({ label: 'Reports to RSH' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const { username, fullName, role, phone, designation, departmentId, reportsToUserId } =
      req.valid.body;

    const existing = await db.queryOne('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) {
      throw ApiError.conflict('That username is already taken.', { field: 'username' });
    }

    if (departmentId) {
      const department = await db.queryOne('SELECT id FROM departments WHERE id = ?', [departmentId]);
      if (!department) throw ApiError.badRequest('That department does not exist.', { field: 'departmentId' });
    }

    const resolvedReportsTo = await assertValidReportsTo(role, reportsToUserId || null);

    // A hash of a value nobody is told, so the password column is never empty.
    // Login is blocked until they complete the join, regardless.
    const passwordHash = await passwords.hashPassword(passwords.generateTemporaryPassword());

    const id = await db.insert(
      `INSERT INTO users
         (username, full_name, password_hash, role, phone_e164, designation, department_id,
          reports_to_user_id, must_change_password, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`,
      [username, fullName, passwordHash, role, phone, designation, departmentId, resolvedReportsTo]
    );

    const invite = await invites.issue(id, req.user.id);

    logger.info('User created', { by: req.user.id, userId: id, username, role });

    const row = await loadUser(id);

    res.status(201).json({
      user: presenters.publicUser(row, { includeContact: true }),
      invite,
    });
  })
);

/**
 * PATCH /api/users/:id
 */
router.patch(
  '/:id',
  requireSuperAdmin,
  validate({
    params: { id: V.id({ required: true }) },
    body: {
      fullName: V.string({ min: 2, max: 120, label: 'Full name' }),
      role: V.enum(ROLE_VALUES, { label: 'Role' }),
      phone: V.phone({ label: 'Mobile number' }),
      designation: V.string({ max: 100 }),
      departmentId: V.id({ label: 'Department' }),
      clearDepartment: V.bool({ default: false }),
      clearPhone: V.bool({ default: false }),
      reportsToUserId: V.id({ label: 'Reports to RSH' }),
      clearReportsTo: V.bool({ default: false }),
    },
  }),
  asyncHandler(async (req, res) => {
    const id = req.valid.params.id;
    const body = req.valid.body;
    const target = await loadUser(id);

    if (body.role && body.role !== target.role && target.role === ROLES.SUPER_ADMIN) {
      const others = await countOtherActiveSuperAdmins(id);
      if (others === 0) {
        throw ApiError.conflict(
          'This is the only active super administrator. Promote somebody else first.'
        );
      }
    }

    const nextRole = body.role || target.role;
    if (body.role && body.role !== target.role && target.role === ROLES.RSH) {
      const sms = await countReportingSms(id);
      if (sms > 0) {
        throw ApiError.conflict(
          `Reassign ${sms} Sales Manager(s) who report to this RSH before changing their role.`
        );
      }
    }

    const reportsToTouched =
      body.clearReportsTo ||
      body.reportsToUserId !== undefined ||
      (body.role && body.role !== target.role);
    let nextReportsTo = target.reports_to_user_id || null;
    if (reportsToTouched) {
      if (nextRole !== ROLES.SM || body.clearReportsTo) {
        nextReportsTo = null;
      } else if (body.reportsToUserId !== undefined) {
        nextReportsTo = body.reportsToUserId;
      }
      nextReportsTo = await assertValidReportsTo(nextRole, nextReportsTo, id);
    }

    const updates = [];
    const params = [];

    if (body.fullName) {
      updates.push('full_name = ?');
      params.push(body.fullName);
    }
    if (body.role) {
      updates.push('role = ?');
      params.push(body.role);
    }
    if (body.clearPhone) {
      updates.push('phone_e164 = NULL');
    } else if (body.phone) {
      updates.push('phone_e164 = ?');
      params.push(body.phone);
    }
    if (body.designation !== null && body.designation !== undefined) {
      updates.push('designation = ?');
      params.push(body.designation);
    }
    if (body.clearDepartment) {
      updates.push('department_id = NULL');
    } else if (body.departmentId) {
      updates.push('department_id = ?');
      params.push(body.departmentId);
    }
    if (reportsToTouched) {
      updates.push('reports_to_user_id = ?');
      params.push(nextReportsTo);
    }

    // A role change must invalidate tokens, otherwise a demoted admin keeps
    // admin rights until their 30-day token happens to expire.
    if (body.role && body.role !== target.role) {
      updates.push('token_version = token_version + 1');
    }

    if (updates.length === 0) {
      return res.json({ user: presenters.publicUser(target, { includeContact: true }) });
    }

    params.push(id);
    await db.execute(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    logger.info('User updated', { by: req.user.id, userId: id, fields: Object.keys(body) });

    const row = await loadUser(id);
    res.json({ user: presenters.publicUser(row, { includeContact: true }) });
  })
);

/**
 * DELETE /api/users/:id
 *
 * Permanently removes the account. Open work must be finished or reassigned
 * first; closed tasks stay in history under the acting administrator (if they
 * created them) or the original creator (if they were the delegate).
 */
router.delete(
  '/:id',
  requireSuperAdmin,
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const id = req.valid.params.id;
    const actorId = req.user.id;
    const target = await loadUser(id);

    if (id === actorId) {
      throw ApiError.badRequest('You cannot delete your own account.');
    }

    if (target.role === ROLES.SUPER_ADMIN) {
      const others = await countOtherActiveSuperAdmins(id);
      if (others === 0) {
        throw ApiError.conflict(
          'This is the only active super administrator. Promote somebody else first.'
        );
      }
    }

    if (target.role === ROLES.RSH) {
      const sms = await countReportingSms(id);
      if (sms > 0) {
        throw ApiError.conflict(
          `Reassign ${sms} Sales Manager(s) who report to this RSH before deleting the account.`
        );
      }
    }

    const openWork = await countOpenWork(id);
    if (openWork > 0) {
      throw ApiError.conflict(
        `They still have ${openWork} open complaint(s). Close or reassign that work first, then delete the account.`
      );
    }

    await db.transaction(async (tx) => {
      await tx.execute('UPDATE complaint_attachments SET uploaded_by = ? WHERE uploaded_by = ?', [
        actorId,
        id,
      ]);
      await tx.execute('UPDATE complaints SET created_by = ? WHERE created_by = ?', [actorId, id]);
      await tx.execute('DELETE FROM users WHERE id = ?', [id]);
    });

    logger.info('User deleted', { by: actorId, userId: id, username: target.username });
    res.status(204).end();
  })
);

/**
 * POST /api/users/:id/reset-password
 *
 * Does not set a password. Issues a new join link and code, signs them out
 * everywhere, and blocks login until they pick a password on /join.
 */
router.post(
  '/:id/reset-password',
  requireSuperAdmin,
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const id = req.valid.params.id;
    if (id === req.user.id) {
      throw ApiError.badRequest(
        'Use Change password on your account screen. A new join code would lock you out of this session.'
      );
    }
    await loadUser(id);

    await db.execute(
      `UPDATE users
          SET joined_at = NULL,
              must_change_password = 0,
              failed_login_attempts = 0,
              locked_until = NULL,
              token_version = token_version + 1
        WHERE id = ?`,
      [id]
    );
    await db.execute('DELETE FROM push_subscriptions WHERE user_id = ?', [id]);

    const invite = await invites.issue(id, req.user.id);

    logger.info('Join code reissued', { by: req.user.id, userId: id });

    res.json({ invite });
  })
);

/**
 * POST /api/users/:id/status
 *
 * Deactivating signs the person out everywhere. Their complaint history is untouched.
 */
router.post(
  '/:id/status',
  requireSuperAdmin,
  validate({
    params: { id: V.id({ required: true }) },
    body: { isActive: V.bool({ required: true, label: 'Status' }) },
  }),
  asyncHandler(async (req, res) => {
    const id = req.valid.params.id;
    const { isActive } = req.valid.body;
    const target = await loadUser(id);

    if (!isActive && id === req.user.id) {
      throw ApiError.badRequest('You cannot deactivate your own account.');
    }

    if (!isActive && target.role === ROLES.SUPER_ADMIN) {
      const others = await countOtherActiveSuperAdmins(id);
      if (others === 0) {
        throw ApiError.conflict(
          'This is the only active super administrator. Promote somebody else first.'
        );
      }
    }

    if (!isActive && target.role === ROLES.RSH) {
      const sms = await countReportingSms(id);
      if (sms > 0) {
        throw ApiError.conflict(
          `Reassign ${sms} Sales Manager(s) who report to this RSH before deactivating.`
        );
      }
    }

    await db.execute(
      `UPDATE users
          SET is_active = ?,
              token_version = token_version + 1,
              failed_login_attempts = 0,
              locked_until = NULL
        WHERE id = ?`,
      [isActive ? 1 : 0, id]
    );

    if (!isActive) {
      await db.execute('DELETE FROM push_subscriptions WHERE user_id = ?', [id]);
    }

    logger.info('User status changed', { by: req.user.id, userId: id, isActive });

    const openTasks = await db.queryOne(
      `SELECT COUNT(*) AS total
         FROM complaints
        WHERE created_by = ?
          AND deleted_at IS NULL
          AND status <> 'CLOSED'`,
      [id]
    );

    const row = await loadUser(id);
    res.json({
      user: presenters.publicUser(row, { includeContact: true }),
      // The UI warns the admin so somebody's open work is not left orphaned.
      openTaskCount: Number(openTasks.total),
    });
  })
);

/**
 * POST /api/users/:id/unlock
 */
router.post(
  '/:id/unlock',
  requireSuperAdmin,
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const id = req.valid.params.id;
    await loadUser(id);
    await db.execute(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?',
      [id]
    );
    res.status(204).end();
  })
);

module.exports = router;
