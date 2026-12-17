import express from 'express';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { attachUser, devRoutes, initAuth, requireUser, signInAvailable } from './auth.js';
import { attachmentRoutes } from './attachments.js';
import { loadKnowledgeBase, loadProducts } from './catalog.js';
import { canAccess, ticketRoutes } from './tickets.js';

const products = await loadProducts();
const activeProductIds = new Set(products.filter(product => product.active).map(product => product.id));
const articles = await loadKnowledgeBase(new Set(products.map(product => product.id)));
const articleIndex = articles.map(({ html: _html, ...meta }) => meta);

const app = express();
const distDir = fileURLToPath(new URL('../dist/', import.meta.url));
const field = value => typeof value === 'string' ? value.trim() : '';

app.disable('x-powered-by');
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    await db.query('SELECT 1 FROM support_issues LIMIT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.get('/api/products', (_req, res) => res.json({ products }));

app.get('/api/kb', (_req, res) => res.json({ articles: articleIndex }));

app.get('/api/kb/:slug', (req, res) => {
  const article = articles.find(item => item.slug === req.params.slug);
  if (!article) return res.status(404).json({ error: 'Article not found.' });
  res.json({ article });
});

app.use('/api', attachUser);
app.use('/api/dev', express.json({ limit: '1kb' }));
devRoutes(app);

app.post('/api/session', (_req, res) => res.status(501).json({ error: 'Sign-in isn’t available yet.' }));
app.delete('/api/session', (_req, res) => res.status(501).json({ error: 'Sign-out isn’t available yet.' }));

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

app.get('/api/session', (req, res) => res.json({ user: sessionUser(req.user), signInAvailable }));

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

attachmentRoutes(app, { canAccess });
ticketRoutes(app, { products, activeProductIds, articles });

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
app.use(express.static(distDir));
// Client-side routes such as /tickets and /kb/<slug> are served by the single-page app.
// Paths with a file extension are left to 404 so a missing asset doesn't load the page instead.
app.get(/^[^.]*$/, (_req, res) => res.sendFile('index.html', { root: distDir }));
app.use((error, _req, res, _next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Your request could not be read.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That’s too large. Files can be up to 5 MB.' });
  }
  console.error('Request failed:', error.code ?? error.name);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

try {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await initAuth();
  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => console.log(`ATM Support listening on port ${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => db.end()));
  }
} catch (error) {
  console.error('Could not initialize the database:', error.code ?? error.message);
  await db.end();
  process.exitCode = 1;
}
