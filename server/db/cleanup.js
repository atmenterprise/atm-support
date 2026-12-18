import { db } from './index.js';

// Removes data nobody needs any more. Docker runs it at startup; Vercel runs it daily from a cron job.
export async function cleanup() {
  // Uploads never used in a message.
  const attachments = await db.query(
    `DELETE FROM attachments WHERE issue_reference IS NULL AND created_at < now() - interval '1 day'`,
  );
  // Conversations hold whatever customers typed. A ticket keeps its own copy as an internal note.
  const sessions = await db.query(
    `DELETE FROM assistant_sessions WHERE updated_at < now() - interval '30 days'`,
  );
  return { attachments: attachments.rowCount, assistantSessions: sessions.rowCount };
}
