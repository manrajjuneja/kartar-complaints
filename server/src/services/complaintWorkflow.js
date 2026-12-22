'use strict';

const db = require('../db/pool');
const notify = require('./notify');
const complaintReference = require('./complaintReference');
const { ApiError } = require('../middleware/errors');
const {
  ROLES,
  seesEverything,
  canCreateComplaints,
  isQc,
  isBackOffice,
  isManagement,
  isSm,
} = require('../middleware/auth');

/**
 * Single source of truth for what may happen to a complaint and who may do it.
 *
 * Material steps are unreachable when sending_material is false.
 * MATERIAL_RECEIVED and SOLUTION are recorded as events; the parked statuses
 * are AWAITING_OBSERVATIONS and AWAITING_BO_RSH_CONFIRM.
 */

const STATUS = {
  AWAITING_MATERIAL: 'AWAITING_MATERIAL',
  MATERIAL_RECEIVED: 'MATERIAL_RECEIVED',
  AWAITING_OBSERVATIONS: 'AWAITING_OBSERVATIONS',
  OBSERVATIONS: 'OBSERVATIONS',
  SOLUTION: 'SOLUTION',
  AWAITING_BO_RSH_CONFIRM: 'AWAITING_BO_RSH_CONFIRM',
  AWAITING_CLOSURE: 'AWAITING_CLOSURE',
  CLOSED: 'CLOSED',
};

const OPEN_STATUSES = [
  STATUS.AWAITING_MATERIAL,
  STATUS.MATERIAL_RECEIVED,
  STATUS.AWAITING_OBSERVATIONS,
  STATUS.OBSERVATIONS,
  STATUS.SOLUTION,
  STATUS.AWAITING_BO_RSH_CONFIRM,
  STATUS.AWAITING_CLOSURE,
];

const STATUS_LABELS = {
  AWAITING_MATERIAL: 'awaiting material',
  MATERIAL_RECEIVED: 'material received',
  AWAITING_OBSERVATIONS: 'awaiting QC observations',
  OBSERVATIONS: 'awaiting solution',
  SOLUTION: 'solution recorded',
  AWAITING_BO_RSH_CONFIRM: 'awaiting Back Office and RSH confirmation',
  AWAITING_CLOSURE: 'awaiting management closure',
  CLOSED: 'closed',
};

function assertCanCreate(user) {
  if (!canCreateComplaints(user)) {
    throw ApiError.forbidden('Only an RSH or Sales Manager can raise a complaint.');
  }
}

/**
 * Who may give the dual-confirm "as RSH" step.
 * SM never can. For SM-created complaints, only the parent RSH (or SA).
 * Otherwise the creator (or SA), matching historical RSH behaviour.
 */
function canConfirmAsRsh(user, complaint) {
  if (user.role === ROLES.SUPER_ADMIN) return true;
  if (isSm(user)) return false;

  const creatorRole = complaint.created_by_role;
  if (creatorRole === ROLES.SM) {
    return (
      user.role === ROLES.RSH &&
      complaint.created_by_reports_to != null &&
      Number(complaint.created_by_reports_to) === Number(user.id)
    );
  }

  return complaint.created_by === user.id;
}

function canView(user, complaint) {
  if (seesEverything(user)) return true;
  if (user.role === ROLES.QC || user.role === ROLES.BACK_OFFICE) return true;
  if (complaint.created_by === user.id) return true;
  if (
    user.role === ROLES.RSH &&
    complaint.created_by_reports_to != null &&
    Number(complaint.created_by_reports_to) === Number(user.id)
  ) {
    return true;
  }
  return false;
}

async function loadRaw(complaintId) {
  const row = await db.queryOne(
    `SELECT c.*,
            creator.role AS created_by_role,
            creator.reports_to_user_id AS created_by_reports_to
       FROM complaints c
       JOIN users creator ON creator.id = c.created_by
      WHERE c.id = ? AND c.deleted_at IS NULL`,
    [complaintId]
  );
  if (!row) throw ApiError.notFound('That complaint does not exist.');
  return row;
}

