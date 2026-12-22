'use strict';

const express = require('express');
const db = require('../db/pool');
const { asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { requireAdmin, ROLES, rshTeamCreatedBySql } = require('../middleware/auth');
const dates = require('../utils/dates');
const presenters = require('../services/presenters');

const router = express.Router();

function buildRange(query) {
  const conditions = [];
  const params = [];
  if (query.from) {
    conditions.push('c.created_at >= ?');
    params.push(`${query.from} 00:00:00`);
  }
  if (query.to) {
    conditions.push('c.created_at <= ?');
    params.push(`${query.to} 23:59:59`);
  }
  return { conditions, params };
}

function percentage(part, whole) {
  if (!whole) return null;
  return Math.round((Number(part) / Number(whole)) * 1000) / 10;
}

router.get(
  '/admin',
  requireAdmin,
  validate({
    query: {
      from: V.date(),
      to: V.date(),
      productId: V.id(),
      complaintTypeId: V.id(),
    },
  }),
  asyncHandler(async (req, res) => {
    const q = req.valid.query;
    const range = buildRange(q);
    const filters = [...range.conditions];
    const filterParams = [...range.params];

    if (q.productId) {
      filters.push('c.product_id = ?');
      filterParams.push(q.productId);
    }
    if (q.complaintTypeId) {
      filters.push('c.complaint_type_id = ?');
      filterParams.push(q.complaintTypeId);
    }

    const whereSql = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const summaryRow = await db.queryOne(
      `SELECT
         COUNT(*) AS total,
         SUM(c.status = 'AWAITING_MATERIAL') AS awaiting_material,
         SUM(c.status = 'AWAITING_OBSERVATIONS') AS awaiting_observations,
         SUM(c.status = 'OBSERVATIONS') AS awaiting_solution,
         SUM(c.status = 'AWAITING_BO_RSH_CONFIRM') AS awaiting_confirm,
         SUM(c.status = 'AWAITING_CLOSURE') AS awaiting_closure,
         SUM(c.status = 'CLOSED') AS closed,
         SUM(c.is_open = 1) AS open_count,
         SUM(c.cost_amount) AS cost_total,
         SUM(c.cost_amount IS NULL AND c.is_open = 1) AS missing_cost
       FROM v_complaints c
       ${whereSql}`,
      filterParams
    );

    const byProduct = await db.query(
      `SELECT c.product_id, c.product_code, c.product_name,
              COUNT(*) AS total,
              SUM(c.status = 'CLOSED') AS closed,
              SUM(c.cost_amount) AS cost_total
         FROM v_complaints c
         ${whereSql}
         GROUP BY c.product_id, c.product_code, c.product_name
         ORDER BY total DESC`,
      filterParams
    );

    const byType = await db.query(
      `SELECT c.complaint_type_id, c.complaint_type_name,
              COUNT(*) AS total,
              SUM(c.status = 'CLOSED') AS closed,
              SUM(c.cost_amount) AS cost_total
         FROM v_complaints c
         ${whereSql}
         GROUP BY c.complaint_type_id, c.complaint_type_name
         ORDER BY total DESC`,
      filterParams
    );

    const bySize = await db.query(
      `SELECT c.size_id, c.size_label,
              COUNT(*) AS total,
              SUM(c.cost_amount) AS cost_total
         FROM v_complaints c
         ${whereSql}
         GROUP BY c.size_id, c.size_label
         ORDER BY total DESC`,
      filterParams
    );

    const fromDate = q.from || dates.addDays(dates.todayLocal(), -29);
    const toDate = q.to || dates.todayLocal();
    const dayExpr = `CAST(CONVERT_TZ(created_at, '+00:00', '+05:30') AS DATE)`;
    const closedDayExpr = `CAST(CONVERT_TZ(closed_at, '+00:00', '+05:30') AS DATE)`;

    const createdByDay = await db.query(
      `SELECT ${dayExpr} AS day, COUNT(*) AS total
         FROM v_complaints
        WHERE created_at >= ? AND created_at <= ?
        GROUP BY ${dayExpr}
        ORDER BY day`,
      [`${fromDate} 00:00:00`, `${toDate} 23:59:59`]
    );
    const closedByDay = await db.query(
      `SELECT ${closedDayExpr} AS day, COUNT(*) AS total
         FROM v_complaints
        WHERE closed_at IS NOT NULL AND closed_at >= ? AND closed_at <= ?
        GROUP BY ${closedDayExpr}
        ORDER BY day`,
      [`${fromDate} 00:00:00`, `${toDate} 23:59:59`]
    );

    const trendMap = new Map();
    const ensureDay = (day) => {
      const key = String(day).slice(0, 10);
      if (!trendMap.has(key)) trendMap.set(key, { date: key, created: 0, closed: 0 });
      return trendMap.get(key);
    };
    for (const row of createdByDay) ensureDay(row.day).created = Number(row.total);
    for (const row of closedByDay) ensureDay(row.day).closed = Number(row.total);

    const rshWise = await db.query(
      `SELECT u.id, u.full_name, u.role, d.name AS department_name,
              COUNT(c.id) AS created_total,
              SUM(c.is_open = 1) AS open_count,
              SUM(c.status = 'CLOSED') AS closed,
              SUM(c.cost_amount) AS cost_total
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         LEFT JOIN v_complaints c ON c.created_by = u.id
              ${filters.length ? `AND ${filters.join(' AND ')}` : ''}
        WHERE u.is_active = 1 AND u.role IN ('RSH','SM','SUPER_ADMIN','MANAGEMENT')
        GROUP BY u.id, u.full_name, u.role, d.name
        HAVING created_total > 0
        ORDER BY open_count DESC, created_total DESC`,
      filterParams
    );

    res.json({
      range: { from: q.from || null, to: q.to || null },
      summary: {
        total: Number(summaryRow.total || 0),
        open: Number(summaryRow.open_count || 0),
        awaitingMaterial: Number(summaryRow.awaiting_material || 0),
        awaitingObservations: Number(summaryRow.awaiting_observations || 0),
        awaitingSolution: Number(summaryRow.awaiting_solution || 0),
        awaitingConfirm: Number(summaryRow.awaiting_confirm || 0),
        awaitingClosure: Number(summaryRow.awaiting_closure || 0),
        closed: Number(summaryRow.closed || 0),
        missingCost: Number(summaryRow.missing_cost || 0),
        costTotal: Number(summaryRow.cost_total || 0),
        closedPercent: percentage(summaryRow.closed, summaryRow.total),
      },
      byProduct: byProduct.map((row) => ({
        productId: row.product_id,
        code: row.product_code,
        name: row.product_name,
        total: Number(row.total),
        closed: Number(row.closed || 0),
        costTotal: Number(row.cost_total || 0),
      })),
      byType: byType.map((row) => ({
        complaintTypeId: row.complaint_type_id,
        name: row.complaint_type_name,
        total: Number(row.total),
        closed: Number(row.closed || 0),
        costTotal: Number(row.cost_total || 0),
      })),
      bySize: bySize.map((row) => ({
        sizeId: row.size_id,
        label: row.size_label,
        total: Number(row.total),
        costTotal: Number(row.cost_total || 0),
      })),
      trend: [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      rshWise: rshWise.map((row) => ({
        userId: row.id,
        fullName: row.full_name,
        role: row.role,
        departmentName: row.department_name || null,
        createdTotal: Number(row.created_total || 0),
        open: Number(row.open_count || 0),
        closed: Number(row.closed || 0),
        costTotal: Number(row.cost_total || 0),
      })),
    });
  })
);

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const user = req.user;
    const role = user.role;

    let actionWhere = '1=0';
    const actionParams = [];
    let mineWhere = 'created_by = ?';
    const mineParams = [user.id];
    let summaryScope = '1=1';
    const summaryScopeParams = [];

    if (role === ROLES.SUPER_ADMIN) {
      actionWhere = `status IN ('AWAITING_MATERIAL','AWAITING_OBSERVATIONS','OBSERVATIONS','AWAITING_BO_RSH_CONFIRM','AWAITING_CLOSURE')`;
    } else if (role === ROLES.BACK_OFFICE) {
      actionWhere =
        `(status = 'AWAITING_MATERIAL' OR (status = 'AWAITING_BO_RSH_CONFIRM' AND bo_confirmed_at IS NULL))`;
    } else if (role === ROLES.QC) {
      actionWhere = `status IN ('AWAITING_OBSERVATIONS','OBSERVATIONS')`;
    } else if (role === ROLES.MANAGEMENT) {
      actionWhere = `status = 'AWAITING_CLOSURE'`;
    } else if (role === ROLES.RSH) {
      actionWhere = `status = 'AWAITING_BO_RSH_CONFIRM' AND rsh_confirmed_at IS NULL AND ${rshTeamCreatedBySql()}`;
      actionParams.push(user.id, user.id);
      mineWhere = rshTeamCreatedBySql();
      mineParams.splice(0, mineParams.length, user.id, user.id);
      summaryScope = rshTeamCreatedBySql();
      summaryScopeParams.push(user.id, user.id);
    } else if (role === ROLES.SM) {
      // SM never dual-confirms; no action queue for that step.
      actionWhere = '1=0';
      summaryScope = 'created_by = ?';
      summaryScopeParams.push(user.id);
    } else {
      actionWhere = `status = 'AWAITING_BO_RSH_CONFIRM' AND created_by = ? AND rsh_confirmed_at IS NULL`;
      actionParams.push(user.id);
      summaryScope = 'created_by = ?';
      summaryScopeParams.push(user.id);
    }

    const summaryRow = await db.queryOne(
      `SELECT
         SUM(${actionWhere}) AS needs_me,
         SUM(is_open = 1) AS open_total,
         SUM(status = 'AWAITING_MATERIAL') AS awaiting_material,
         SUM(status IN ('AWAITING_OBSERVATIONS','OBSERVATIONS')) AS awaiting_qc,
         SUM(status = 'AWAITING_BO_RSH_CONFIRM') AS awaiting_confirm,
         SUM(status = 'AWAITING_CLOSURE') AS awaiting_closure,
         SUM(status = 'CLOSED') AS closed,
         SUM(cost_amount IS NULL AND is_open = 1) AS missing_cost
       FROM v_complaints
      WHERE ${summaryScope}`,
      [...actionParams, ...summaryScopeParams]
    );

    const actionItems = await db.query(
      `SELECT * FROM v_complaints
        WHERE ${actionWhere}
        ORDER BY created_at ASC
        LIMIT 20`,
      actionParams
    );

    const myOpen =
      role === ROLES.RSH || role === ROLES.SM
        ? await db.query(
            `SELECT * FROM v_complaints
              WHERE ${mineWhere} AND is_open = 1
              ORDER BY created_at DESC
              LIMIT 20`,
            mineParams
          )
        : [];

    const missingCost =
      role === ROLES.BACK_OFFICE || role === ROLES.MANAGEMENT || role === ROLES.SUPER_ADMIN
        ? await db.query(
            `SELECT * FROM v_complaints
              WHERE is_open = 1 AND cost_amount IS NULL
              ORDER BY created_at ASC
              LIMIT 10`
          )
        : [];

    res.json({
      summary: {
        needsMe: Number(summaryRow.needs_me || 0),
        openTotal: Number(summaryRow.open_total || 0),
        awaitingMaterial: Number(summaryRow.awaiting_material || 0),
        awaitingQc: Number(summaryRow.awaiting_qc || 0),
        awaitingConfirm: Number(summaryRow.awaiting_confirm || 0),
        awaitingClosure: Number(summaryRow.awaiting_closure || 0),
        closed: Number(summaryRow.closed || 0),
        missingCost: Number(summaryRow.missing_cost || 0),
      },
      actionItems: actionItems.map(presenters.complaint),
      myOpen: myOpen.map(presenters.complaint),
      missingCost: missingCost.map(presenters.complaint),
    });
  })
);

module.exports = router;
