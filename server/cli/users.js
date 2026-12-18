import { db } from '../db/index.js';
import { roleApprovedAdminEmail, roleApprovedEmail } from '../lib/emails.js';
import { mailEnabled, sendMail } from '../lib/mailer.js';

// npm run users                                   list users
// npm run users -- <email> --role agent [--name "Ada Lovelace"]   add a user or change their role
// npm run users -- <email> --role paid                            let a paying customer raise tickets
//
// Giving someone a support role (agent or admin) emails them and the admin, when SMTP is set up.
const roles = ['customer', 'paid', 'agent', 'admin'];
const staffRoles = new Set(['agent', 'admin']);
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

    const before = await db.query(`SELECT role FROM users WHERE lower(email) = lower($1)`, [email]);
    const previousRole = before.rows[0]?.role ?? null;

    result = await db.query(
      `INSERT INTO users (email, role, display_name) VALUES ($1, COALESCE($2, 'customer'), $3)
       ON CONFLICT ((lower(email))) DO UPDATE
         SET role = COALESCE($2, users.role), display_name = COALESCE($3, users.display_name)
       WHERE users.role <> 'bot'
       RETURNING email, display_name, role`,
      [email, role ?? null, name ?? null],
    );

    const updated = result.rows[0];
    if (updated && staffRoles.has(updated.role) && updated.role !== previousRole) {
      const user = { email: updated.email, displayName: updated.display_name, role: updated.role };
      if (mailEnabled) {
        const sent = await Promise.all([sendMail(roleApprovedEmail(user)), sendMail(roleApprovedAdminEmail(user, previousRole))]);
        console.error(sent.every(Boolean) ? 'Emailed the new team member and the admin.' : 'The role changed, but an email could not be sent.');
      } else {
        console.error('The role changed. No email was sent: set SMTP_USER and SMTP_PASS to send one.');
      }
    }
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
