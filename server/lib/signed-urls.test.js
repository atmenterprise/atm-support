import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.ATTACHMENT_URL_SECRET = 'test-secret-'.padEnd(40, 'x');
const { LINK_LIFETIME_MS, signAttachment, signedAttachmentUrl, signingEnabled, verifyAttachment } = await import('./signed-urls.js');

const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const now = 1_766_000_000_000;

test('a signed link works for 5 minutes, then fails', () => {
  assert.ok(signingEnabled);
  const { expires, sig } = signAttachment(id, { now });
  assert.equal(expires, now + LINK_LIFETIME_MS);
  assert.ok(verifyAttachment(id, String(expires), sig, { now }));
  assert.ok(verifyAttachment(id, String(expires), sig, { now: now + LINK_LIFETIME_MS }));
  assert.ok(!verifyAttachment(id, String(expires), sig, { now: now + LINK_LIFETIME_MS + 1 }));
});

test('an unsigned, forged or altered link fails', () => {
  const { expires, sig } = signAttachment(id, { now });
  assert.ok(!verifyAttachment(id, undefined, undefined, { now }));
  assert.ok(!verifyAttachment(id, String(expires), 'forged', { now }));
  assert.ok(!verifyAttachment(other, String(expires), sig, { now }), 'for another file');
  assert.ok(!verifyAttachment(id, String(expires + 60_000), sig, { now }), 'a later expiry');
  const longer = signAttachment(id, { now: now + 3_600_000 });
  assert.ok(!verifyAttachment(id, String(longer.expires), longer.sig, { now }), 'valid for more than 5 minutes');
  assert.ok(!verifyAttachment(id, String(expires), sig, { now, key: 'another-secret-'.padEnd(40, 'y') }));
  assert.ok(!verifyAttachment(id, String(expires), sig, { now, key: 'short' }), 'no short keys');
});

test('links are on the given origin', () => {
  const url = new URL(signedAttachmentUrl('https://support.example.com', id, { now }));
  assert.equal(url.origin, 'https://support.example.com');
  assert.equal(url.pathname, `/api/agent/attachments/${id}`);
  assert.ok(verifyAttachment(id, url.searchParams.get('expires'), url.searchParams.get('sig'), { now }));
});
