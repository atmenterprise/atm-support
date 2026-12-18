import express from 'express';
import { db } from '../db/index.js';
import { botUserId, isStaff, requireStaff, requireSubmitter, requireUser, STAFF_ROLES } from '../lib/auth.js';
import { attachmentIds, bindAttachments } from './attachments.js';
import { triageNote, welcomeReply } from '../assist/replies.js';
import { ticketCreatedEmail } from '../lib/emails.js';
import { check } from '../lib/errors.js';
import { sendInBackground } from '../lib/mailer.js';

export const STATUSES = { new: 'New', open: 'Open', pending: 'Pending', on_hold: 'On-hold', solved: 'Solved', closed: 'Closed' };
export const SEVERITIES = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
export const TYPES = { question: 'Question', problem: 'Problem', incident: 'Incident', feature_request: 'Feature request' };

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const referencePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const githubPattern = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/(issues|pull)\/\d+\/?$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const field = value => typeof value === 'string' ? value.trim() : '';
const validText = (value, maxLength) => value.length > 0 && value.length <= maxLength && !value.includes('\0');


// A ticket belongs to the user who raised it while signed in. Reports sent before
// the user had an account are matched by contact email, which relies on the
// identity provider verifying email addresses once authentication exists.
export function canAccess(user, ticket) {
  if (!user) return false;
  if (isStaff(user)) return true;
  return ticket.user_id === user.id || (!ticket.user_id && ticket.email.toLowerCase() === user.email.toLowerCase());
}

const displayName = user => user.displayName || user.display_name || user.email.split('@')[0];

const ticketSelect = `
  SELECT i.*, a.display_name AS assignee_name, a.email AS assignee_email, r.display_name AS requester_name
  FROM support_issues i
  LEFT JOIN users a ON a.id = i.assignee_id
  LEFT JOIN users r ON r.id = i.user_id`;

