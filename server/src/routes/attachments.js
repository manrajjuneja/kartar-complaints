'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const config = require('../config');
const db = require('../db/pool');
const logger = require('../logger');
const { ApiError, asyncHandler } = require('../middleware/errors');
const { V, validate } = require('../middleware/validate');
const { isAdmin, seesEverything } = require('../middleware/auth');
const workflow = require('../services/complaintWorkflow');
const presenters = require('../services/presenters');

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(config.uploads.dir, { recursive: true });
    cb(null, config.uploads.dir);
  },
  filename: (req, file, cb) => {
    const extension = (path.extname(file.originalname) || '').toLowerCase().replace(/[^.a-z0-9]/g, '');
    cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${extension.slice(0, 10)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: config.uploads.maxBytes, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(ApiError.badRequest('That file type is not allowed. Use a photo, PDF, Word or Excel file.'));
      return;
    }
    cb(null, true);
  },
});

function removeFileQuietly(storedName) {
  if (!storedName) return;
  fs.unlink(path.join(config.uploads.dir, storedName), (error) => {
    if (error && error.code !== 'ENOENT') {
      logger.warn('Could not delete an attachment from disk', { storedName, error: error.message });
    }
  });
}

router.post(
  '/complaint/:complaintId',
  validate({ params: { complaintId: V.id({ required: true }) } }),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const { complaintId } = req.valid.params;

    if (!req.file) throw ApiError.badRequest('No file was uploaded.');

    let complaint;
    try {
      complaint = await workflow.loadVisible(req.user, complaintId);
    } catch (error) {
      removeFileQuietly(req.file.filename);
      throw error;
    }

    if (!workflow.OPEN_STATUSES.includes(complaint.status)) {
      removeFileQuietly(req.file.filename);
      throw ApiError.conflict('This complaint is closed, so files can no longer be added.');
    }

    const id = await db.transaction(async (tx) => {
      const attachmentId = await tx.insert(
        `INSERT INTO complaint_attachments
           (complaint_id, uploaded_by, stored_name, original_name, mime_type, size_bytes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          complaintId,
          req.user.id,
          req.file.filename,
          req.file.originalname.slice(0, 255),
          req.file.mimetype,
          req.file.size,
        ]
      );

      await tx.execute(
        `INSERT INTO complaint_events (complaint_id, actor_id, event, from_status, to_status, note, meta)
         VALUES (?, ?, 'ATTACHMENT_ADDED', ?, ?, ?, ?)`,
        [
          complaintId,
          req.user.id,
          complaint.status,
          complaint.status,
          req.file.originalname.slice(0, 255),
          JSON.stringify({ attachmentId, sizeBytes: req.file.size }),
        ]
      );

      return attachmentId;
    });

    const row = await db.queryOne(
      `SELECT a.*, u.full_name AS uploaded_by_name
         FROM complaint_attachments a
         LEFT JOIN users u ON u.id = a.uploaded_by
        WHERE a.id = ?`,
      [id]
    );

    res.status(201).json({ attachment: presenters.attachment(row) });
  })
);

router.get(
  '/:id',
  validate({
    params: { id: V.id({ required: true }) },
    query: { download: V.bool({ default: false }) },
  }),
  asyncHandler(async (req, res) => {
    const row = await db.queryOne('SELECT * FROM complaint_attachments WHERE id = ?', [
      req.valid.params.id,
    ]);
    if (!row) throw ApiError.notFound('That file does not exist.');

    await workflow.loadVisible(req.user, row.complaint_id);

    const filePath = path.join(config.uploads.dir, row.stored_name);
    if (!fs.existsSync(filePath)) {
      logger.error('Attachment row has no file on disk', { attachmentId: row.id, storedName: row.stored_name });
      throw ApiError.notFound('That file is no longer available.');
    }

    const disposition = req.valid.query.download ? 'attachment' : 'inline';
    const safeName = row.original_name.replace(/["\r\n]/g, '');

    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Content-Length', String(row.size_bytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(row.original_name)}`
    );
    res.setHeader('Cache-Control', 'private, max-age=3600');

    fs.createReadStream(filePath).pipe(res);
  })
);

router.delete(
  '/:id',
  validate({ params: { id: V.id({ required: true }) } }),
  asyncHandler(async (req, res) => {
    const row = await db.queryOne('SELECT * FROM complaint_attachments WHERE id = ?', [
      req.valid.params.id,
    ]);
    if (!row) throw ApiError.notFound('That file does not exist.');

    const complaint = await workflow.loadVisible(req.user, row.complaint_id);
    const manages = isAdmin(req.user) && (seesEverything(req.user) || complaint.created_by === req.user.id);

    if (row.uploaded_by !== req.user.id && !manages) {
      throw ApiError.forbidden('You can only remove files that you uploaded.');
    }

    await db.transaction(async (tx) => {
      await tx.execute('DELETE FROM complaint_attachments WHERE id = ?', [row.id]);
      await tx.execute(
        `INSERT INTO complaint_events (complaint_id, actor_id, event, from_status, to_status, note)
         VALUES (?, ?, 'ATTACHMENT_REMOVED', ?, ?, ?)`,
        [row.complaint_id, req.user.id, complaint.status, complaint.status, row.original_name]
      );
    });

    removeFileQuietly(row.stored_name);
    res.status(204).end();
  })
);

module.exports = router;
