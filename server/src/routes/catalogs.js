'use strict';

const express = require('express');
const multer = require('multer');
const db = require('../db/pool');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { requireAdmin } = require('../middleware/auth');
const productCatalog = require('../services/productCatalog');
const dealerCatalog = require('../services/dealerCatalog');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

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
  dealers: {
    table: 'dealers',
    columns: ['name', 'state', 'station', 'rsh', 'sm_name'],
    order: 'sort_order ASC, name ASC, station ASC',
  },
};

function shape(kind, row, sizeIds) {
  if (kind === 'products') {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      sortOrder: Number(row.sort_order),
      isActive: Boolean(row.is_active),
      sizeIds: sizeIds || [],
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
  if (kind === 'dealers') {
    return {
      id: row.id,
      name: row.name,
      state: row.state || '',
      station: row.station || '',
      rsh: row.rsh || '',
      smName: row.sm_name || '',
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

async function loadProductSizeMap(productIds) {
  const map = new Map();
  if (!productIds.length) return map;
  const placeholders = productIds.map(() => '?').join(',');
  const rows = await db.query(
    `SELECT product_id, size_id
       FROM product_sizes
      WHERE product_id IN (${placeholders})
      ORDER BY sort_order ASC, size_id ASC`,
    productIds
  );
  for (const row of rows) {
    if (!map.has(row.product_id)) map.set(row.product_id, []);
    map.get(row.product_id).push(Number(row.size_id));
  }
  return map;
}

router.post(
  '/products/import-bundled',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const catalog = productCatalog.loadBundledCatalog();
    const summary = await productCatalog.importCatalog(catalog, { deactivateMissing: true });
    res.json({ ok: true, summary, source: catalog.source || 'product-catalog.json' });
  })
);

router.post(
  '/products/import-excel',
  requireAdmin,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file?.buffer?.length) {
      throw ApiError.badRequest('Upload an .xlsx product list.', { field: 'file' });
    }
    const name = (req.file.originalname || '').toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.xls')) {
      throw ApiError.badRequest('File must be an Excel workbook (.xlsx).', { field: 'file' });
    }
    const catalog = productCatalog.parseExcelBuffer(req.file.buffer);
    const summary = await productCatalog.importCatalog(catalog, { deactivateMissing: true });
    res.status(201).json({ ok: true, summary, source: req.file.originalname });
  })
);

router.post(
  '/dealers/import-bundled',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const catalog = dealerCatalog.loadBundledCatalog();
    const summary = await dealerCatalog.importCatalog(catalog, { deactivateMissing: true });
    res.json({ ok: true, summary, source: catalog.source || 'dealer-catalog.json' });
  })
);

router.post(
  '/dealers/import-excel',
  requireAdmin,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file?.buffer?.length) {
      throw ApiError.badRequest('Upload an .xlsx dealer list.', { field: 'file' });
    }
    const name = (req.file.originalname || '').toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.xls')) {
      throw ApiError.badRequest('File must be an Excel workbook (.xlsx).', { field: 'file' });
    }
    const catalog = dealerCatalog.parseExcelBuffer(req.file.buffer);
    const summary = await dealerCatalog.importCatalog(catalog, { deactivateMissing: true });
    res.status(201).json({ ok: true, summary, source: req.file.originalname });
  })
);