async function loadVisible(user, complaintId) {
  const row = await loadRaw(complaintId);
  if (!canView(user, row)) throw ApiError.notFound('That complaint does not exist.');
  return row;
}

async function loadView(complaintId) {
  return db.queryOne('SELECT * FROM v_complaints WHERE id = ?', [complaintId]);
}

async function recordEvent(tx, { complaintId, actorId, event, fromStatus = null, toStatus = null, note = null, meta = null }) {
  await tx.execute(
    `INSERT INTO complaint_events (complaint_id, actor_id, event, from_status, to_status, note, meta)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [complaintId, actorId, event, fromStatus, toStatus, note, meta ? JSON.stringify(meta) : null]
  );
}

async function applyStatusChange(tx, complaintId, expectedStatus, setClause, params) {
  const result = await tx.execute(
    `UPDATE complaints SET ${setClause} WHERE id = ? AND status = ? AND deleted_at IS NULL`,
    [...params, complaintId, expectedStatus]
  );
  if (result.affectedRows === 0) {
    throw ApiError.conflict(
      'Somebody else updated this complaint a moment ago. Refresh to see the latest state.'
    );
  }
}

async function assertCatalogRow(table, id, field, label) {
  const row = await db.queryOne(`SELECT id, is_active FROM ${table} WHERE id = ?`, [id]);
  if (!row) throw ApiError.badRequest(`${label} is not in the catalog.`, { field });
  if (!row.is_active) throw ApiError.badRequest(`${label} is no longer in use.`, { field });
  return row;
}

async function assertProductSizePair(productId, sizeId) {
  const { assertProductSize } = require('./productCatalog');
  await assertProductSize(productId, sizeId);
}

async function normalizeProductLines(input) {
  let lines = Array.isArray(input.products) ? input.products : null;
  if ((!lines || !lines.length) && input.productId && input.sizeId && input.complaintTypeId) {
    lines = [
      {
        productId: input.productId,
        sizeId: input.sizeId,
        complaintTypeId: input.complaintTypeId,
      },
    ];
  }
  if (!lines || !lines.length) {
    throw ApiError.badRequest('Add at least one product.', { field: 'products' });
  }
  if (lines.length > 20) {
    throw ApiError.badRequest('A complaint can have at most 20 products.', { field: 'products' });
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fieldPrefix = `products[${index}]`;
    await assertCatalogRow('products', line.productId, `${fieldPrefix}.productId`, 'Product');
    await assertCatalogRow('sizes', line.sizeId, `${fieldPrefix}.sizeId`, 'Size');
    await assertProductSizePair(line.productId, line.sizeId);
    await assertCatalogRow(
      'complaint_types',
      line.complaintTypeId,
      `${fieldPrefix}.complaintTypeId`,
      'Complaint type'
    );
    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw ApiError.badRequest('Enter a quantity of 1 or more.', {
        field: `${fieldPrefix}.quantity`,
      });
    }
    if (quantity > 1000000) {
      throw ApiError.badRequest('Quantity is too large.', { field: `${fieldPrefix}.quantity` });
    }
    line.quantity = quantity;
  }
  return lines;
}

async function replaceComplaintLines(tx, complaintId, lines) {
  await tx.execute('DELETE FROM complaint_lines WHERE complaint_id = ?', [complaintId]);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    await tx.insert(
      `INSERT INTO complaint_lines
         (complaint_id, sort_order, product_id, size_id, complaint_type_id, quantity)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [complaintId, index, line.productId, line.sizeId, line.complaintTypeId, line.quantity || 1]
    );
  }
}

