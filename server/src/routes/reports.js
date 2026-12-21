'use strict';

const express = require('express');
const db = require('../db/pool');
const { asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { requireAdmin } = require('../middleware/auth');
const dates = require('../utils/dates');
const workflow = require('../services/complaintWorkflow');

const router = express.Router();

const STATUS_VALUES = Object.keys(workflow.STATUS);
const STATUS_LABELS = {
  AWAITING_MATERIAL: 'Awaiting material',
  MATERIAL_RECEIVED: 'Material received',
  AWAITING_OBSERVATIONS: 'Awaiting observations',
  OBSERVATIONS: 'Awaiting solution',
  SOLUTION: 'Solution recorded',
  AWAITING_BO_RSH_CONFIRM: 'Awaiting confirmation',
  AWAITING_CLOSURE: 'Awaiting closure',
  CLOSED: 'Closed',
};

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

function toCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) lines.push(row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function buildFilters(query) {
  const where = [];
  const params = [];
  if (query.from) {
    where.push('created_at >= ?');
    params.push(`${query.from} 00:00:00`);
  }
  if (query.to) {
    where.push('created_at <= ?');
    params.push(`${query.to} 23:59:59`);
  }
  if (query.status && query.status.length) {
    where.push(`status IN (${query.status.map(() => '?').join(', ')})`);
    params.push(...query.status);
  }
  if (query.productId) {
    where.push('product_id = ?');
    params.push(query.productId);
  }
  if (query.sizeId) {
    where.push('size_id = ?');
    params.push(query.sizeId);
  }
  if (query.complaintTypeId) {
    where.push('complaint_type_id = ?');
    params.push(query.complaintTypeId);
  }
  if (query.createdBy) {
    where.push('created_by = ?');
    params.push(query.createdBy);
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

router.use(requireAdmin);

const reportQuerySchema = {
  from: V.date(),
  to: V.date(),
  status: V.list(V.enum(STATUS_VALUES), { max: 8 }),
  productId: V.id(),
  sizeId: V.id(),
  complaintTypeId: V.id(),
  createdBy: V.id(),
};

router.get(
  '/complaints',
  validate({ query: { ...reportQuerySchema, limit: V.int({ min: 1, max: 5000, default: 1000 }) } }),
  asyncHandler(async (req, res) => {
    const { whereSql, params } = buildFilters(req.valid.query);
    const rows = await db.query(
      `SELECT id, reference_number, display_title, status, dealer_name, customer_name, city,
              product_code, product_name, size_label, complaint_type_name,
              created_by_name, cost_amount, days_open, sending_material,
              created_at, closed_at, closed_by_name
         FROM v_complaints
         ${whereSql}
        ORDER BY created_at DESC
        LIMIT ${req.valid.query.limit}`,
      params
    );

    res.json({
      generatedAt: new Date().toISOString(),
      count: rows.length,
      rows: rows.map((row) => ({
        id: row.id,
        referenceNumber: row.reference_number || null,
        title: row.display_title,
        status: row.status,
        statusLabel: STATUS_LABELS[row.status] || row.status,
        dealerName: row.dealer_name,
        customerName: row.customer_name || '',
        city: row.city || '',
        productCode: row.product_code,
        productName: row.product_name,
        size: row.size_label,
        complaintType: row.complaint_type_name,
        createdBy: row.created_by_name,
        sendingMaterial: Boolean(row.sending_material),
        costAmount: row.cost_amount === null ? null : Number(row.cost_amount),
        daysOpen: Number(row.days_open || 0),
        createdAt: row.created_at,
        closedAt: row.closed_at,
        closedBy: row.closed_by_name || '',
      })),
    });
  })
);

router.get(
  '/complaints.csv',
  validate({ query: reportQuerySchema }),
  asyncHandler(async (req, res) => {
    const { whereSql, params } = buildFilters(req.valid.query);
    const rows = await db.query(
      `SELECT id, reference_number, display_title, status, dealer_name, customer_name, city,
              product_code, size_label, complaint_type_name, created_by_name,
              cost_amount, days_open, sending_material, created_at, closed_at
         FROM v_complaints
         ${whereSql}
        ORDER BY created_at DESC
        LIMIT 20000`,
      params
    );

    const csv = toCsv(
      [
        'ID',
        'Reference',
        'Complaint',
        'Status',
        'Dealer',
        'Customer',
        'City',
        'Product',
        'Size',
        'Type',
        'Raised by',
        'Sending material',
        'Cost',
        'Days open',
        'Created on',
        'Closed on',
      ],
      rows.map((row) => [
        row.id,
        row.reference_number || '',
        row.display_title,
        STATUS_LABELS[row.status] || row.status,
        row.dealer_name,
        row.customer_name || '',
        row.city || '',
        row.product_code,
        row.size_label,
        row.complaint_type_name,
        row.created_by_name,
        row.sending_material ? 'Yes' : 'No',
        row.cost_amount || '',
        row.days_open || 0,
        row.created_at ? new Date(row.created_at).toISOString() : '',
        row.closed_at ? new Date(row.closed_at).toISOString() : '',
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="kartar-complaints-${dates.todayLocal()}.csv"`
    );
    res.send(csv);
  })
);

router.get(
  '/product-analysis',
  validate({ query: { from: V.date(), to: V.date() } }),
  asyncHandler(async (req, res) => {
    const { whereSql, params } = buildFilters(req.valid.query);

    const byProduct = await db.query(
      `SELECT product_id, product_code, product_name, size_label, complaint_type_name,
              COUNT(*) AS total,
              SUM(status = 'CLOSED') AS closed,
              SUM(cost_amount) AS cost_total,
              AVG(days_open) AS avg_days_open
         FROM v_complaints
         ${whereSql}
        GROUP BY product_id, product_code, product_name, size_label, complaint_type_name
        ORDER BY total DESC, cost_total DESC`,
      params
    );

    res.json({
      generatedAt: new Date().toISOString(),
      range: { from: req.valid.query.from || null, to: req.valid.query.to || null },
      rows: byProduct.map((row) => ({
        productId: row.product_id,
        productCode: row.product_code,
        productName: row.product_name,
        size: row.size_label,
        complaintType: row.complaint_type_name,
        total: Number(row.total),
        closed: Number(row.closed || 0),
        costTotal: Number(row.cost_total || 0),
        avgDaysOpen: row.avg_days_open === null ? null : Math.round(Number(row.avg_days_open) * 10) / 10,
      })),
    });
  })
);

module.exports = router;
