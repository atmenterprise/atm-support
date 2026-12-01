import express from 'express';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { products } from '../src/products.js';

const app = express();
const productIds = new Set(products.map(product => product.id));
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const referencePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const field = value => typeof value === 'string' ? value.trim() : '';
const validText = (value, maxLength) => value.length > 0 && value.length <= maxLength && !value.includes('\0');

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

app.post('/api/issues', express.json({ limit: '128kb' }), async (req, res) => {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Submit your report as JSON.' });
  }

  const { reference, product } = req.body ?? {};
  const summary = field(req.body?.summary);
  const description = field(req.body?.description);
  const email = field(req.body?.email);

  if (typeof reference !== 'string' || !referencePattern.test(reference) ||
      !productIds.has(product) || !validText(summary, 160) ||
      !validText(description, 10000) || !validText(email, 254) || !emailPattern.test(email)) {
    return res.status(400).json({ error: 'Choose a product and enter a summary, description, and valid email address.' });
  }

  const values = [reference, product, summary, description, email];
  const inserted = await db.query(
    `INSERT INTO support_issues (reference, product, summary, description, email)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (reference) DO NOTHING`,
    values,
  );

  if (inserted.rowCount === 1) return res.status(201).json({ reference });

  const retry = await db.query(
    `SELECT 1 FROM support_issues
     WHERE reference = $1 AND product = $2 AND summary = $3 AND description = $4 AND email = $5`,
    values,
  );
  if (retry.rowCount === 1) return res.json({ reference });

  return res.status(409).json({ error: 'This reference is already in use. Reload the page before trying again.' });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
app.use((error, _req, res, _next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Your report could not be read.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Your report is too large.' });
  }
  console.error('Request failed:', error.code ?? error.name);
  return res.status(500).json({ error: 'Your report could not be submitted. Please try again.' });
});

try {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => console.log(`ATM Support listening on port ${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => db.end()));
  }
} catch (error) {
  console.error('Could not initialize the issue database:', error.code ?? error.name);
  await db.end();
  process.exitCode = 1;
}
