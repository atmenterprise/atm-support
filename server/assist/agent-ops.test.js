import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

/*
 * The portal's calls to the agent's maintenance endpoints, against a stand-in agent.
 * agent.js reads AGENT_URL when it loads, and node --test runs each file in its own process.
 */
const calls = [];
let reportStatus = 200;
const server = createServer((req, res) => {
  calls.push({ method: req.method, url: req.url, auth: req.headers.authorization });
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (req.method === 'POST' && req.url === '/v1/maintenance/retention') return send(200, { deleted: 12 });
  if (req.method === 'GET' && req.url.startsWith('/v1/reports/not-covered')) {
    return reportStatus === 200
      ? send(200, { from: 'a', to: 'b', products: [], markdown: '# ATM Assist: not covered' })
      : send(reportStatus, { error: 'no_database' });
  }
  send(404, { error: 'not_found' });
});
let agent;

before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.AGENT_URL = `http://127.0.0.1:${server.address().port}/v1/assist`;
  process.env.AGENT_TOKEN = 'test-token';
  agent = await import('./agent.js');
});

after(() => server.close());

test('retention is a POST next to /v1/assist, with the token', async () => {
  assert.deepEqual(await agent.agentRetention(), { deleted: 12 });
  assert.deepEqual(calls.at(-1), { method: 'POST', url: '/v1/maintenance/retention', auth: 'Bearer test-token' });
});

test('the report asks for the days, and is null when the agent keeps no runs', async () => {
  assert.equal((await agent.fetchReport(14)).markdown, '# ATM Assist: not covered');
  assert.equal(calls.at(-1).url, '/v1/reports/not-covered?days=14');
  reportStatus = 409;
  assert.equal(await agent.fetchReport(), null);
  reportStatus = 500;
  await assert.rejects(agent.fetchReport(), /500/);
});
