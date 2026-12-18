import express from 'express';
import { db } from '../db/index.js';
import { accessColumn, requireAdmin, ROLES, STAFF_ROLES } from '../lib/auth.js';
import { accessApprovedEmail, accessDeniedEmail, roleApprovedAdminEmail, roleApprovedEmail } from '../lib/emails.js';
import { sendInBackground } from '../lib/mailer.js';

/*
 * The Users page, for administrators: review new accounts and manage roles.
 *
 *   customer  a guest: signs in, follows earlier requests. New accounts start here.
 *   paid      a paying customer: also uses ATM Assist and raises tickets.
 *   agent     the support team: works every ticket.
 *   admin     an agent who also manages users.
 *
 * Every change records who reviewed the account and when. Emails go out after the
 * change is saved; a failed email never undoes it.
 */
const listColumns = `u.id, u.email, u.display_name AS "displayName", u.role, ${accessColumn.replaceAll(/\b(role|access_decision|auth_id)\b/g, 'u.$1')} AS access,
  u.created_at AS "createdAt", u.signed_up_at AS "signedUpAt", u.reviewed_at AS "reviewedAt",
  COALESCE(r.display_name, r.email) AS "reviewedBy"`;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function adminRoutes(app) {
  app.use('/api/admin', requireAdmin);

  app.get('/api/admin/users', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT ${listColumns}
       FROM users u LEFT JOIN users r ON r.id = u.reviewed_by
       WHERE u.role <> 'bot'
       ORDER BY (u.role = 'customer' AND u.access_decision IS NULL AND u.auth_id IS NOT NULL) DESC,
                COALESCE(u.signed_up_at, u.created_at) DESC
       LIMIT 1000`,
    );
    res.json({ users: rows });
  });

  // Loads the target, refusing the bot and the admin's own account (so nobody locks themselves out).
  async function target(req, res) {
    if (!uuidPattern.test(req.params.id)) {
      res.status(404).json({ error: 'User not found.' });
      return null;
    }
    if (req.params.id === req.user.id) {
      res.status(400).json({ error: 'You can’t change your own access. Ask another administrator.' });
      return null;
    }
    const { rows } = await db.query(`SELECT id, email, display_name AS "displayName", role, ${accessColumn} AS access FROM users WHERE id = $1 AND role <> 'bot'`, [req.params.id]);
    if (!rows[0]) res.status(404).json({ error: 'User not found.' });
    return rows[0] ?? null;
  }

  async function updated(id) {
    const { rows } = await db.query(`SELECT ${listColumns} FROM users u LEFT JOIN users r ON r.id = u.reviewed_by WHERE u.id = $1`, [id]);
    return rows[0];
  }

  // Sets a role. Approving a pending account as `paid` is the usual case.
  app.put('/api/admin/users/:id/role', express.json({ limit: '1kb' }), async (req, res) => {
    const role = req.body?.role;
    if (!ROLES.includes(role)) return res.status(400).json({ error: `Choose a role: ${ROLES.join(', ')}.` });
    const before = await target(req, res);
    if (!before) return;

    await db.query(
      `UPDATE users SET role = $2, access_decision = 'approved', reviewed_at = now(), reviewed_by = $3 WHERE id = $1`,
      [before.id, role, req.user.id],
    );
    const user = await updated(before.id);

    if (role !== before.role) {
      if (role === 'paid') sendInBackground(accessApprovedEmail(user));
      else if (STAFF_ROLES.has(role)) sendInBackground(roleApprovedEmail(user), roleApprovedAdminEmail(user, before.role));
    }
    res.json({ user });
  });

  // Closes a guest's request for access. Paid and staff accounts are changed with a role instead.
  app.post('/api/admin/users/:id/deny', async (req, res) => {
    const before = await target(req, res);
    if (!before) return;
    if (before.role !== 'customer') return res.status(409).json({ error: 'Only guest accounts can be denied. Change the role to guest first.' });

    await db.query(
      `UPDATE users SET access_decision = 'denied', reviewed_at = now(), reviewed_by = $2 WHERE id = $1`,
      [before.id, req.user.id],
    );
    const user = await updated(before.id);
    if (before.access !== 'denied') sendInBackground(accessDeniedEmail(user));
    res.json({ user });
  });

  /*
   * Deletes a portal account. Their tickets stay (matched to their email, with the
   * account cleared), comments show as from a former user, and their ATM Assist
   * conversations go. Their Neon sign-in isn't removed: if they sign in again they
   * come back as a new account waiting for approval, which can then be denied.
   */
  app.delete('/api/admin/users/:id', async (req, res) => {
    const user = await target(req, res);
    if (!user) return;
    await db.query(`DELETE FROM users WHERE id = $1 AND role <> 'bot'`, [user.id]);
    res.json({ deleted: user.id });
  });
}
