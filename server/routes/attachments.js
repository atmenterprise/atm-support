import express from 'express';
import { db } from '../db/index.js';
import { isStaff, requireUser } from '../lib/auth.js';
import { verifyAttachment } from '../lib/signed-urls.js';

// Vercel refuses request bodies over 4.5 MB, so uploads stay below that on every host.
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Images are shown inline; everything else downloads. SVG and HTML are refused because they can run script.
const imageSignatures = {
  'image/png': bytes => bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'image/gif': bytes => bytes.subarray(0, 4).toString('latin1') === 'GIF8',
  'image/webp': bytes => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP',
};
const fileTypes = new Set(['text/plain', 'text/csv', 'application/json', 'application/pdf', 'application/zip', 'application/gzip', 'application/x-yaml', 'text/yaml']);

export const isAttachmentId = value => typeof value === 'string' && uuidPattern.test(value);

export function attachmentIds(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20 || !value.every(isAttachmentId)) return null;
  return [...new Set(value)];
}

// Bind the uploader's unbound files to a ticket, and to a comment when given.
export async function bindAttachments(client, ids, { uploaderId, reference, commentId = null }) {
  if (!ids.length) return;
  await client.query(
    `UPDATE attachments SET issue_reference = $1, comment_id = $2
     WHERE id = ANY($3::uuid[]) AND uploader_id = $4 AND issue_reference IS NULL`,
    [reference, commentId, ids, uploaderId],
  );
}

function cleanFilename(raw) {
  let name = '';
  try { name = decodeURIComponent(raw ?? ''); } catch { /* keep empty */ }
  name = name.replace(/[\\/\0-\x1f"]/g, '_').trim().slice(-200);
  return name || 'attachment';
}

export function attachmentRoutes(app, { canAccess }) {
  app.post('/api/attachments', requireUser, express.raw({ type: () => true, limit: MAX_ATTACHMENT_BYTES }), async (req, res) => {
    const contentType = (req.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (data.length === 0) return res.status(400).json({ error: 'The file is empty.' });
    if (imageSignatures[contentType] ? !imageSignatures[contentType](data) : !fileTypes.has(contentType)) {
      return res.status(415).json({ error: 'Upload a PNG, JPEG, GIF or WebP image, or a text, log, JSON, YAML, CSV, PDF or ZIP file.' });
    }

    const filename = cleanFilename(req.get('x-filename'));
    const { rows } = await db.query(
      `INSERT INTO attachments (uploader_id, filename, content_type, size, data)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.user.id, filename, contentType, data.length, data],
    );
    const id = rows[0].id;
    res.status(201).json({ attachment: { id, url: `/api/attachments/${id}`, filename, contentType, size: data.length } });
  });

  // The AI agent reads attachments through short-lived signed links, without a user session.
  // See server/lib/signed-urls.js. Anything wrong answers the same 404, so links can't be probed.
  app.get('/api/agent/attachments/:id', async (req, res) => {
    const { id } = req.params;
    if (!isAttachmentId(id) || !verifyAttachment(id, req.query.expires, req.query.sig)) {
      return res.status(404).json({ error: 'File not found.' });
    }
    const { rows } = await db.query('SELECT content_type, data FROM attachments WHERE id = $1', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'File not found.' });
    res.set({
      'Content-Type': rows[0].content_type,
      'Content-Disposition': 'attachment',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    res.send(rows[0].data);
  });

  app.get('/api/attachments/:id', requireUser, async (req, res) => {
    if (!isAttachmentId(req.params.id)) return res.status(404).json({ error: 'File not found.' });
    const { rows } = await db.query(
      `SELECT a.filename, a.content_type, a.data, a.uploader_id, a.issue_reference, c.kind,
              i.user_id, i.email
       FROM attachments a
       LEFT JOIN support_issues i ON i.reference = a.issue_reference
       LEFT JOIN ticket_comments c ON c.id = a.comment_id
       WHERE a.id = $1`,
      [req.params.id],
    );
    const file = rows[0];
    const allowed = file && (file.issue_reference
      ? canAccess(req.user, file) && (file.kind !== 'note' || isStaff(req.user))
      : file.uploader_id === req.user.id);
    if (!allowed) return res.status(404).json({ error: 'File not found.' });

    const inline = Boolean(imageSignatures[file.content_type]);
    res.set({
      'Content-Type': file.content_type,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    });
    res.send(file.data);
  });
}
