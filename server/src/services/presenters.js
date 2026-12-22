'use strict';

/**
 * Shapes database rows into the JSON the web app consumes.
 *
 * Two rules enforced here rather than in every route:
 *   - password_hash, token_version and lockout counters never leave the server;
 *   - phone numbers are only included for people allowed to see them.
 */

function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function publicUser(row, { includeContact = false } = {}) {
  if (!row) return null;
  const user = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    designation: row.designation || null,
    departmentId: row.department_id || null,
    departmentName: row.department_name || null,
    reportsToUserId: row.reports_to_user_id || null,
    reportsToName: row.reports_to_name || null,
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
  };
  if (includeContact) {
    user.phone = row.phone_e164 || null;
    user.lastLoginAt = toIso(row.last_login_at);
    user.mustChangePassword = Boolean(row.must_change_password);
    user.joinedAt = toIso(row.joined_at);
    user.createdAt = toIso(row.created_at);
  }
  return user;
}

function currentUser(row) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    phone: row.phone_e164 || null,
    designation: row.designation || null,
    departmentId: row.department_id || null,
    departmentName: row.department_name || null,
    reportsToUserId: row.reports_to_user_id || null,
    reportsToName: row.reports_to_name || null,
    mustChangePassword: Boolean(row.must_change_password),
    isAdmin: row.role === 'MANAGEMENT' || row.role === 'SUPER_ADMIN',
    isSuperAdmin: row.role === 'SUPER_ADMIN',
    isManagement: row.role === 'MANAGEMENT' || row.role === 'SUPER_ADMIN',
    isQc: row.role === 'QC' || row.role === 'SUPER_ADMIN',
    isBackOffice: row.role === 'BACK_OFFICE' || row.role === 'SUPER_ADMIN',
    isRsh: row.role === 'RSH',
    isSm: row.role === 'SM',
    canCreateComplaints:
      row.role === 'RSH' ||
      row.role === 'SM' ||
      row.role === 'SUPER_ADMIN' ||
      row.role === 'MANAGEMENT',
  };
}

function personRef(id, name) {
  if (!id) return null;
  return { id, fullName: name || null };
}

function complaintLine(row) {
  if (!row) return null;
  return {
    id: row.id || null,
    product: {
      id: row.product_id,
      code: row.product_code,
      name: row.product_name,
    },
    size: { id: row.size_id, label: row.size_label },
    complaintType: { id: row.complaint_type_id, name: row.complaint_type_name },
    quantity: Number(row.quantity || 1),
  };
}

function complaint(row, options = {}) {
  if (!row) return null;
  const lines = Array.isArray(options.lines)
    ? options.lines.map(complaintLine).filter(Boolean)
    : [
        {
          id: null,
          product: {
            id: row.product_id,
            code: row.product_code,
            name: row.product_name,
          },
          size: { id: row.size_id, label: row.size_label },
          complaintType: { id: row.complaint_type_id, name: row.complaint_type_name },
          quantity: 1,
        },
      ];
  const primary = lines[0] || {
    product: {
      id: row.product_id,
      code: row.product_code,
      name: row.product_name,
    },
    size: { id: row.size_id, label: row.size_label },
    complaintType: { id: row.complaint_type_id, name: row.complaint_type_name },
    quantity: 1,
  };
  return {
    id: row.id,
    referenceNumber: row.reference_number || null,
    title: row.display_title || row.dealer_name,
    status: row.status,
    sendingMaterial: Boolean(row.sending_material),
    dealerName: row.dealer_name,
    customerName: row.customer_name || null,
    customerPhone: row.customer_phone || null,
    originalInvoiceNumber: row.original_invoice_number || null,
    city: row.city || null,
    product: primary.product,
    size: primary.size,
    complaintType: primary.complaintType,
    products: lines,
    lineCount: Number(row.line_count || lines.length || 1),
    details: row.details,
    suggestedResolution: row.suggested_resolution || null,
    createdBy: {
      id: row.created_by,
      fullName: row.created_by_name,
      username: row.created_by_username,
      departmentName: row.creator_department_name || null,
    },
    materialNotes: row.material_notes || null,
    materialReceivedAt: toIso(row.material_received_at),
    materialReceivedBy: personRef(row.material_received_by, row.material_received_by_name),
    observations: row.observations || null,
    observationsAt: toIso(row.observations_at),
    observationsBy: personRef(row.observations_by, row.observations_by_name),
    solution: row.solution || null,
    improvementNotes: row.improvement_notes || null,
    solutionAt: toIso(row.solution_at),
    solutionBy: personRef(row.solution_by, row.solution_by_name),
    boConfirmedAt: toIso(row.bo_confirmed_at),
    boConfirmedBy: personRef(row.bo_confirmed_by, row.bo_confirmed_by_name),
    rshConfirmedAt: toIso(row.rsh_confirmed_at),
    rshConfirmedBy: personRef(row.rsh_confirmed_by, row.rsh_confirmed_by_name),
    costAmount: row.cost_amount === null || row.cost_amount === undefined ? null : Number(row.cost_amount),
    costUpdatedAt: toIso(row.cost_updated_at),
    costUpdatedBy: personRef(row.cost_updated_by, row.cost_updated_by_name),
    closedAt: toIso(row.closed_at),
    closedBy: personRef(row.closed_by, row.closed_by_name),
    closureNotes: row.closure_notes || null,
    isOpen: Boolean(row.is_open),
    daysOpen: Number(row.days_open || 0),
    attachmentCount: Number(row.attachment_count || 0),
    commentCount: Number(row.comment_count || 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function complaintEvent(row) {
  let meta = row.meta;
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta);
    } catch {
      meta = null;
    }
  }
  return {
    id: Number(row.id),
    event: row.event,
    note: row.note || null,
    fromStatus: row.from_status || null,
    toStatus: row.to_status || null,
    meta: meta || null,
    actor: row.actor_id ? { id: row.actor_id, fullName: row.actor_name } : null,
    createdAt: toIso(row.created_at),
  };
}

function attachment(row) {
  return {
    id: row.id,
    complaintId: row.complaint_id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    uploadedBy: row.uploaded_by
      ? { id: row.uploaded_by, fullName: row.uploaded_by_name || null }
      : null,
    url: `/api/attachments/${row.id}`,
    createdAt: toIso(row.created_at),
  };
}

function notification(row) {
  return {
    id: row.id,
    complaintId: row.complaint_id || null,
    type: row.type,
    title: row.title,
    body: row.body,
    url: row.url || (row.complaint_id ? `/complaints/${row.complaint_id}` : '/'),
    readAt: toIso(row.read_at),
    createdAt: toIso(row.created_at),
  };
}

module.exports = {
  toIso,
  publicUser,
  currentUser,
  complaint,
  complaintEvent,
  attachment,
  notification,
};