router.get(
  '/:kind',
  validate({
    params: { kind: V.enum(['PRODUCTS', 'SIZES', 'COMPLAINT-TYPES', 'DEALERS'], { required: true }) },
    query: {
      includeInactive: V.bool({ default: false }),
      productId: V.id({ label: 'Product' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const kind = req.valid.params.kind.toLowerCase();
    const spec = TABLES[kind];
    const includeInactive = req.valid.query.includeInactive;
    const productId = req.valid.query.productId;

    if (kind === 'sizes' && productId) {
      const product = await db.queryOne('SELECT id, is_active FROM products WHERE id = ?', [productId]);
      if (!product || (!includeInactive && !product.is_active)) {
        throw ApiError.badRequest('Product is not in the catalog.', { field: 'productId' });
      }
      const rows = await db.query(
        `SELECT s.*
           FROM sizes s
           INNER JOIN product_sizes ps ON ps.size_id = s.id
          WHERE ps.product_id = ?
            ${includeInactive ? '' : 'AND s.is_active = 1'}
          ORDER BY ps.sort_order ASC, s.sort_order ASC, s.label ASC`,
        [productId]
      );
      res.json({ items: rows.map((row) => shape(kind, row)) });
      return;
    }

    const where = includeInactive ? '' : 'WHERE is_active = 1';
    const rows = await db.query(`SELECT * FROM ${spec.table} ${where} ORDER BY ${spec.order}`);

    if (kind === 'products') {
      const sizeMap = await loadProductSizeMap(rows.map((row) => row.id));
      res.json({ items: rows.map((row) => shape(kind, row, sizeMap.get(row.id) || [])) });
      return;
    }

    res.json({ items: rows.map((row) => shape(kind, row)) });
  })
);

router.post(
  '/:kind',
  requireAdmin,
  validate({
    params: { kind: V.enum(['PRODUCTS', 'SIZES', 'COMPLAINT-TYPES', 'DEALERS'], { required: true }) },
    body: {
      code: V.string({ max: 40, label: 'Code' }),
      name: V.string({ max: 255, label: 'Name' }),
      label: V.string({ max: 40, label: 'Size' }),
      state: V.string({ max: 80, label: 'State' }),
      station: V.string({ max: 80, label: 'Station' }),
      rsh: V.string({ max: 80, label: 'RSH' }),
      smName: V.string({ max: 80, label: 'SM name' }),
      sortOrder: V.int({ default: 0, min: 0, max: 100000, label: 'Sort order' }),
      sizeIds: V.array({ max: 200 }),
    },
  }),
  asyncHandler(async (req, res) => {
    const kind = req.valid.params.kind.toLowerCase();
    const body = req.valid.body;

    if (kind === 'products') {
      if (!body.code || !body.name) {
        throw ApiError.badRequest('Product code and name are required.', {
          field: body.code ? 'name' : 'code',
        });
      }
      const id = await db.insert('INSERT INTO products (code, name, sort_order) VALUES (?, ?, ?)', [
        body.code.toUpperCase(),
        body.name,
        body.sortOrder,
      ]);
      if (Array.isArray(body.sizeIds) && body.sizeIds.length) {
        let sort = 0;
        for (const sizeId of body.sizeIds) {
          const n = Number(sizeId);
          if (!Number.isInteger(n) || n <= 0) continue;
          sort += 10;
          await db.execute(
            'INSERT IGNORE INTO product_sizes (product_id, size_id, sort_order) VALUES (?, ?, ?)',
            [id, n, sort]
          );
        }
      }
      const row = await db.queryOne('SELECT * FROM products WHERE id = ?', [id]);
      const sizeMap = await loadProductSizeMap([id]);
      res.status(201).json({ item: shape(kind, row, sizeMap.get(id) || []) });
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

    if (kind === 'dealers') {
      if (!body.name) throw ApiError.badRequest('Dealer name is required.', { field: 'name' });
      const dealer = {
        name: body.name,
        state: body.state || '',
        station: body.station || '',
        rsh: body.rsh || '',
        smName: body.smName || '',
        sortOrder: body.sortOrder,
      };
      const matchKey = dealerCatalog.buildMatchKey(dealer);
      const id = await db.insert(
        `INSERT INTO dealers (match_key, name, state, station, rsh, sm_name, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [matchKey, dealer.name, dealer.state, dealer.station, dealer.rsh, dealer.smName, dealer.sortOrder]
      );
      const row = await db.queryOne('SELECT * FROM dealers WHERE id = ?', [id]);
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
      kind: V.enum(['PRODUCTS', 'SIZES', 'COMPLAINT-TYPES', 'DEALERS'], { required: true }),
      id: V.id({ required: true }),
    },
    body: {
      code: V.string({ max: 40, label: 'Code' }),
      name: V.string({ max: 255, label: 'Name' }),
      label: V.string({ max: 40, label: 'Size' }),
      state: V.string({ max: 80, label: 'State' }),
      station: V.string({ max: 80, label: 'Station' }),
      rsh: V.string({ max: 80, label: 'RSH' }),
      smName: V.string({ max: 80, label: 'SM name' }),
      sortOrder: V.int({ min: 0, max: 100000, label: 'Sort order' }),
      isActive: V.bool({ label: 'Active' }),
      sizeIds: V.array({ max: 200 }),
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
    if ((kind === 'products' || kind === 'complaint-types' || kind === 'dealers') && body.name) {
      updates.push('name = ?');
      params.push(body.name);
    }
    if (kind === 'sizes' && body.label) {
      updates.push('label = ?');
      params.push(body.label);
    }
    if (kind === 'dealers') {
      if (body.state !== null && body.state !== undefined) {
        updates.push('state = ?');
        params.push(body.state);
      }
      if (body.station !== null && body.station !== undefined) {
        updates.push('station = ?');
        params.push(body.station);
      }
      if (body.rsh !== null && body.rsh !== undefined) {
        updates.push('rsh = ?');
        params.push(body.rsh);
      }
      if (body.smName !== null && body.smName !== undefined) {
        updates.push('sm_name = ?');
        params.push(body.smName);
      }
    }
    if (body.sortOrder !== null && body.sortOrder !== undefined) {
      updates.push('sort_order = ?');
      params.push(body.sortOrder);
    }
    if (body.isActive !== null && body.isActive !== undefined) {
      updates.push('is_active = ?');
      params.push(body.isActive ? 1 : 0);
    }

    if (updates.length) {
      await db.execute(`UPDATE ${spec.table} SET ${updates.join(', ')} WHERE id = ?`, [...params, id]);
    }

    if (kind === 'dealers') {
      const rowAfter = await db.queryOne('SELECT * FROM dealers WHERE id = ?', [id]);
      const matchKey = dealerCatalog.buildMatchKey({
        name: rowAfter.name,
        state: rowAfter.state,
        station: rowAfter.station,
        smName: rowAfter.sm_name,
      });
      if (matchKey !== rowAfter.match_key) {
        await db.execute('UPDATE dealers SET match_key = ? WHERE id = ?', [matchKey, id]);
      }
    }

    if (kind === 'products' && Array.isArray(body.sizeIds)) {
      await db.execute('DELETE FROM product_sizes WHERE product_id = ?', [id]);
      let sort = 0;
      for (const sizeId of body.sizeIds) {
        const n = Number(sizeId);
        if (!Number.isInteger(n) || n <= 0) continue;
        sort += 10;
        await db.execute(
          'INSERT INTO product_sizes (product_id, size_id, sort_order) VALUES (?, ?, ?)',
          [id, n, sort]
        );
      }
    }

    const row = await db.queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, [id]);
    if (kind === 'products') {
      const sizeMap = await loadProductSizeMap([id]);
      res.json({ item: shape(kind, row, sizeMap.get(id) || []) });
      return;
    }
    res.json({ item: shape(kind, row) });
  })
);

module.exports = router;
