'use strict';

const express = require('express');
const db = require('../db/pool');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

const TABLES = {
  products: {
    table: 'products',
    columns: ['code', 'name'],
    order: 'sort_order ASC, code ASC',
  },
  sizes: {
    table: 'sizes',
    columns: ['label'],
    order: 'sort_order ASC, label ASC',
  },
  'complaint-types': {
    table: 'complaint_types',
    columns: ['name'],
    order: 'sort_order ASC, name ASC',
  },
};

function shape(kind, row) {
  if (kind === 'products') {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      sortOrder: Number(row.sort_order),
      isActive: Boolean(row.is_active),
    };
  }
  if (kind === 'sizes') {
    return {
      id: row.id,
      label: row.label,
      sortOrder: Number(row.sort_order),
      isActive: Boolean(row.is_active),
    };
  }
  return {
    id: row.id,
    name: row.name,
    sortOrder: Number(row.sort_order),
    isActive: Boolean(row.is_active),
  };
}

router.get(
  '/:kind',
  validate({
    params: { kind: V.enum(['PRODUCTS', 'SIZES', 'COMPLAINT-TYPES'], { required: true }) },
    query: { includeInactive: V.bool({ default: false }) },
  }),
  asyncHandler(async (req, res) => {
    const kind = req.valid.params.kind.toLowerCase();
    const spec = TABLES[kind];
    const where = req.valid.query.includeInactive ? '' : 'WHERE is_active = 1';
    const rows = await db.query(`SELECT * FROM ${spec.table} ${where} ORDER BY ${spec.order}`);
    res.json({ items: rows.map((row) => shape(kind, row)) });
  })
);

router.post(
  '/:kind',
  requireAdmin,
  validate({
    params: { kind: V.enum(['PRODUCTS', 'SIZES', 'COMPLAINT-TYPES'], { required: true }) },
    body: {
      code: V.string({ max: 40, label: 'Code' }),
      name: V.string({ max: 160, label: 'Name' }),
      label: V.string({ max: 40, label: 'Size' }),
      sortOrder: V.int({ default: 0, min: 0, max: 100000, label: 'Sort order' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const kind = req.valid.params.kind.toLowerCase();
    const spec = TABLES[kind];
    const body = req.valid.body;

    if (kind === 'products') {
      if (!body.code || !body.name) {
        throw ApiError.badRequest('Product code and name are required.', { field: body.code ? 'name' : 'code' });
      }
      const id = await db.insert(
        'INSERT INTO products (code, name, sort_order) VALUES (?, ?, ?)',
        [body.code.toUpperCase(), body.name, body.sortOrder]
      );
      const row = await db.queryOne('SELECT * FROM products WHERE id = ?', [id]);
      res.status(201).json({ item: shape(kind, row) });
      return;
    }

    if (kind === 'sizes') {
      if (!body.label) throw ApiError.badRequest('Size label is required.', { field: 'label' });
      const id = await db.insert('INSERT INTO sizes (label, sort_order) VALUES (?, ?)', [
        body.label,
        body.sortOrder,
      ]);
      const row = await db.queryOne('SELECT * FROM sizes WHERE id = ?', [id]);
      res.status(201).json({ item: shape(kind, row) });
      return;
    }

    if (!body.name) throw ApiError.badRequest('Name is required.', { field: 'name' });
    const id = await db.insert('INSERT INTO complaint_types (name, sort_order) VALUES (?, ?)', [
      body.name,
      body.sortOrder,
    ]);
    const row = await db.queryOne('SELECT * FROM complaint_types WHERE id = ?', [id]);
    res.status(201).json({ item: shape(kind, row) });
  })
);

router.patch(
  '/:kind/:id',
  requireAdmin,
  validate({
    params: {
      kind: V.enum(['PRODUCTS', 'SIZES', 'COMPLAINT-TYPES'], { required: true }),
      id: V.id({ required: true }),
    },
    body: {
      code: V.string({ max: 40, label: 'Code' }),
      name: V.string({ max: 160, label: 'Name' }),
      label: V.string({ max: 40, label: 'Size' }),
      sortOrder: V.int({ min: 0, max: 100000, label: 'Sort order' }),
      isActive: V.bool({ label: 'Active' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const kind = req.valid.params.kind.toLowerCase();
    const spec = TABLES[kind];
    const id = req.valid.params.id;
    const existing = await db.queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, [id]);
    if (!existing) throw ApiError.notFound('That catalog item does not exist.');

    const updates = [];
    const params = [];
    const body = req.valid.body;

    if (kind === 'products' && body.code) {
      updates.push('code = ?');
      params.push(body.code.toUpperCase());
    }
    if ((kind === 'products' || kind === 'complaint-types') && body.name) {
      updates.push('name = ?');
      params.push(body.name);
    }
    if (kind === 'sizes' && body.label) {
      updates.push('label = ?');
      params.push(body.label);
    }
    if (body.sortOrder !== null && body.sortOrder !== undefined) {
      updates.push('sort_order = ?');
      params.push(body.sortOrder);
    }
    if (body.isActive !== null && body.isActive !== undefined) {
      updates.push('is_active = ?');
      params.push(body.isActive ? 1 : 0);
    }
    if (!updates.length) {
      res.json({ item: shape(kind, existing) });
      return;
    }

    await db.execute(`UPDATE ${spec.table} SET ${updates.join(', ')} WHERE id = ?`, [...params, id]);
    const row = await db.queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, [id]);
    res.json({ item: shape(kind, row) });
  })
);

module.exports = router;
