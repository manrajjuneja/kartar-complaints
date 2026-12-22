'use strict';

const express = require('express');
const db = require('../db/pool');
const { asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { seesEverything, ROLES, rshTeamCreatedBySql } = require('../middleware/auth');
const workflow = require('../services/complaintWorkflow');
const presenters = require('../services/presenters');

const router = express.Router();

const STATUS_VALUES = Object.keys(workflow.STATUS);

const SORTS = {
  NEWEST: 'created_at DESC',
  OLDEST: 'created_at ASC',
  STATUS: 'status ASC, created_at DESC',
  OPEN_LONGEST: 'is_open DESC, days_open DESC, created_at DESC',
};

function withActions(user, row, lines) {
  return {
    ...presenters.complaint(row, lines ? { lines } : undefined),
    actions: workflow.availableActions(user, row),
  };
}

function productLineValidator(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw require('../middleware/errors').ApiError.badRequest('Each product must include code, size and type.', {
      field,
    });
  }
  return {
    productId: V.id({ required: true, label: 'Product' })(value.productId, `${field}.productId`),
    sizeId: V.id({ required: true, label: 'Size' })(value.sizeId, `${field}.sizeId`),
    complaintTypeId: V.id({ required: true, label: 'Complaint type' })(
      value.complaintTypeId,
      `${field}.complaintTypeId`
    ),
    quantity: V.int({ required: true, min: 1, max: 1000000, label: 'Quantity' })(
      value.quantity,
      `${field}.quantity`
    ),
  };
}

function visibilityWhere(user) {
  if (seesEverything(user)) return { sql: '', params: [] };
  if (user.role === ROLES.QC || user.role === ROLES.BACK_OFFICE) return { sql: '', params: [] };
  if (user.role === ROLES.RSH) {
    return { sql: rshTeamCreatedBySql(), params: [user.id, user.id] };
  }
  // SM (and any other field role): own complaints only.
  return { sql: 'created_by = ?', params: [user.id] };
}

