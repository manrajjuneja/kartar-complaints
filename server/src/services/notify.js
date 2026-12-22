'use strict';

const db = require('../db/pool');
const logger = require('../logger');
const { getTemplate, firstName, shorten } = require('./templates');
const { ROLES } = require('../middleware/auth');

function titleOf(complaint) {
  return complaint.display_title || complaint.dealer_name || `Complaint #${complaint.id}`;
}

/** User id that should dual-confirm as RSH (parent RSH for SM-created). */
function rshConfirmerId(complaint) {
  if (complaint.created_by_role === ROLES.SM && complaint.created_by_reports_to) {
    return Number(complaint.created_by_reports_to);
  }
  return complaint.created_by ? Number(complaint.created_by) : null;
}

async function loadRecipient(userId) {
  return db.queryOne(
    'SELECT id, full_name, phone_e164, is_active FROM users WHERE id = ?',
    [userId]
  );
}

async function usersWithRoles(roles, excludeUserId) {
  if (!roles.length) return [];
  const params = [...roles];
  let sql = `SELECT id, full_name, phone_e164, is_active FROM users
              WHERE is_active = 1 AND role IN (${roles.map(() => '?').join(',')})`;
  if (excludeUserId) {
    sql += ' AND id <> ?';
    params.push(excludeUserId);
  }
  return db.query(sql, params);
}

