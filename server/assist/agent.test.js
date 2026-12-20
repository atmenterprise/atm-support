import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentRequest, cleanAnswer, cleanStep, readEvents, runIdPattern } from './agent.js';

/*
 * Contract test with atm-support-agent. The fixtures are copies of the agent repo's
 * src/test/resources/fixtures/request-langbraid.json and answer-langbraid.json: when the agent's
 * answer format changes, update both copies.
 */
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const request = fixture('agent-request.json');
const context = {
  products: request.products.map(product => ({ ...product, active: true })),
  articles: request.articles,
};

test("the agent's answer passes cleanAnswer unchanged", () => {
  const answer = fixture('agent-answer.json');
  const { runId, ...v1 } = answer;
  assert.ok(runId.startsWith('assist/'));
  assert.deepEqual(cleanAnswer(answer, context), v1);
});

test('cleanAnswer drops what the contract forbids', () => {
  const answer = {
    ...fixture('agent-answer.json'),
    draft: { product: 'acme', severity: 'urgent', githubLinks: ['https://example.com/1'] },
    suggestions: ['no-such-article'],
    quickReplies: [{ label: 'Go', action: 'delete' }],
  };
  const cleaned = cleanAnswer(answer, context);
  assert.deepEqual(cleaned.draft, { githubLinks: [] });
  assert.deepEqual(cleaned.suggestions, []);
  assert.deepEqual(cleaned.quickReplies, [{ label: 'Go' }]);
});

test('attachments get their id and a signed link only when signing is on', () => {
  const context = {
    session: { id: request.session.id },
    user: { displayName: 'Dana', email: 'dana@example.com' },
    messages: [{ role: 'user', content: 'Log attached', attachments: [
      { id: '11111111-1111-4111-8111-111111111111', url: '/api/attachments/11111111-1111-4111-8111-111111111111', filename: 'app.log', contentType: 'text/plain', size: 10 },
    ] }],
    draft: request.draft,
    products: request.products.map(product => ({ ...product, active: true })),
    articles: [],
    baseUrl: 'https://support.example.com',
  };
  const signed = agentRequest(context, { origin: 'https://support.example.com', sign: true });
  const [file] = signed.messages[0].attachments;
  assert.equal(file.id, '11111111-1111-4111-8111-111111111111');
  assert.match(file.url, /^https:\/\/support\.example\.com\/api\/agent\/attachments\/11111111-1111-4111-8111-111111111111\?expires=\d{13}&sig=/);
  assert.equal(signed.turn, 1);

  const unsigned = agentRequest(context, { sign: false });
  assert.deepEqual(unsigned.messages[0].attachments, [{ filename: 'app.log', contentType: 'text/plain' }]);
});

test('only run ids the agent makes are kept', () => {
  assert.ok(runIdPattern.test(fixture('agent-answer.json').runId));
  assert.ok(runIdPattern.test('assist/0b6f3c1e-2d4a/3-xl2'));
  for (const bad of ['assist/../x/1', 'https://evil.example', 'assist/a/b', '']) assert.ok(!runIdPattern.test(bad), bad);
});

// The agent's text/event-stream answer, cut into arbitrary chunks as the network may deliver it.
function eventStream(text, size = 7) {
  const bytes = new TextEncoder().encode(text);
  return (async function* chunks() {
    for (let at = 0; at < bytes.length; at += size) yield bytes.slice(at, at + size);
  })();
}

test('readEvents passes on steps as they come and returns the answer', async () => {
  const answer = fixture('agent-answer.json');
  const steps = [];
  const body = [
    ': turn started',
    'event: step\ndata: {"kind":"search","label":"Searching the LangBraid documentation"}',
    'event: step\ndata: {"kind":"read","label":"Reading “Agent fails to build”"}',
    `event: answer\ndata: ${JSON.stringify(answer)}`,
    '',
  ].join('\n\n');
  const result = await readEvents(eventStream(body), step => steps.push(step));
  assert.deepEqual(result, answer);
  assert.deepEqual(steps, [
    { kind: 'search', label: 'Searching the LangBraid documentation' },
    { kind: 'read', label: 'Reading “Agent fails to build”' },
  ]);
});

test('readEvents throws on an error event or a stream that ends without an answer', async () => {
  await assert.rejects(readEvents(eventStream('event: error\ndata: {"error":"agent_failed"}\n\n')), /agent_failed/);
  await assert.rejects(readEvents(eventStream('event: step\ndata: {"kind":"think","label":"Looking"}\n\n')), /before answering/);
});

test('cleanStep keeps one short line with a known kind', () => {
  assert.deepEqual(cleanStep({ kind: 'search', label: 'Searching' }), { kind: 'search', label: 'Searching' });
  assert.deepEqual(cleanStep({ kind: 'shell', label: 'Line one\nline\ttwo' }), { kind: 'think', label: 'Line one line two' });
  assert.equal(cleanStep({ kind: 'read', label: 'x'.repeat(500) }).label.length, 140);
  assert.equal(cleanStep({ kind: 'read', label: '  ' }), null);
  assert.equal(cleanStep(null), null);
});