async function loadLines(complaintId) {
  return db.query(
    `SELECT cl.id, cl.sort_order, cl.product_id, cl.size_id, cl.complaint_type_id, cl.quantity,
            p.code AS product_code, p.name AS product_name,
            s.label AS size_label, ct.name AS complaint_type_name
       FROM complaint_lines cl
       JOIN products p ON p.id = cl.product_id
       JOIN sizes s ON s.id = cl.size_id
       JOIN complaint_types ct ON ct.id = cl.complaint_type_id
      WHERE cl.complaint_id = ?
      ORDER BY cl.sort_order ASC, cl.id ASC`,
    [complaintId]
  );
}

async function loadLinesForComplaints(complaintIds) {
  if (!complaintIds.length) return new Map();
  const placeholders = complaintIds.map(() => '?').join(',');
  const rows = await db.query(
    `SELECT cl.complaint_id, cl.id, cl.sort_order, cl.product_id, cl.size_id, cl.complaint_type_id, cl.quantity,
            p.code AS product_code, p.name AS product_name,
            s.label AS size_label, ct.name AS complaint_type_name
       FROM complaint_lines cl
       JOIN products p ON p.id = cl.product_id
       JOIN sizes s ON s.id = cl.size_id
       JOIN complaint_types ct ON ct.id = cl.complaint_type_id
      WHERE cl.complaint_id IN (${placeholders})
      ORDER BY cl.complaint_id ASC, cl.sort_order ASC, cl.id ASC`,
    complaintIds
  );
  const byComplaint = new Map();
  for (const row of rows) {
    const list = byComplaint.get(row.complaint_id) || [];
    list.push(row);
    byComplaint.set(row.complaint_id, list);
  }
  return byComplaint;
}

function availableActions(user, complaint) {
  const open = complaint.status !== STATUS.CLOSED;
  const sending = Boolean(complaint.sending_material);
  const isCreator = complaint.created_by === user.id;
  const superAdmin = user.role === ROLES.SUPER_ADMIN;
  const early =
    complaint.status === STATUS.AWAITING_MATERIAL ||
    (complaint.status === STATUS.AWAITING_OBSERVATIONS && !sending);

  return {
    confirmMaterial:
      open &&
      sending &&
      complaint.status === STATUS.AWAITING_MATERIAL &&
      (isBackOffice(user) || superAdmin),
    recordObservations:
      open && complaint.status === STATUS.AWAITING_OBSERVATIONS && (isQc(user) || superAdmin),
    recordSolution: open && complaint.status === STATUS.OBSERVATIONS && (isQc(user) || superAdmin),
    confirmAsBackOffice:
      open &&
      complaint.status === STATUS.AWAITING_BO_RSH_CONFIRM &&
      !complaint.bo_confirmed_at &&
      (isBackOffice(user) || superAdmin),
    confirmAsRsh:
      open &&
      complaint.status === STATUS.AWAITING_BO_RSH_CONFIRM &&
      !complaint.rsh_confirmed_at &&
      canConfirmAsRsh(user, complaint),
    close: open && complaint.status === STATUS.AWAITING_CLOSURE && (isManagement(user) || superAdmin),
    setCost: open && (isBackOffice(user) || isManagement(user) || superAdmin),
    comment: true,
    attach: open,
    // SM creator may edit early; parent RSH may view but not edit SM complaints (v1).
    edit: open && early && (isCreator || superAdmin),
  };
}