function ticketJson(row, { full = false } = {}) {
  return {
    number: Number(row.number),
    reference: row.reference,
    summary: row.summary,
    ...(full && { description: row.description }),
    status: row.status,
    type: row.type,
    severity: row.severity,
    product: row.product,
    version: row.product_version ?? '',
    githubLinks: row.github_links,
    requester: { name: row.requester_name || row.email.split('@')[0], email: row.email },
    assignee: row.assignee_id ? { id: row.assignee_id, name: row.assignee_name || row.assignee_email.split('@')[0] } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function githubLinks(value) {
  if (value === undefined) return [];
  check(Array.isArray(value) && value.length <= 10, 'Link up to 10 GitHub issues or pull requests.');
  const links = [...new Set(value.map(field).filter(Boolean))];
  check(links.every(link => githubPattern.test(link)), 'GitHub links must look like https://github.com/owner/repo/issues/123.');
  return links;
}

const version = value => {
  const text = field(value);
  check(text.length <= 40 && !text.includes('\0'), 'Keep the version under 40 characters.');
  return text || null;
};

async function staffUser(id) {
  if (id === null || id === '') return null;
  check(typeof id === 'string' && uuidPattern.test(id), 'Choose a support team member to assign.');
  const { rows } = await db.query(`SELECT id, email, display_name FROM users WHERE id = $1 AND role = ANY($2)`, [id, [...STAFF_ROLES]]);
  check(rows[0], 'Choose a support team member to assign.');
  return rows[0];
}

async function inTransaction(work) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

const addComment = async (client, reference, authorId, kind, body) => (await client.query(
  `INSERT INTO ticket_comments (issue_reference, author_id, kind, body) VALUES ($1, $2, $3, $4) RETURNING id`,
  [reference, authorId, kind, body],
)).rows[0].id;

export function ticketRoutes(app, { products, activeProductIds, articles }) {
  const productName = id => products.find(product => product.id === id)?.name ?? id;

  async function loadTicket(number) {
    if (!/^\d{1,12}$/.test(number)) return null;
    const { rows } = await db.query(`${ticketSelect} WHERE i.number = $1`, [number]);
    return rows[0] ?? null;
  }

  // Loads the ticket in :number and checks the user may see it.
  async function ticketParam(req, res, next) {
    const row = await loadTicket(req.params.number);
    if (!row || !canAccess(req.user, row)) return res.status(404).json({ error: 'Ticket not found.' });
    req.ticket = row;
    next();
  }

  async function conversation(ticket, user) {
    const staff = isStaff(user);
    const [comments, files] = await Promise.all([
      db.query(
        `SELECT c.id, c.kind, c.body, c.created_at, u.id AS author_id, u.display_name, u.email, u.role
         FROM ticket_comments c LEFT JOIN users u ON u.id = c.author_id
         WHERE c.issue_reference = $1 AND ($2 OR c.kind = 'reply')
         ORDER BY c.created_at, c.id`,
        [ticket.reference, staff],
      ),
      db.query(
        `SELECT a.id, a.filename, a.content_type, a.size, a.comment_id
         FROM attachments a LEFT JOIN ticket_comments c ON c.id = a.comment_id
         WHERE a.issue_reference = $1 AND ($2 OR c.kind IS NULL OR c.kind = 'reply')
         ORDER BY a.created_at`,
        [ticket.reference, staff],
      ),
    ]);
    const attachmentsFor = commentId => files.rows
      .filter(file => (file.comment_id === null ? null : Number(file.comment_id)) === commentId)
      .map(file => ({ id: file.id, url: `/api/attachments/${file.id}`, filename: file.filename, contentType: file.content_type, size: file.size }));

    const requester = { name: ticket.requester_name || ticket.email.split('@')[0], role: 'customer', isRequester: true };
    return [
      { id: 'opening', kind: 'reply', body: ticket.description, createdAt: ticket.created_at, author: requester, attachments: attachmentsFor(null) },
      ...comments.rows.map(row => ({
        id: Number(row.id),
        kind: row.kind,
        body: row.body,
        createdAt: row.created_at,
        author: row.author_id
          ? { name: displayName(row), role: row.role, isRequester: row.author_id === ticket.user_id }
          : { name: 'Former user', role: 'customer' },
        attachments: attachmentsFor(Number(row.id)),
      })),
    ];
  }

  async function ticketResponse(row, user) {
    return { ticket: ticketJson(row, { full: true }), conversation: await conversation(row, user) };
  }

  app.get('/api/agents', requireStaff, async (_req, res) => {
    const { rows } = await db.query(
      `SELECT id, email, display_name, role FROM users WHERE role = ANY($1) ORDER BY coalesce(display_name, email)`,
      [[...STAFF_ROLES]],
    );
    res.json({ agents: rows.map(row => ({ id: row.id, name: displayName(row), email: row.email, role: row.role })) });
  });

  app.get('/api/tickets', requireUser, async (req, res) => {
    const staff = isStaff(req.user);
    const { rows } = await db.query(
      `${ticketSelect}
       WHERE $1 OR i.user_id = $2 OR (i.user_id IS NULL AND lower(i.email) = lower($3))
       ORDER BY i.updated_at DESC LIMIT 500`,
      [staff, req.user.id, req.user.email],
    );
    res.json({ tickets: rows.map(row => ticketJson(row)) });
  });

  app.get('/api/tickets/:number', requireUser, ticketParam, async (req, res) => {
    res.json(await ticketResponse(req.ticket, req.user));
  });

  /*
   * Creates a ticket from the request form or from ATM Assist. Returns { number, created },
   * or null when the reference belongs to a different ticket.
   * welcome: the bot's first public reply; notes: internal notes from the bot.
   * Staff using the request form log tickets on behalf of a customer, so the email comes
   * from the form. In ATM Assist, every signed-in user files for themselves.
   */
  async function createTicket(body, user, { welcome, notes = [] } = {}) {
    const staff = isStaff(user);
    const onBehalf = staff && !welcome;

    const reference = body.reference;
    const summary = field(body.summary);
    const description = field(body.description);
    const email = user && !onBehalf ? user.email : field(body.email);
    const severity = body.severity ?? 'medium';
    const type = body.type ?? 'problem';

    check(typeof reference === 'string' && referencePattern.test(reference), 'Reload the page and try again.');
    check(activeProductIds.has(body.product), 'Choose the product that’s affected.');
    check(validText(summary, 160), 'Enter a subject of up to 160 characters.');
    check(validText(description, 10000), 'Describe the issue in up to 10,000 characters.');
    check(validText(email, 254) && emailPattern.test(email), 'Enter a valid email address.');
    check(Object.hasOwn(SEVERITIES, severity), 'Choose a severity.');
    check(Object.hasOwn(TYPES, type), 'Choose a ticket type.');
    const links = githubLinks(body.githubLinks);
    const productVersion = version(body.version);
    const files = attachmentIds(body.attachments);
    check(files, 'Some attachments could not be found. Upload them again.');
    check(!files.length || user, 'Sign in to attach files.');
    const assignee = staff ? await staffUser(body.assigneeId ?? null) : null;

    const result = await inTransaction(async client => {
      const inserted = await client.query(
        `INSERT INTO support_issues
           (reference, product, summary, description, email, user_id, severity, type, product_version, github_links, assignee_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (reference) DO NOTHING
         RETURNING number`,
        [reference, body.product, summary, description, email, onBehalf ? null : user?.id ?? null,
          severity, type, productVersion, links, assignee?.id ?? null, assignee ? 'open' : 'new'],
      );
      if (inserted.rowCount === 0) {
        // A retry of the same request returns the ticket it already created.
        const retry = await client.query(
          `SELECT number FROM support_issues WHERE reference = $1 AND summary = $2 AND description = $3 AND lower(email) = lower($4)`,
          [reference, summary, description, email],
        );
        return retry.rows[0] ? { number: Number(retry.rows[0].number), created: false } : null;
      }

      const number = Number(inserted.rows[0].number);
      if (user) await bindAttachments(client, files, { uploaderId: user.id, reference });
      if (onBehalf) await addComment(client, reference, user.id, 'event', `Created on behalf of ${email}`);
      if (assignee) await addComment(client, reference, user.id, 'event', `Assigned to ${displayName(assignee)}`);
      await addComment(client, reference, botUserId, 'reply', welcome
        ? welcome(number)
        : welcomeReply({ number, product: body.product, summary, description }, articles, productName(body.product)));
      for (const note of notes) await addComment(client, reference, botUserId, 'note', note);
      return { number, created: true };
    });

    // Tell the admin about each new ticket, once: a retried request doesn't send again.
    if (result?.created) {
      sendInBackground(ticketCreatedEmail({
        number: result.number, summary, description, email,
        productName: productName(body.product), version: productVersion,
        typeLabel: TYPES[type], severityLabel: SEVERITIES[severity],
        source: welcome ? 'ATM Assist conversation' : staff ? `Logged by ${displayName(user)}` : user ? 'Request form (signed in)' : 'Request form',
      }));
    }
    return result;
  }

  app.post('/api/tickets', requireSubmitter, express.json({ limit: '128kb' }), async (req, res) => {
    if (!req.is('application/json')) return res.status(415).json({ error: 'Submit your request as JSON.' });
    const result = await createTicket(req.body ?? {}, req.user);
    if (!result) return res.status(409).json({ error: 'This reference is already in use. Reload the page before trying again.' });
    res.status(result.created ? 201 : 200).json({ reference: req.body.reference, number: result.number });
  });

  app.patch('/api/tickets/:number', requireUser, ticketParam, express.json({ limit: '16kb' }), async (req, res) => {
    const staff = isStaff(req.user);
    const ticket = req.ticket;
    const body = req.body ?? {};
    const sets = [];
    const values = [];
    const events = [];
    const set = (column, value) => { values.push(value); sets.push(`${column} = $${values.length}`); };

    // Requesters may keep their version and GitHub links up to date. The support team may change anything.
    const allowed = staff
      ? ['status', 'severity', 'type', 'product', 'version', 'githubLinks', 'assigneeId']
      : ['version', 'githubLinks'];
    const unknown = Object.keys(body).filter(key => !allowed.includes(key));
    if (unknown.length) return res.status(403).json({ error: 'You can’t change those fields.' });

    const labelled = (key, labels, label, column = key) => {
      if (body[key] === undefined || body[key] === ticket[column]) return;
      check(Object.hasOwn(labels, body[key]), `Choose a valid ${label.toLowerCase()}.`);
      set(column, body[key]);
      events.push(`${label} changed from ${labels[ticket[column]] ?? ticket[column]} to ${labels[body[key]]}`);
    };
    labelled('status', STATUSES, 'Status');
    labelled('severity', SEVERITIES, 'Severity');
    labelled('type', TYPES, 'Type');

    if (body.product !== undefined && body.product !== ticket.product) {
      check(activeProductIds.has(body.product), 'Choose an active product.');
      set('product', body.product);
      events.push(`Product changed from ${productName(ticket.product)} to ${productName(body.product)}`);
    }
    if (body.version !== undefined) {
      const next = version(body.version);
      if (next !== ticket.product_version) {
        set('product_version', next);
        events.push(next ? `Version set to ${next}` : 'Version cleared');
      }
    }
    if (body.githubLinks !== undefined) {
      const next = githubLinks(body.githubLinks);
      const added = next.filter(link => !ticket.github_links.includes(link));
      const removed = ticket.github_links.filter(link => !next.includes(link));
      if (added.length || removed.length) {
        set('github_links', next);
        for (const link of added) events.push(`Linked GitHub ${link}`);
        for (const link of removed) events.push(`Unlinked GitHub ${link}`);
      }
    }
    if (body.assigneeId !== undefined && (body.assigneeId || null) !== ticket.assignee_id) {
      const assignee = await staffUser(body.assigneeId);
      set('assignee_id', assignee?.id ?? null);
      events.push(assignee ? `Assigned to ${displayName(assignee)}` : 'Unassigned');
    }

    if (sets.length) {
      await inTransaction(async client => {
        values.push(ticket.reference);
        await client.query(`UPDATE support_issues SET ${sets.join(', ')}, updated_at = now() WHERE reference = $${values.length}`, values);
        for (const event of events) await addComment(client, ticket.reference, req.user.id, 'event', event);
      });
    }
    res.json(await ticketResponse(await loadTicket(req.params.number), req.user));
  });

  app.post('/api/tickets/:number/comments', requireUser, ticketParam, express.json({ limit: '64kb' }), async (req, res) => {
    const staff = isStaff(req.user);
    const ticket = req.ticket;
    const text = field(req.body?.body);
    const kind = req.body?.kind ?? 'reply';
    const files = attachmentIds(req.body?.attachments);

    check(validText(text, 20000), 'Write a message of up to 20,000 characters.');
    check(kind === 'reply' || (staff && kind === 'note'), 'Only the support team can add internal notes.');
    check(files, 'Some attachments could not be found. Upload them again.');
    if (!staff && ticket.status === 'closed') {
      return res.status(409).json({ error: 'This ticket is closed. Submit a new request and mention its number.' });
    }

    // Staff choose the status to submit as. A requester's reply reopens a ticket that was waiting on them or solved.
    let status = ticket.status;
    if (staff && req.body?.status !== undefined) {
      check(Object.hasOwn(STATUSES, req.body.status), 'Choose a valid status.');
      status = req.body.status;
    } else if (staff && kind === 'reply' && ticket.status === 'new') status = 'open';
    else if (!staff && ['pending', 'solved'].includes(ticket.status)) status = 'open';
    // A public reply from an unassigned ticket's first responder assigns it to them.
    const assign = staff && kind === 'reply' && !ticket.assignee_id;

    await inTransaction(async client => {
      const commentId = await addComment(client, ticket.reference, req.user.id, kind, text);
      await bindAttachments(client, files, { uploaderId: req.user.id, reference: ticket.reference, commentId });
      if (status !== ticket.status) {
        await addComment(client, ticket.reference, req.user.id, 'event', `Status changed from ${STATUSES[ticket.status]} to ${STATUSES[status]}`);
      }
      if (assign) await addComment(client, ticket.reference, req.user.id, 'event', `Assigned to ${displayName(req.user)}`);
      await client.query(
        `UPDATE support_issues SET status = $2, assignee_id = CASE WHEN $3 THEN $4::uuid ELSE assignee_id END, updated_at = now()
         WHERE reference = $1`,
        [ticket.reference, status, assign, req.user.id],
      );
    });
    res.status(201).json(await ticketResponse(await loadTicket(req.params.number), req.user));
  });

  // Asks ATM Assist for an internal triage note.
  app.post('/api/tickets/:number/assist', requireStaff, ticketParam, async (req, res) => {
    const current = ticketJson(req.ticket, { full: true });
    const comments = await conversation(req.ticket, req.user);
    await db.query(
      `INSERT INTO ticket_comments (issue_reference, author_id, kind, body) VALUES ($1, $2, 'note', $3)`,
      [req.ticket.reference, botUserId, triageNote(current, articles, comments)],
    );
    res.status(201).json(await ticketResponse(req.ticket, req.user));
  });

  return { createTicket };
}
