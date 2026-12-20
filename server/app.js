import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { agentRetention, fetchReport } from './assist/agent.js';
import { db } from './db/index.js';
import { cleanup } from './db/cleanup.js';
import { attachUser, devRoutes, ready } from './lib/auth.js';
import { loadKnowledgeBase, loadProducts } from './lib/catalog.js';
import { InputError } from './lib/errors.js';
import { ADMIN_EMAIL, sendMail } from './lib/mailer.js';
import { authProxyRoutes } from './lib/neon-auth.js';
import { accountRoutes } from './routes/account.js';
import { adminRoutes } from './routes/admin.js';
import { assistantRoutes } from './routes/assistant.js';
import { attachmentRoutes, MAX_ATTACHMENT_BYTES } from './routes/attachments.js';
import { canAccess, ticketRoutes } from './routes/tickets.js';

const sha256 = value => createHash('sha256').update(value).digest();

// Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Without the secret the endpoint is off.
function cronAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(sha256(req.get('authorization') ?? ''), sha256(`Bearer ${secret}`));
}

/*
 * Builds the API. It doesn't listen on a port or touch the database schema, so the
 * same app runs behind `node server/index.js` (Docker, local) and as the Vercel
 * function in api/index.js.
 *
 * staticDir: when given, also serves the built frontend and its client-side routes.
 * On Vercel the CDN serves the frontend instead.
 */
export async function createApp({ staticDir } = {}) {
  const products = await loadProducts();
  const activeProductIds = new Set(products.filter(product => product.active).map(product => product.id));
  const articles = await loadKnowledgeBase(new Set(products.map(product => product.id)));
  const articleIndex = articles.map(({ html: _html, ...meta }) => meta);

  const app = express();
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

  app.get('/api/cron/cleanup', async (req, res) => {
    if (!cronAuthorized(req)) return res.status(404).json({ error: 'Endpoint not found.' });
    const deleted = await cleanup();
    // The AI agent's runs hold the same conversations, so they go on the same schedule.
    try {
      const agent = await agentRetention();
      if (agent) deleted.agentRunEntries = agent.deleted;
    } catch (error) {
      console.error('AI agent retention failed:', error.message);
      deleted.agentRunEntries = 'failed';
    }
    res.json({ deleted });
  });

  // Mondays: the AI agent's "not covered" report, to the admin, to fill gaps in its knowledge.
  app.get('/api/cron/agent-report', async (req, res) => {
    if (!cronAuthorized(req)) return res.status(404).json({ error: 'Endpoint not found.' });
    let report;
    try {
      report = await fetchReport(7);
    } catch (error) {
      console.error('Could not fetch the AI agent report:', error.message);
      return res.status(502).json({ error: 'The AI agent could not be reached.' });
    }
    if (!report) return res.json({ sent: false, reason: 'The AI agent is not set up, or keeps no runs.' });
    const sent = await sendMail({
      to: ADMIN_EMAIL,
      subject: 'ATM Assist: questions it could not answer this week',
      text: report.markdown,
    });
    res.json({ sent, products: report.products.length });
  });

  app.get('/api/products', (_req, res) => res.json({ products }));

  // Sign-up, sign-in and sessions, proxied to Neon Auth so its cookies stay on this origin.
  authProxyRoutes(app);

  // Everything below can depend on the users that initialization creates.
  app.use('/api', async (_req, _res, next) => {
    await ready();
    next();
  });
  app.use('/api', attachUser);
  app.use('/api/dev', express.json({ limit: '1kb' }));
  devRoutes(app);

  // The knowledge base is for signed-in users only.
  const requireReader = (req, res, next) =>
    req.user ? next() : res.status(401).json({ error: 'Sign in to read the knowledge base.' });

  app.get('/api/kb', requireReader, (_req, res) => res.json({ articles: articleIndex }));

  app.get('/api/kb/:slug', requireReader, (req, res) => {
    const article = articles.find(item => item.slug === req.params.slug);
    if (!article) return res.status(404).json({ error: 'Article not found.' });
    res.json({ article });
  });

  accountRoutes(app, { activeProductIds });
  adminRoutes(app);
  attachmentRoutes(app, { canAccess });
  const { createTicket } = ticketRoutes(app, { products, activeProductIds, articles });
  assistantRoutes(app, { products, articles, createTicket });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

  if (staticDir) {
    app.use(express.static(staticDir));
    // Client-side routes such as /tickets and /kb/<slug> are served by the single-page app.
    // Paths with a file extension are left to 404 so a missing asset doesn't load the page instead.
    app.get(/^[^.]*$/, (_req, res) => res.sendFile('index.html', { root: staticDir }));
  }

  app.use((error, _req, res, _next) => {
    if (error instanceof InputError) return res.status(400).json({ error: error.message });
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Your request could not be read.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: `That’s too large. Files can be up to ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB.` });
    }
    console.error('Request failed:', error.code ?? error.name, error.code ? '' : error.message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
