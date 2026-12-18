import { db } from '../db/index.js';

const statuses = ['new', 'open', 'pending', 'on_hold', 'solved', 'closed'];
const [reference, flag, status] = process.argv.slice(2);

try {
  let result;
  if (flag === '--status') {
    if (!statuses.includes(status)) throw new Error(`Status must be one of: ${statuses.join(', ')}.`);
    result = await db.query(
      'UPDATE support_issues SET status = $2 WHERE reference = $1 RETURNING reference, status',
      [reference, status],
    );
    if (result.rowCount === 0) throw new Error('No issue has that reference.');
  } else if (reference) {
    result = await db.query('SELECT * FROM support_issues WHERE reference = $1', [reference]);
  } else {
    result = await db.query(`SELECT number, reference, product, severity, summary, status, created_at
                             FROM support_issues ORDER BY created_at DESC LIMIT 50`);
  }
  console.log(JSON.stringify(result.rows, null, 2));
} catch (error) {
  console.error('Could not retrieve issues:', error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
