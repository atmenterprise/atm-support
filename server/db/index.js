import pg from 'pg';

// Hosted databases (Neon, Supabase, Vercel Postgres) hand out a connection URL. Without one,
// pg reads the standard PGHOST, PGDATABASE, PGUSER and PGPASSWORD variables, as Docker Compose sets them.
const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;

// A serverless function serves one request at a time per instance, and many instances can run
// at once, so each keeps only a few connections and lets idle ones go quickly.
const serverless = Boolean(process.env.VERCEL);

export const db = new pg.Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
  statement_timeout: 5000,
  max: serverless ? 3 : 10,
  idleTimeoutMillis: serverless ? 5000 : 10000,
});
db.on('error', error => console.error('Idle database connection failed:', error.code));