router.get(
  '/',
  validate({
    query: {
      scope: V.enum(
        ['ALL', 'MINE', 'NEEDS_MY_ACTION', 'AWAITING_MATERIAL', 'AWAITING_CLOSURE'],
        { default: 'ALL' }
      ),
      status: V.list(V.enum(STATUS_VALUES), { max: 8 }),
      createdBy: V.id(),
      productId: V.id(),
      sizeId: V.id(),
      complaintTypeId: V.id(),
      openOnly: V.bool({ default: false }),
      search: V.string({ max: 100 }),
      createdFrom: V.date(),
      createdTo: V.date(),
      sort: V.enum(Object.keys(SORTS), { default: 'NEWEST' }),
      page: V.int({ min: 1, default: 1 }),
      pageSize: V.int({ min: 1, max: 200, default: 50 }),
    },
  }),
  asyncHandler(async (req, res) => {
    const q = req.valid.query;
    const user = req.user;
    const where = [];
    const params = [];

    const vis = visibilityWhere(user);
    if (vis.sql) {
      where.push(vis.sql);
      params.push(...vis.params);
    }

    if (q.scope === 'MINE') {
      where.push('created_by = ?');
      params.push(user.id);
    } else if (q.scope === 'AWAITING_MATERIAL') {
      where.push("status = 'AWAITING_MATERIAL'");
    } else if (q.scope === 'AWAITING_CLOSURE') {
      where.push("status = 'AWAITING_CLOSURE'");
    } else if (q.scope === 'NEEDS_MY_ACTION') {
      if (user.role === ROLES.SUPER_ADMIN) {
        where.push(
          `status IN ('AWAITING_MATERIAL','AWAITING_OBSERVATIONS','OBSERVATIONS','AWAITING_BO_RSH_CONFIRM','AWAITING_CLOSURE')`
        );
      } else if (user.role === ROLES.BACK_OFFICE) {
        where.push(
          `(status = 'AWAITING_MATERIAL' OR (status = 'AWAITING_BO_RSH_CONFIRM' AND bo_confirmed_at IS NULL))`
        );
      } else if (user.role === ROLES.QC) {
        where.push("status IN ('AWAITING_OBSERVATIONS','OBSERVATIONS')");
      } else if (user.role === ROLES.MANAGEMENT) {
        where.push("status = 'AWAITING_CLOSURE'");
      } else if (user.role === ROLES.RSH) {
        where.push(
          `status = 'AWAITING_BO_RSH_CONFIRM' AND rsh_confirmed_at IS NULL AND ${rshTeamCreatedBySql()}`
        );
        params.push(user.id, user.id);
      } else if (user.role === ROLES.SM) {
        // SM never dual-confirms; no "needs my action" for confirm.
        where.push('1=0');
      } else {
        where.push("status = 'AWAITING_BO_RSH_CONFIRM' AND created_by = ? AND rsh_confirmed_at IS NULL");
        params.push(user.id);
      }
    }

    if (q.status && q.status.length) {
      where.push(`status IN (${q.status.map(() => '?').join(', ')})`);
      params.push(...q.status);
    }
    if (q.createdBy) {
      where.push('created_by = ?');
      params.push(q.createdBy);
    }
    if (q.productId) {
      where.push(
        `(product_id = ? OR EXISTS (
            SELECT 1 FROM complaint_lines cl
             WHERE cl.complaint_id = v_complaints.id AND cl.product_id = ?
          ))`
      );
      params.push(q.productId, q.productId);
    }
    if (q.sizeId) {
      where.push(
        `(size_id = ? OR EXISTS (
            SELECT 1 FROM complaint_lines cl
             WHERE cl.complaint_id = v_complaints.id AND cl.size_id = ?
          ))`
      );
      params.push(q.sizeId, q.sizeId);
    }
    if (q.complaintTypeId) {
      where.push(
        `(complaint_type_id = ? OR EXISTS (
            SELECT 1 FROM complaint_lines cl
             WHERE cl.complaint_id = v_complaints.id AND cl.complaint_type_id = ?
          ))`
      );
      params.push(q.complaintTypeId, q.complaintTypeId);
    }
    if (q.openOnly) where.push('is_open = 1');
    if (q.search) {
      where.push(
        '(dealer_name LIKE ? OR customer_name LIKE ? OR display_title LIKE ? OR details LIKE ? OR reference_number LIKE ?)'
      );
      const like = `%${q.search}%`;
      params.push(like, like, like, like, like);
    }
    if (q.createdFrom) {
      where.push('created_at >= ?');
      params.push(`${q.createdFrom} 00:00:00`);
    }
    if (q.createdTo) {
      where.push('created_at <= ?');
      params.push(`${q.createdTo} 23:59:59`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderSql = SORTS[q.sort] || SORTS.NEWEST;
    const offset = (q.page - 1) * q.pageSize;

    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS total FROM v_complaints ${whereSql}`,
      params
    );
    const rows = await db.query(
      `SELECT * FROM v_complaints ${whereSql} ORDER BY ${orderSql} LIMIT ${q.pageSize} OFFSET ${offset}`,
      params
    );

    const total = Number(totalRow.total || 0);
    const linesByComplaint = await workflow.loadLinesForComplaints(rows.map((row) => row.id));
    res.json({
      complaints: rows.map((row) => withActions(user, row, linesByComplaint.get(row.id))),
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
    });
  })
);

router.get(
  '/:id',
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const complaint = await workflow.loadVisible(req.user, req.valid.params.id);
    const view = await workflow.loadView(complaint.id);
    const events = await db.query(
      `SELECT e.*, u.full_name AS actor_name
         FROM complaint_events e
         LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.complaint_id = ?
        ORDER BY e.created_at ASC, e.id ASC`,
      [complaint.id]
    );
    const attachments = await db.query(
      `SELECT a.*, u.full_name AS uploaded_by_name
         FROM complaint_attachments a
         LEFT JOIN users u ON u.id = a.uploaded_by
        WHERE a.complaint_id = ?
        ORDER BY a.created_at ASC`,
      [complaint.id]
    );

    const lines = await workflow.loadLines(complaint.id);
    res.json({
      complaint: withActions(req.user, { ...complaint, ...view }, lines),
      events: events.map(presenters.complaintEvent),
      attachments: attachments.map(presenters.attachment),
    });
  })
);

router.post(
  '/',
  validate({
    body: {
      sendingMaterial: V.bool({ required: true, label: 'Sending material' }),
      dealerName: V.string({ required: true, min: 2, max: 160, label: 'Dealer' }),
      customerName: V.string({ max: 160, label: 'Customer' }),
      customerPhone: V.phone({ label: 'Customer phone' }),
      originalInvoiceNumber: V.string({ max: 80, label: 'Original invoice number' }),
      city: V.string({ max: 120, label: 'City' }),
      products: V.array({ required: true, max: 20, item: productLineValidator, label: 'Products' }),
      details: V.string({ required: true, min: 5, max: 8000, label: 'Details' }),
      suggestedResolution: V.string({ max: 4000, label: 'Suggested resolution' }),
    },
  }),
  asyncHandler(async (req, res) => {
    const created = await workflow.createComplaint(req.user, req.valid.body);
    const view = await workflow.loadView(created.id);
    const lines = await workflow.loadLines(created.id);
    res.status(201).json({ complaint: withActions(req.user, view, lines) });
  })
);

router.patch(
  '/:id',
  validate({
    params: { id: V.id({ required: true }) },
    body: {
      dealerName: V.string({ min: 2, max: 160, label: 'Dealer' }),
      customerName: V.string({ max: 160, label: 'Customer' }),
      customerPhone: V.phone({ label: 'Customer phone' }),
      originalInvoiceNumber: V.string({ max: 80, label: 'Original invoice number' }),
      city: V.string({ max: 120, label: 'City' }),
      products: V.array({ max: 20, item: productLineValidator, label: 'Products' }),
      productId: V.id({ label: 'Product' }),
      sizeId: V.id({ label: 'Size' }),
      complaintTypeId: V.id({ label: 'Complaint type' }),
      details: V.string({ min: 5, max: 8000, label: 'Details' }),
      suggestedResolution: V.string({ max: 4000, label: 'Suggested resolution' }),
    },
  }),
  asyncHandler(async (req, res) => {
    await workflow.updateDetails(req.user, req.valid.params.id, req.valid.body);
    const view = await workflow.loadView(req.valid.params.id);
    const lines = await workflow.loadLines(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view, lines) });
  })
);

router.post(
  '/:id/confirm-material',
  validate({
    params: { id: V.id({ required: true }) },
    body: { notes: V.string({ max: 2000, label: 'Notes' }) },
  }),
  asyncHandler(async (req, res) => {
    await workflow.confirmMaterial(req.user, req.valid.params.id, req.valid.body.notes);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/observations',
  validate({
    params: { id: V.id({ required: true }) },
    body: { observations: V.string({ required: true, min: 5, max: 8000, label: 'Observations' }) },
  }),
  asyncHandler(async (req, res) => {
    await workflow.recordObservations(req.user, req.valid.params.id, req.valid.body.observations);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/solution',
  validate({
    params: { id: V.id({ required: true }) },
    body: {
      solution: V.string({ required: true, min: 5, max: 8000, label: 'Solution' }),
      improvementNotes: V.string({ max: 4000, label: 'Improvement' }),
    },
  }),
  asyncHandler(async (req, res) => {
    await workflow.recordSolution(req.user, req.valid.params.id, req.valid.body);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/confirm-back-office',
  validate({
    params: { id: V.id({ required: true }) },
    body: { note: V.string({ max: 2000, label: 'Note' }) },
  }),
  asyncHandler(async (req, res) => {
    await workflow.confirmAsBackOffice(req.user, req.valid.params.id, req.valid.body.note);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/confirm-rsh',
  validate({
    params: { id: V.id({ required: true }) },
    body: { note: V.string({ max: 2000, label: 'Note' }) },
  }),
  asyncHandler(async (req, res) => {
    await workflow.confirmAsRsh(req.user, req.valid.params.id, req.valid.body.note);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/close',
  validate({
    params: { id: V.id({ required: true }) },
    body: {
      notes: V.string({ max: 4000, label: 'Closure notes' }),
      costAmount: V.money({ max: 999999999.99, label: 'Cost' }),
    },
  }),
  asyncHandler(async (req, res) => {
    await workflow.closeComplaint(req.user, req.valid.params.id, req.valid.body);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/cost',
  validate({
    params: { id: V.id({ required: true }) },
    body: { costAmount: V.money({ required: true, max: 999999999.99, label: 'Cost' }) },
  }),
  asyncHandler(async (req, res) => {
    await workflow.setCost(req.user, req.valid.params.id, req.valid.body.costAmount);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

router.post(
  '/:id/comment',
  validate({
    params: { id: V.id({ required: true }) },
    body: { note: V.string({ required: true, min: 1, max: 4000, label: 'Note' }) },
  }),
  asyncHandler(async (req, res) => {
    await workflow.comment(req.user, req.valid.params.id, req.valid.body.note);
    const view = await workflow.loadView(req.valid.params.id);
    res.json({ complaint: withActions(req.user, view) });
  })
);

module.exports = router;
