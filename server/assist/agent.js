import { rulesAgent } from './rules-agent.js';
import { APP_URL } from '../lib/mailer.js';
import { signedAttachmentUrl, signingEnabled } from '../lib/signed-urls.js';

/*
 * The connection between ATM Assist and an AI agent. See docs/agent-api.md for the contract.
 *
 * With AGENT_URL set, each customer turn is POSTed to that URL and its answer is
 * validated here. Without it, or when the agent fails or times out, the built-in
 * rules agent answers instead, so customers are never left without a reply.
 */
const agentUrl = process.env.AGENT_URL?.trim() || null;
const agentToken = process.env.AGENT_TOKEN?.trim() || null;
const timeoutMs = Number(process.env.AGENT_TIMEOUT_MS) || 20000;

export const agentName = agentUrl ? 'external' : 'rules';
export const agentConfigured = Boolean(agentUrl);

// The id atm-support-agent gives each turn's run: assist/<session>/<turn>, maybe with a suffix.
export const runIdPattern = /^assist\/[A-Za-z0-9-]{1,64}\/\d{1,6}(-[a-z0-9]{1,8})?$/;

const SEVERITIES = ['low', 'medium', 'high', 'critical'];
const TYPES = ['question', 'problem', 'incident', 'feature_request'];
const githubPattern = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/(issues|pull)\/\d+\/?$/;
const text = (value, max) => typeof value === 'string' && !value.includes('\0') ? value.trim().slice(0, max) : undefined;

// Keeps only the draft fields an agent may set, with valid values.
export function cleanDraftPatch(patch, products) {
  if (!patch || typeof patch !== 'object') return {};
  const active = new Set(products.filter(product => product.active).map(product => product.id));
  const out = {};
  if (patch.product === '' || active.has(patch.product)) out.product = patch.product;
  if (text(patch.version, 40) !== undefined) out.version = text(patch.version, 40);
  if (TYPES.includes(patch.type)) out.type = patch.type;
  if (SEVERITIES.includes(patch.severity)) out.severity = patch.severity;
  if (text(patch.summary, 160) !== undefined) out.summary = text(patch.summary, 160);
  if (text(patch.description, 10000) !== undefined) out.description = text(patch.description, 10000);
  if (Array.isArray(patch.githubLinks)) out.githubLinks = patch.githubLinks.filter(link => typeof link === 'string' && githubPattern.test(link)).slice(0, 10);
  return out;
}

function cleanQuickReplies(value, products) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 6).flatMap(item => {
    const label = text(item?.label, 60);
    if (!label) return [];
    const action = ['resolve', 'create'].includes(item.action) ? item.action : undefined;
    const set = item.set ? cleanDraftPatch(item.set, products) : undefined;
    return [{ label, ...(action && { action }), ...(set && Object.keys(set).length && { set }) }];
  });
}

export function cleanAnswer(answer, { products, articles }) {
  const reply = text(answer?.reply, 8000);
  if (!reply) throw new Error('The agent returned no reply.');
  const slugs = new Set(articles.map(article => article.slug));
  return {
    reply,
    draft: cleanDraftPatch(answer.draft, products),
    suggestions: Array.isArray(answer.suggestions) ? answer.suggestions.filter(slug => slugs.has(slug)).slice(0, 5) : [],
    quickReplies: cleanQuickReplies(answer.quickReplies, products),
  };
}

/*
 * The request body (contract v1). Attachments get their id and a signed link valid for 5
 * minutes on the portal's own address (APP_URL), when ATTACHMENT_URL_SECRET is set.
 */
export function agentRequest(context, { origin = APP_URL, sign = signingEnabled, now } = {}) {
  const { session, user, messages, draft, products, articles, baseUrl } = context;
  const attachment = file => ({
    filename: file.filename,
    contentType: file.contentType,
    ...(sign && file.id && { id: file.id, url: signedAttachmentUrl(origin, file.id, now && { now }) }),
  });
  return {
      version: 1,
      session: { id: session.id },
      // The number of customer messages so far. The agent uses it in its run id.
      turn: messages.filter(message => message.role === 'user').length,
      customer: user ? { name: user.displayName || null, email: user.email, signedIn: true } : { signedIn: false },
      messages: messages.map(({ role, content, attachments = [] }) => ({ role, content, attachments: attachments.map(attachment) })),
      draft: { product: draft.product, version: draft.version, type: draft.type, severity: draft.severity, summary: draft.summary, description: draft.description, githubLinks: draft.githubLinks },
      lockedFields: draft.locked ?? [],
      products: products.filter(product => product.active).map(({ id, name, description, versions }) => ({ id, name, description, versions })),
      articles: articles.map(({ slug, title, summary, product }) => ({ slug, title, summary, product, url: `${baseUrl}/kb/${slug}` })),
  };
}

