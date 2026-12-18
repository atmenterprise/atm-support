import { db } from '../db/index.js';

// npm run users                                   list users
// npm run users -- <email> --role agent [--name "Ada Lovelace"]   add a user or change their role
const roles = ['customer', 'agent', 'admin'];
const [email, ...rest] = process.argv.slice(2);
const option = name => {
  const index = rest.indexOf(`--${name}`);
  return index === -1 ? undefined : rest[index + 1];
};

try {
  let result;
  if (email) {
    const role = option('role');
    const name = option('name');
    if (role !== undefined && !roles.includes(role)) throw new Error(`Role must be one of: ${roles.join(', ')}.`);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Give a valid email address.');
    result = await db.query(
      `INSERT INTO users (email, role, display_name) VALUES ($1, COALESCE($2, 'customer'), $3)
       ON CONFLICT ((lower(email))) DO UPDATE
         SET role = COALESCE($2, users.role), display_name = COALESCE($3, users.display_name)
       WHERE users.role <> 'bot'
       RETURNING email, display_name, role`,
      [email, role ?? null, name ?? null],
    );
  } else {
    result = await db.query(`SELECT email, display_name, role, created_at FROM users WHERE role <> 'bot' ORDER BY role, email`);
  }
  console.log(JSON.stringify(result.rows, null, 2));
} catch (error) {
  console.error('Could not update users:', error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
