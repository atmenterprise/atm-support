import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { db } from './index.js';

// Arbitrary key that serializes concurrent migrations, such as two deployments building at once.
const MIGRATION_LOCK = 4_210_917;

// Applies schema.sql. Every statement in it is safe to run again.
export async function migrate() {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const client = await db.connect();
  try {
    // DDL can take longer than the 5-second statement timeout set for requests.
    await client.query('SET statement_timeout = 0');
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    await client.query(schema);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// npm run migrate: also run by the Vercel build before the frontend is built.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await migrate();
    console.log('Database schema is up to date.');
  } catch (error) {
    console.error('Could not migrate the database:', error.code ?? error.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