// The icons the page has for a step. Anything else shows as "think".
const STEP_KINDS = new Set(['think', 'search', 'read', 'skill', 'attachment', 'check']);
export const MAX_STEPS = 30;

// A step the agent reported, as the customer may see it: a known kind and one short line.
export function cleanStep(value) {
  const label = typeof value?.label === 'string' ? value.label.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  if (!label) return null;
  return { kind: STEP_KINDS.has(value.kind) ? value.kind : 'think', label };
}

/*
 * Reads the agent's server-sent events: `step` events go to onStep as they come, and the
 * `answer` event's JSON is returned. An `error` event, or a stream that ends without an
 * answer, throws, so the rules agent answers instead.
 */
export async function readEvents(stream, onStep = () => {}) {
  const decoder = new TextDecoder();
  let buffer = '';
  let steps = 0;
  const handle = block => {
    let event = 'message';
    const data = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return undefined;
    const json = JSON.parse(data.join('\n'));
    if (event === 'answer') return { answer: json };
    if (event === 'error') throw new Error(`The agent failed: ${json?.error ?? 'unknown'}.`);
    if (event === 'step' && steps < MAX_STEPS) {
      const step = cleanStep(json);
      if (step) { steps += 1; onStep(step); }
    }
    return undefined;
  };
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true }).replace(/\r\n?/g, '\n');
    let end;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const done = handle(block);
      if (done) return done.answer;
    }
  }
  const done = buffer.trim() && handle(buffer);
  if (done) return done.answer;
  throw new Error('The agent stopped before answering.');
}

async function externalAgent(context, onStep) {
  const response = await fetch(agentUrl, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'Content-Type': 'application/json',
      // Agents that report their steps stream them; others answer with JSON, as in v1.
      Accept: 'text/event-stream, application/json',
      ...(agentToken && { Authorization: `Bearer ${agentToken}` }),
    },
    body: JSON.stringify(agentRequest(context)),
  });
  if (!response.ok) throw new Error(`The agent answered ${response.status}.`);
  const body = response.headers.get('content-type')?.startsWith('text/event-stream')
    ? await readEvents(response.body, onStep)
    : await response.json();
  const runId = typeof body?.runId === 'string' && runIdPattern.test(body.runId) ? body.runId : undefined;
  return { ...cleanAnswer(body, context), ...(runId && { runId }) };
}

/*
 * A turn's run from atm-support-agent (GET /v1/runs next to AGENT_URL's /v1/assist), for
 * staff. Returns the agent's JSON, or null when there's no agent or no such run.
 */
export async function fetchRun(runId) {
  if (!agentUrl || !runIdPattern.test(runId ?? '')) return null;
  const response = await callAgent('/v1/runs', { query: { id: runId } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`The agent answered ${response.status}.`);
  return response.json();
}

/*
 * Deletes the agent's runs past its 30-day retention, from the daily cleanup.
 * Returns { deleted }, or null without AGENT_URL.
 */
export async function agentRetention() {
  if (!agentUrl) return null;
  const response = await callAgent('/v1/maintenance/retention', { method: 'POST', timeout: 30000 });
  if (!response.ok) throw new Error(`The agent answered ${response.status}.`);
  return response.json();
}

/*
 * The agent's "not covered" report for the last `days` days: { from, to, products, markdown },
 * or null without AGENT_URL or when its runs are kept in memory.
 */
export async function fetchReport(days = 7) {
  if (!agentUrl) return null;
  const response = await callAgent('/v1/reports/not-covered', { query: { days: String(days) }, timeout: 30000 });
  if (response.status === 409) return null;
  if (!response.ok) throw new Error(`The agent answered ${response.status}.`);
  return response.json();
}

// Another endpoint of the agent, next to AGENT_URL's /v1/assist.
function callAgent(path, { method = 'GET', query = {}, timeout = 10000 } = {}) {
  const url = new URL(agentUrl.replace(/\/v1\/assist\/?$/, path));
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return fetch(url, {
    method,
    signal: AbortSignal.timeout(timeout),
    headers: agentToken ? { Authorization: `Bearer ${agentToken}` } : {},
  });
}

/*
 * Returns { reply, draft, suggestions, quickReplies, agent, runId? }. draft is the whole
 * updated draft: fields the customer set themselves (draft.locked) are kept.
 * onStep: told each step the AI agent reports while it works, for the customer to see.
 */
export async function respond(context, { onStep } = {}) {
  if (agentUrl) {
    try {
      const answer = await externalAgent(context, onStep);
      const locked = new Set(context.draft.locked ?? []);
      const patch = Object.fromEntries(Object.entries(answer.draft).filter(([key]) => !locked.has(key)));
      return { ...answer, draft: { ...context.draft, ...patch }, agent: 'external' };
    } catch (error) {
      console.error('AI agent failed; the rules agent answered instead:', error.name === 'TimeoutError' ? 'timeout' : error.message);
    }
  }
  return { ...rulesAgent(context), agent: 'rules' };
}
