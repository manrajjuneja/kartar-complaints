'use strict';

const express = require('express');
const db = require('../db/pool');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/departments
 */
router.get(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const rows = await db.query(
      `SELECT d.id, d.name,
              (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.is_active = 1) AS member_count
         FROM departments d
        ORDER BY d.name ASC`
    );
    res.json({
      departments: rows.map((row) => ({
        id: row.id,
        name: row.name,
        memberCount: Number(row.member_count),
      })),
    });
  })
);

/**
 * POST /api/departments
 */
router.post(
  '/',
  requireSuperAdmin,
  validate({ body: { name: V.string({ required: true, min: 2, max: 100, label: 'Department name' }) } }),
  asyncHandler(async (req, res) => {
    const { name } = req.valid.body;
    const existing = await db.queryOne('SELECT id FROM departments WHERE name = ?', [name]);
    if (existing) throw ApiError.conflict('A department with that name already exists.');

    const id = await db.insert('INSERT INTO departments (name) VALUES (?)', [name]);
    res.status(201).json({ department: { id, name, memberCount: 0 } });
  })
);

/**
 * PATCH /api/departments/:id
 */
router.patch(
  '/:id',
  requireSuperAdmin,
  validate({
    params: { id: V.id({ required: true }) },
    body: { name: V.string({ required: true, min: 2, max: 100, label: 'Department name' }) },
  }),
  asyncHandler(async (req, res) => {
    const { id } = req.valid.params;
    const { name } = req.valid.body;

    const department = await db.queryOne('SELECT id FROM departments WHERE id = ?', [id]);
    if (!department) throw ApiError.notFound('That department does not exist.');

    const clash = await db.queryOne('SELECT id FROM departments WHERE name = ? AND id <> ?', [name, id]);
    if (clash) throw ApiError.conflict('A department with that name already exists.');

    await db.execute('UPDATE departments SET name = ? WHERE id = ?', [name, id]);
    res.json({ department: { id, name } });
  })
);

/**
 * DELETE /api/departments/:id
 *
 * People keep working; the foreign key simply sets their department to none.
 */
router.delete(
  '/:id',
  requireSuperAdmin,
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const { id } = req.valid.params;
    const department = await db.queryOne('SELECT id FROM departments WHERE id = ?', [id]);
    if (!department) throw ApiError.notFound('That department does not exist.');

    await db.execute('DELETE FROM departments WHERE id = ?', [id]);
    res.status(204).end();
  })
);

module.exports = router;
