import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cleanAnswer } from './agent.js';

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
