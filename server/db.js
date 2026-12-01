import pg from 'pg';

export const db = new pg.Pool({ connectionTimeoutMillis: 5000, statement_timeout: 5000 });
db.on('error', error => console.error('Idle database connection failed:', error.code));
