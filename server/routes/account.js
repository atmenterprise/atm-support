import express from 'express';
import { db } from '../db/index.js';
import { clearAuthCookie, requireUser, signInAvailable } from '../lib/auth.js';

const field = value => typeof value === 'string' ? value.trim() : '';

export function accountRoutes(app, { activeProductIds }) {
  // Signing in and out happens with Neon Auth in the browser. This only forgets the attachment cookie.
  app.delete('/api/session', (req, res) => {
    clearAuthCookie(req, res);
    res.json({ ok: true });
  });

  function settingsFor(user) {
    const { defaultProduct = '', ticketUpdates = true } = user.settings ?? {};
    return {
      displayName: user.displayName ?? '',
      email: user.email,
      defaultProduct: activeProductIds.has(defaultProduct) ? defaultProduct : '',
      ticketUpdates,
    };
  }

  // The signed-in user as the browser sees it, settings included.
  const sessionUser = user => user && { id: user.id, role: user.role, ...settingsFor(user) };

  app.get('/api/session', (req, res) => res.json({ user: sessionUser(req.user), authState: req.authState, signInAvailable }));

  app.get('/api/settings', requireUser, (req, res) => res.json({ settings: settingsFor(req.user) }));

  app.put('/api/settings', requireUser, express.json({ limit: '8kb' }), async (req, res) => {
    const displayName = field(req.body?.displayName);
    const defaultProduct = field(req.body?.defaultProduct);
    const ticketUpdates = req.body?.ticketUpdates;

    if (displayName.length > 80 || displayName.includes('\0') ||
        (defaultProduct && !activeProductIds.has(defaultProduct)) || typeof ticketUpdates !== 'boolean') {
      return res.status(400).json({ error: 'Check your settings and try again.' });
    }

    const { rows } = await db.query(
      `UPDATE users SET display_name = NULLIF($2, ''), settings = settings || $3::jsonb
       WHERE id = $1
       RETURNING id, email, display_name AS "displayName", role, settings`,
      [req.user.id, displayName, JSON.stringify({ defaultProduct, ticketUpdates })],
    );
    res.json({ settings: settingsFor(rows[0]) });
  });
}
