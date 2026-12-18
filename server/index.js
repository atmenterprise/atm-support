import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { db } from './db/index.js';
import { cleanup } from './db/cleanup.js';
import { migrate } from './db/migrate.js';
import { ready } from './lib/auth.js';

// Long-running server for Docker and local use. On Vercel, api/index.js serves the API instead.
const distDir = fileURLToPath(new URL('../dist/', import.meta.url));

try {
  await migrate();
  await cleanup();
  await ready();
  const app = await createApp({ staticDir: distDir });
  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => console.log(`ATM Support listening on port ${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => db.end()));
  }
} catch (error) {
  console.error('Could not start:', error.code ?? error.message);
  await db.end();
  process.exitCode = 1;
}