async function createComplaint(actor, input) {
  assertCanCreate(actor);
  const lines = await normalizeProductLines(input);
  const primary = lines[0];

  const product = await db.queryOne('SELECT code FROM products WHERE id = ?', [primary.productId]);
  const sendingMaterial = Boolean(input.sendingMaterial);
  const initialStatus = sendingMaterial ? STATUS.AWAITING_MATERIAL : STATUS.AWAITING_OBSERVATIONS;

  const complaintId = await db.transaction(async (tx) => {
    const referenceNumber = await complaintReference.allocateReferenceNumber(
      tx,
      { userId: actor.id, fullName: actor.full_name },
      product?.code
    );

    const id = await tx.insert(
      `INSERT INTO complaints (
         reference_number, created_by, sending_material, status, dealer_name, customer_name, customer_phone,
         original_invoice_number, city,
         product_id, size_id, complaint_type_id, details, suggested_resolution
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        referenceNumber,
        actor.id,
        sendingMaterial ? 1 : 0,
        initialStatus,
        input.dealerName,
        input.customerName || null,
        input.customerPhone || null,
        input.originalInvoiceNumber || null,
        input.city || null,
        primary.productId,
        primary.sizeId,
        primary.complaintTypeId,
        input.details,
        input.suggestedResolution || null,
      ]
    );

    await replaceComplaintLines(tx, id, lines);

    await recordEvent(tx, {
      complaintId: id,
      actorId: actor.id,
      event: 'CREATED',
      toStatus: initialStatus,
      note: input.details,
      meta: { sendingMaterial, referenceNumber, productCount: lines.length },
    });

    return id;
  });

  const created = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.complaintCreated(view || created, actor);
  return created;
}

async function confirmMaterial(actor, complaintId, notes) {
  const complaint = await loadVisible(actor, complaintId);
  if (!complaint.sending_material) {
    throw ApiError.conflict('This complaint is not sending material.');
  }
  if (complaint.status !== STATUS.AWAITING_MATERIAL) {
    throw ApiError.conflict(`This complaint is ${STATUS_LABELS[complaint.status]}, so material cannot be confirmed.`);
  }
  if (!isBackOffice(actor) && actor.role !== ROLES.SUPER_ADMIN) {
    throw ApiError.forbidden('Only Back Office can confirm that material has arrived.');
  }

  await db.transaction(async (tx) => {
    await applyStatusChange(
      tx,
      complaintId,
      STATUS.AWAITING_MATERIAL,
      `status = ?, material_received_at = UTC_TIMESTAMP(), material_received_by = ?, material_notes = ?`,
      [STATUS.AWAITING_OBSERVATIONS, actor.id, notes || null]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'MATERIAL_RECEIVED',
      fromStatus: STATUS.AWAITING_MATERIAL,
      toStatus: STATUS.AWAITING_OBSERVATIONS,
      note: notes || null,
    });
  });

  const updated = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.materialReceived(view || updated, actor);
  return updated;
}

async function recordObservations(actor, complaintId, observations) {
  const complaint = await loadVisible(actor, complaintId);
  if (complaint.status !== STATUS.AWAITING_OBSERVATIONS) {
    throw ApiError.conflict(`This complaint is ${STATUS_LABELS[complaint.status]}, so observations cannot be recorded.`);
  }
  if (!isQc(actor) && actor.role !== ROLES.SUPER_ADMIN) {
    throw ApiError.forbidden('Only QC / RD can record observations.');
  }

  await db.transaction(async (tx) => {
    await applyStatusChange(
      tx,
      complaintId,
      STATUS.AWAITING_OBSERVATIONS,
      `status = ?, observations = ?, observations_at = UTC_TIMESTAMP(), observations_by = ?`,
      [STATUS.OBSERVATIONS, observations, actor.id]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'OBSERVATIONS_RECORDED',
      fromStatus: STATUS.AWAITING_OBSERVATIONS,
      toStatus: STATUS.OBSERVATIONS,
      note: observations,
    });
  });

  const updated = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.observationsRecorded(view || updated, actor);
  return updated;
}

async function recordSolution(actor, complaintId, { solution, improvementNotes }) {
  const complaint = await loadVisible(actor, complaintId);
  if (complaint.status !== STATUS.OBSERVATIONS) {
    throw ApiError.conflict(`This complaint is ${STATUS_LABELS[complaint.status]}, so a solution cannot be recorded yet.`);
  }
  if (!isQc(actor) && actor.role !== ROLES.SUPER_ADMIN) {
    throw ApiError.forbidden('Only QC / RD can record a solution.');
  }

  await db.transaction(async (tx) => {
    await applyStatusChange(
      tx,
      complaintId,
      STATUS.OBSERVATIONS,
      `status = ?, solution = ?, improvement_notes = ?, solution_at = UTC_TIMESTAMP(), solution_by = ?`,
      [STATUS.AWAITING_BO_RSH_CONFIRM, solution, improvementNotes || null, actor.id]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'SOLUTION_RECORDED',
      fromStatus: STATUS.OBSERVATIONS,
      toStatus: STATUS.SOLUTION,
      note: solution,
      meta: improvementNotes ? { improvementNotes } : null,
    });
  });

  const updated = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.solutionRecorded(view || updated, actor);
  return updated;
}

async function maybeAdvanceDualConfirm(tx, complaint) {
  const row = await tx.queryOne(
    'SELECT bo_confirmed_at, rsh_confirmed_at, status FROM complaints WHERE id = ?',
    [complaint.id]
  );
  if (row.status !== STATUS.AWAITING_BO_RSH_CONFIRM) return false;
  if (!row.bo_confirmed_at || !row.rsh_confirmed_at) return false;

  await applyStatusChange(
    tx,
    complaint.id,
    STATUS.AWAITING_BO_RSH_CONFIRM,
    'status = ?',
    [STATUS.AWAITING_CLOSURE]
  );
  return true;
}

async function confirmAsBackOffice(actor, complaintId, note) {
  const complaint = await loadVisible(actor, complaintId);
  if (complaint.status !== STATUS.AWAITING_BO_RSH_CONFIRM) {
    throw ApiError.conflict(`This complaint is ${STATUS_LABELS[complaint.status]}, so it cannot be confirmed yet.`);
  }
  if (complaint.bo_confirmed_at) {
    throw ApiError.conflict('Back Office has already confirmed this complaint.');
  }
  if (!isBackOffice(actor) && actor.role !== ROLES.SUPER_ADMIN) {
    throw ApiError.forbidden('Only Back Office can give this confirmation.');
  }

  let advanced = false;
  await db.transaction(async (tx) => {
    await applyStatusChange(
      tx,
      complaintId,
      STATUS.AWAITING_BO_RSH_CONFIRM,
      'bo_confirmed_at = UTC_TIMESTAMP(), bo_confirmed_by = ?',
      [actor.id]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'BO_CONFIRMED',
      fromStatus: STATUS.AWAITING_BO_RSH_CONFIRM,
      toStatus: STATUS.AWAITING_BO_RSH_CONFIRM,
      note: note || null,
    });
    advanced = await maybeAdvanceDualConfirm(tx, complaint);
  });

  const updated = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.dualConfirmProgress(view || updated, actor, 'BACK_OFFICE', advanced);
  return updated;
}

async function confirmAsRsh(actor, complaintId, note) {
  const complaint = await loadVisible(actor, complaintId);
  if (complaint.status !== STATUS.AWAITING_BO_RSH_CONFIRM) {
    throw ApiError.conflict(`This complaint is ${STATUS_LABELS[complaint.status]}, so it cannot be confirmed yet.`);
  }
  if (complaint.rsh_confirmed_at) {
    throw ApiError.conflict('The RSH has already confirmed this complaint.');
  }
  if (!canConfirmAsRsh(actor, complaint)) {
    throw ApiError.forbidden(
      complaint.created_by_role === ROLES.SM
        ? 'Only the parent RSH can confirm a Sales Manager complaint.'
        : 'Only the RSH who raised this complaint can confirm it.'
    );
  }

  let advanced = false;
  await db.transaction(async (tx) => {
    await applyStatusChange(
      tx,
      complaintId,
      STATUS.AWAITING_BO_RSH_CONFIRM,
      'rsh_confirmed_at = UTC_TIMESTAMP(), rsh_confirmed_by = ?',
      [actor.id]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'RSH_CONFIRMED',
      fromStatus: STATUS.AWAITING_BO_RSH_CONFIRM,
      toStatus: STATUS.AWAITING_BO_RSH_CONFIRM,
      note: note || null,
    });
    advanced = await maybeAdvanceDualConfirm(tx, complaint);
  });

  const updated = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.dualConfirmProgress(view || updated, actor, 'RSH', advanced);
  return updated;
}

async function closeComplaint(actor, complaintId, { notes, costAmount }) {
  const complaint = await loadVisible(actor, complaintId);
  if (complaint.status !== STATUS.AWAITING_CLOSURE) {
    throw ApiError.conflict(`This complaint is ${STATUS_LABELS[complaint.status]}, so it cannot be closed yet.`);
  }
  if (!isManagement(actor) && actor.role !== ROLES.SUPER_ADMIN) {
    throw ApiError.forbidden('Only management can close a complaint.');
  }

  const cost =
    costAmount === undefined || costAmount === null ? complaint.cost_amount : costAmount;

  await db.transaction(async (tx) => {
    const costClause =
      costAmount === undefined || costAmount === null
        ? ''
        : ', cost_amount = ?, cost_updated_at = UTC_TIMESTAMP(), cost_updated_by = ?';
    const costParams = costAmount === undefined || costAmount === null ? [] : [costAmount, actor.id];

    await applyStatusChange(
      tx,
      complaintId,
      STATUS.AWAITING_CLOSURE,
      `status = ?, closed_at = UTC_TIMESTAMP(), closed_by = ?, closure_notes = ?${costClause}`,
      [STATUS.CLOSED, actor.id, notes || null, ...costParams]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'CLOSED',
      fromStatus: STATUS.AWAITING_CLOSURE,
      toStatus: STATUS.CLOSED,
      note: notes || null,
      meta: cost != null ? { costAmount: Number(cost) } : null,
    });
  });

  const updated = await loadRaw(complaintId);
  const view = await loadView(complaintId);
  await notify.complaintClosed(view || updated, actor);
  return updated;
}

async function setCost(actor, complaintId, costAmount) {
  const complaint = await loadVisible(actor, complaintId);
  if (complaint.status === STATUS.CLOSED) {
    throw ApiError.conflict('A closed complaint cannot have its cost changed here.');
  }
  if (!isBackOffice(actor) && !isManagement(actor) && actor.role !== ROLES.SUPER_ADMIN) {
    throw ApiError.forbidden('Only Back Office or management can enter the cost.');
  }

  await db.transaction(async (tx) => {
    await tx.execute(
      `UPDATE complaints
          SET cost_amount = ?, cost_updated_at = UTC_TIMESTAMP(), cost_updated_by = ?
        WHERE id = ? AND deleted_at IS NULL AND status <> 'CLOSED'`,
      [costAmount, actor.id, complaintId]
    );
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'COST_UPDATED',
      fromStatus: complaint.status,
      toStatus: complaint.status,
      note: `Cost set to ₹${Number(costAmount).toFixed(2)}`,
      meta: { costAmount: Number(costAmount) },
    });
  });

  return loadRaw(complaintId);
}

async function comment(actor, complaintId, note) {
  const complaint = await loadVisible(actor, complaintId);
  await db.transaction(async (tx) => {
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'COMMENTED',
      fromStatus: complaint.status,
      toStatus: complaint.status,
      note,
    });
  });
  const view = await loadView(complaintId);
  await notify.complaintCommented(view || complaint, actor, note);
  return loadRaw(complaintId);
}

async function updateDetails(actor, complaintId, input) {
  const complaint = await loadVisible(actor, complaintId);
  const actions = availableActions(actor, complaint);
  if (!actions.edit) {
    throw ApiError.forbidden('This complaint can no longer be edited.');
  }

  const updates = [];
  const params = [];
  // Columns that must never be written as SQL NULL (schema NOT NULL).
  const requiredColumns = new Set(['dealer_name', 'details']);
  const fields = {
    dealerName: 'dealer_name',
    customerName: 'customer_name',
    customerPhone: 'customer_phone',
    originalInvoiceNumber: 'original_invoice_number',
    city: 'city',
    details: 'details',
    suggestedResolution: 'suggested_resolution',
  };
  for (const [key, column] of Object.entries(fields)) {
    if (input[key] === undefined) continue;
    // Skip nulls for required columns so a partial PATCH cannot wipe them.
    // Optional columns may still be cleared with an explicit null/empty body field.
    if (input[key] === null && requiredColumns.has(column)) continue;
    updates.push(`${column} = ?`);
    params.push(input[key]);
  }

  let lines = null;
  if (input.products !== undefined && input.products !== null) {
    lines = await normalizeProductLines({ products: input.products });
    const primary = lines[0];
    updates.push('product_id = ?', 'size_id = ?', 'complaint_type_id = ?');
    params.push(primary.productId, primary.sizeId, primary.complaintTypeId);
  } else {
    if (input.productId) {
      await assertCatalogRow('products', input.productId, 'productId', 'Product');
      updates.push('product_id = ?');
      params.push(input.productId);
    }
    if (input.sizeId) {
      await assertCatalogRow('sizes', input.sizeId, 'sizeId', 'Size');
      updates.push('size_id = ?');
      params.push(input.sizeId);
    }
    if (input.complaintTypeId) {
      await assertCatalogRow('complaint_types', input.complaintTypeId, 'complaintTypeId', 'Complaint type');
      updates.push('complaint_type_id = ?');
      params.push(input.complaintTypeId);
    }

    const nextProductId = input.productId || complaint.product_id;
    const nextSizeId = input.sizeId || complaint.size_id;
    if (input.productId || input.sizeId) {
      await assertProductSizePair(nextProductId, nextSizeId);
    }
  }

  if (!updates.length && !lines) return complaint;

  await db.transaction(async (tx) => {
    if (updates.length) {
      await tx.execute(`UPDATE complaints SET ${updates.join(', ')} WHERE id = ? AND deleted_at IS NULL`, [
        ...params,
        complaintId,
      ]);
    }
    if (lines) {
      await replaceComplaintLines(tx, complaintId, lines);
    } else if (input.productId || input.sizeId || input.complaintTypeId) {
      // Sync only the first line when a legacy single-product edit is used.
      const refreshed = await tx.queryOne(
        'SELECT product_id, size_id, complaint_type_id FROM complaints WHERE id = ?',
        [complaintId]
      );
      const firstLine = await tx.queryOne(
        `SELECT id FROM complaint_lines
          WHERE complaint_id = ?
          ORDER BY sort_order ASC, id ASC
          LIMIT 1`,
        [complaintId]
      );
      if (firstLine) {
        await tx.execute(
          `UPDATE complaint_lines
              SET product_id = ?, size_id = ?, complaint_type_id = ?
            WHERE id = ?`,
          [refreshed.product_id, refreshed.size_id, refreshed.complaint_type_id, firstLine.id]
        );
      } else {
        await replaceComplaintLines(tx, complaintId, [
          {
            productId: refreshed.product_id,
            sizeId: refreshed.size_id,
            complaintTypeId: refreshed.complaint_type_id,
          },
        ]);
      }
    }
    await recordEvent(tx, {
      complaintId,
      actorId: actor.id,
      event: 'EDITED',
      fromStatus: complaint.status,
      toStatus: complaint.status,
      meta: lines ? { productCount: lines.length } : null,
    });
  });

  return loadRaw(complaintId);
}

module.exports = {
  STATUS,
  OPEN_STATUSES,
  STATUS_LABELS,
  canView,
  canConfirmAsRsh,
  loadRaw,
  loadVisible,
  loadView,
  loadLines,
  loadLinesForComplaints,
  recordEvent,
  availableActions,
  createComplaint,
  confirmMaterial,
  recordObservations,
  recordSolution,
  confirmAsBackOffice,
  confirmAsRsh,
  closeComplaint,
  setCost,
  comment,
  updateDetails,
};