async function deliver({ userId, complaintId = null, type, title, body, url, whatsapp = null }) {
  if (!userId) return;

  const recipient = await loadRecipient(userId);
  if (!recipient || !recipient.is_active) return;

  const link = url || (complaintId ? `/complaints/${complaintId}` : '/');

  try {
    await db.execute(
      `INSERT INTO notifications (user_id, complaint_id, type, title, body, url)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, complaintId, type, shorten(title, 150), shorten(body, 480), link]
    );

    await db.execute(
      `INSERT INTO notification_outbox (user_id, complaint_id, channel, template, payload)
       VALUES (?, ?, 'PUSH', ?, ?)`,
      [
        userId,
        complaintId,
        type,
        JSON.stringify({
          title: shorten(title, 150),
          body: shorten(body, 300),
          url: link,
          complaintId,
          type,
        }),
      ]
    );

    if (whatsapp && recipient.phone_e164) {
      const template = getTemplate(whatsapp.template);
      if (template) {
        const context = { ...whatsapp.context, recipientName: recipient.full_name };
        const params = template.params(context);

        await db.execute(
          `INSERT INTO notification_outbox (user_id, complaint_id, channel, template, payload)
           VALUES (?, ?, 'WHATSAPP', ?, ?)`,
          [
            userId,
            complaintId,
            template.name,
            JSON.stringify({
              to: recipient.phone_e164,
              template: template.name,
              params,
              preview: params.reduce(
                (text, value, index) => text.split(`{{${index + 1}}}`).join(value),
                template.body
              ),
            }),
          ]
        );
      } else {
        logger.warn('Unknown WhatsApp template requested', { template: whatsapp.template });
      }
    }
  } catch (error) {
    logger.error('Failed to queue notification', { userId, complaintId, type, error: error.message });
  }
}

async function deliverToRoles(roles, actorId, payload) {
  const users = await usersWithRoles(roles, actorId);
  for (const user of users) {
    await deliver({ userId: user.id, ...payload });
  }
}

async function complaintCreated(complaint, actor) {
  const title = titleOf(complaint);
  const payload = {
    complaintId: complaint.id,
    type: 'COMPLAINT_CREATED',
    title: 'New complaint',
    body: `${actor.full_name} raised "${title}" for ${complaint.dealer_name}.`,
    url: `/complaints/${complaint.id}`,
    whatsapp: {
      template: 'complaint_created',
      context: { actorName: actor.full_name, complaintTitle: title },
    },
  };

  const roles = complaint.sending_material
    ? [ROLES.BACK_OFFICE, ROLES.QC, ROLES.SUPER_ADMIN]
    : [ROLES.QC, ROLES.SUPER_ADMIN];
  await deliverToRoles(roles, actor.id, payload);

  // Parent RSH sees new SM complaints in their region.
  if (actor.role === ROLES.SM && actor.reports_to_user_id && actor.reports_to_user_id !== actor.id) {
    await deliver({ userId: actor.reports_to_user_id, ...payload });
  }
}

async function materialReceived(complaint, actor) {
  const title = titleOf(complaint);
  await deliverToRoles([ROLES.QC, ROLES.SUPER_ADMIN], actor.id, {
    complaintId: complaint.id,
    type: 'MATERIAL_RECEIVED',
    title: 'Material received',
    body: `${actor.full_name} confirmed material for "${title}". QC observations are next.`,
    url: `/complaints/${complaint.id}`,
    whatsapp: {
      template: 'complaint_stage',
      context: { complaintTitle: title, stageLabel: 'awaiting QC observations' },
    },
  });
}

async function observationsRecorded(complaint, actor) {
  const title = titleOf(complaint);
  await deliverToRoles([ROLES.QC, ROLES.SUPER_ADMIN], actor.id, {
    complaintId: complaint.id,
    type: 'OBSERVATIONS_RECORDED',
    title: 'Observations recorded',
    body: `${actor.full_name} recorded observations on "${title}". A solution is next.`,
    url: `/complaints/${complaint.id}`,
  });
}

async function solutionRecorded(complaint, actor) {
  const title = titleOf(complaint);
  const payload = {
    complaintId: complaint.id,
    type: 'SOLUTION_RECORDED',
    title: 'Solution recorded — please confirm',
    body: `${actor.full_name} suggested a solution for "${title}". Back Office and the RSH must both confirm.`,
    url: `/complaints/${complaint.id}`,
    whatsapp: {
      template: 'complaint_stage',
      context: { complaintTitle: title, stageLabel: 'awaiting Back Office and RSH confirmation' },
    },
  };

  await deliverToRoles([ROLES.BACK_OFFICE, ROLES.SUPER_ADMIN], actor.id, payload);

  const confirmerId = rshConfirmerId(complaint);
  if (confirmerId && confirmerId !== actor.id) {
    await deliver({ userId: confirmerId, ...payload });
  }
  // SM raiser is informed but does not confirm.
  if (
    complaint.created_by_role === ROLES.SM &&
    complaint.created_by &&
    complaint.created_by !== actor.id &&
    Number(complaint.created_by) !== confirmerId
  ) {
    await deliver({
      userId: complaint.created_by,
      complaintId: complaint.id,
      type: 'SOLUTION_RECORDED',
      title: 'Solution recorded',
      body: `${actor.full_name} suggested a solution for "${title}". Your RSH will confirm.`,
      url: `/complaints/${complaint.id}`,
    });
  }
}

async function dualConfirmProgress(complaint, actor, which, advanced) {
  const title = titleOf(complaint);

  if (advanced) {
    await deliverToRoles([ROLES.MANAGEMENT, ROLES.SUPER_ADMIN], actor.id, {
      complaintId: complaint.id,
      type: 'AWAITING_CLOSURE',
      title: 'Ready for closure',
      body: `Back Office and the RSH have confirmed "${title}". Management can close it.`,
      url: `/complaints/${complaint.id}`,
      whatsapp: {
        template: 'complaint_stage',
        context: { complaintTitle: title, stageLabel: 'awaiting management closure' },
      },
    });
    return;
  }

  const confirmerId = rshConfirmerId(complaint);
  if (which === 'BACK_OFFICE' && !complaint.rsh_confirmed_at && confirmerId && confirmerId !== actor.id) {
    await deliver({
      userId: confirmerId,
      complaintId: complaint.id,
      type: 'BO_CONFIRMED',
      title: 'Back Office confirmed — your turn',
      body: `${actor.full_name} confirmed "${title}". Please confirm from your side.`,
      url: `/complaints/${complaint.id}`,
    });
  }

  if (which === 'RSH' && !complaint.bo_confirmed_at) {
    await deliverToRoles([ROLES.BACK_OFFICE, ROLES.SUPER_ADMIN], actor.id, {
      complaintId: complaint.id,
      type: 'RSH_CONFIRMED',
      title: 'RSH confirmed — Back Office still needed',
      body: `${actor.full_name} confirmed "${title}". Back Office still needs to confirm.`,
      url: `/complaints/${complaint.id}`,
    });
  }
}

async function complaintClosed(complaint, actor) {
  const title = titleOf(complaint);
  if (complaint.created_by !== actor.id) {
    await deliver({
      userId: complaint.created_by,
      complaintId: complaint.id,
      type: 'COMPLAINT_CLOSED',
      title: 'Complaint closed',
      body: `${actor.full_name} closed "${title}".`,
      url: `/complaints/${complaint.id}`,
      whatsapp: {
        template: 'complaint_closed',
        context: { actorName: actor.full_name, complaintTitle: title },
      },
    });
  }
}

async function complaintCommented(complaint, actor, note) {
  const title = titleOf(complaint);
  const ids = new Set();
  ids.add(complaint.created_by);
  const confirmerId = rshConfirmerId(complaint);
  if (confirmerId) ids.add(confirmerId);
  const staff = await usersWithRoles(
    [ROLES.QC, ROLES.BACK_OFFICE, ROLES.MANAGEMENT, ROLES.SUPER_ADMIN],
    actor.id
  );
  for (const user of staff) ids.add(user.id);
  ids.delete(actor.id);

  for (const userId of ids) {
    await deliver({
      userId,
      complaintId: complaint.id,
      type: 'COMPLAINT_COMMENTED',
      title: `Note on "${shorten(title, 40)}"`,
      body: `${firstName(actor.full_name)}: ${shorten(note, 200)}`,
      url: `/complaints/${complaint.id}`,
    });
  }
}

async function dailyReminder(user, { awaitingCount, label }) {
  if (!awaitingCount) return;
  await deliver({
    userId: user.id,
    type: 'DAILY_REMINDER',
    title: 'Your complaints today',
    body: `You have ${awaitingCount} complaint(s) ${label}.`,
    url: '/',
    whatsapp: {
      template: 'complaint_stage',
      context: {
        complaintTitle: `${awaitingCount} open item(s)`,
        stageLabel: label,
      },
    },
  });
}

module.exports = {
  deliver,
  complaintCreated,
  materialReceived,
  observationsRecorded,
  solutionRecorded,
  dualConfirmProgress,
  complaintClosed,
  complaintCommented,
  dailyReminder,
};
