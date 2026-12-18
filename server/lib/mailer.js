import { waitUntil } from '@vercel/functions';
import { createTransport } from 'nodemailer';

/*
 * Outgoing email through Gmail SMTP (or any SMTP server).
 *
 * SMTP_USER   the Gmail address that sends the mail
 * SMTP_PASS   a Gmail app password for it (Google Account > Security > App passwords),
 *             not the account password. Spaces, as Google shows it, are fine.
 * SMTP_HOST / SMTP_PORT   default smtp.gmail.com and 465 (TLS)
 * MAIL_FROM   default "ATM Support" <SMTP_USER>. Gmail only sends from the account or its aliases.
 * ADMIN_EMAIL who hears about new tickets and accounts, default atmenterprise23@gmail.com
 * APP_URL     the portal's address, for links in messages
 *
 * Without SMTP_USER and SMTP_PASS, nothing is sent and the app works as before.
 * A failed send is logged and never fails the request that caused it.
 */
const user = process.env.SMTP_USER?.trim() || null;
const pass = process.env.SMTP_PASS?.replace(/\s+/g, '') || null;
const port = Number(process.env.SMTP_PORT) || 465;

export const mailEnabled = Boolean(user && pass);
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim() || 'atmenterprise23@gmail.com';

const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
export const APP_URL = (process.env.APP_URL?.trim() || vercelUrl || 'http://localhost:3000').replace(/\/+$/, '');

const transport = mailEnabled && createTransport({
  host: process.env.SMTP_HOST?.trim() || 'smtp.gmail.com',
  port,
  secure: port === 465,
  auth: { user, pass },
  // Fail fast: a serverless function has 30 seconds in all.
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
});
const from = process.env.MAIL_FROM?.trim() || `"ATM Support" <${user}>`;

let warned = false;

// Sends one message. Resolves to true when sent; never rejects.
export async function sendMail({ to, subject, text, html, replyTo }) {
  if (!mailEnabled) {
    if (!warned) console.warn('SMTP_USER and SMTP_PASS are not set: emails are not sent.');
    warned = true;
    return false;
  }
  try {
    await transport.sendMail({ from, to, subject: subject.replace(/[\r\n]+/g, ' '), text, html, replyTo });
    return true;
  } catch (error) {
    console.error('Could not send email:', error.code ?? error.message);
    return false;
  }
}

/*
 * Sends without making the request wait. On Vercel, waitUntil keeps the function
 * running until the mail has gone; a long-running server just carries on.
 */
export function sendInBackground(...messages) {
  // Falsy entries are skipped, so callers can write `condition && someEmail(...)`.
  const sending = Promise.all(messages.filter(Boolean).map(message => sendMail(message)));
  waitUntil(sending);
  return sending;
}
