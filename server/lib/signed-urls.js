import { createHmac, timingSafeEqual } from 'node:crypto';

/*
 * Short-lived signed links to attachments, for the AI agent: it reads a customer's files
 * without a user session. A link names one attachment, expires 5 minutes after it was made,
 * and is signed with ATTACHMENT_URL_SECRET, which only the portal knows (not AGENT_TOKEN:
 * the agent mustn't be able to make links itself). Without the secret, no links are made
 * and the agent asks customers to paste text instead.
 */
export const LINK_LIFETIME_MS = 5 * 60 * 1000;
const configured = process.env.ATTACHMENT_URL_SECRET?.trim() || '';
export const signingEnabled = configured.length >= 32;

const mac = (key, id, expires) => createHmac('sha256', key).update(`attachment:${id}:${expires}`).digest('base64url');

export function signAttachment(id, { now = Date.now(), key = configured } = {}) {
  const expires = now + LINK_LIFETIME_MS;
  return { expires, sig: mac(key, id, expires) };
}

export function verifyAttachment(id, expires, sig, { now = Date.now(), key = configured } = {}) {
  if (key.length < 32 || typeof sig !== 'string' || !/^\d{13}$/.test(String(expires ?? ''))) return false;
  const at = Number(expires);
  // Expired, or valid for longer than any link the portal makes.
  if (now > at || at - now > LINK_LIFETIME_MS) return false;
  const expected = Buffer.from(mac(key, id, at));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function signedAttachmentUrl(origin, id, options) {
  const { expires, sig } = signAttachment(id, options);
  return `${origin}/api/agent/attachments/${id}?expires=${expires}&sig=${sig}`;
}
