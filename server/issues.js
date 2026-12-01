import { db } from './db.js';

const reference = process.argv[2];

try {
  const result = reference
    ? await db.query('SELECT * FROM support_issues WHERE reference = $1', [reference])
    : await db.query(`SELECT reference, product, summary, created_at
                       FROM support_issues ORDER BY created_at DESC LIMIT 50`);
  console.log(JSON.stringify(result.rows, null, 2));
} catch (error) {
  console.error('Could not retrieve issues:', error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await db.end();
}
