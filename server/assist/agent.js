import { rulesAgent } from './rules-agent.js';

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

async function externalAgent(context) {
  const { session, user, messages, draft, products, articles, baseUrl } = context;
  const response = await fetch(agentUrl, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json', ...(agentToken && { Authorization: `Bearer ${agentToken}` }) },
    body: JSON.stringify({
      version: 1,
      session: { id: session.id },
      // The number of customer messages so far. The agent uses it in its run id.
      turn: messages.filter(message => message.role === 'user').length,
      customer: user ? { name: user.displayName || null, email: user.email, signedIn: true } : { signedIn: false },
      messages: messages.map(({ role, content, attachments = [] }) => ({ role, content, attachments: attachments.map(file => ({ filename: file.filename, contentType: file.contentType })) })),
      draft: { product: draft.product, version: draft.version, type: draft.type, severity: draft.severity, summary: draft.summary, description: draft.description, githubLinks: draft.githubLinks },
      lockedFields: draft.locked ?? [],
      products: products.filter(product => product.active).map(({ id, name, description, versions }) => ({ id, name, description, versions })),
      articles: articles.map(({ slug, title, summary, product }) => ({ slug, title, summary, product, url: `${baseUrl}/kb/${slug}` })),
    }),
  });
  if (!response.ok) throw new Error(`The agent answered ${response.status}.`);
  return cleanAnswer(await response.json(), context);
}

/*
 * Returns { reply, draft, suggestions, quickReplies, agent }. draft is the whole
 * updated draft: fields the customer set themselves (draft.locked) are kept.
 */
export async function respond(context) {
  if (agentUrl) {
    try {
      const answer = await externalAgent(context);
      const locked = new Set(context.draft.locked ?? []);
      const patch = Object.fromEntries(Object.entries(answer.draft).filter(([key]) => !locked.has(key)));
      return { ...answer, draft: { ...context.draft, ...patch }, agent: 'external' };
    } catch (error) {
      console.error('AI agent failed; the rules agent answered instead:', error.name === 'TimeoutError' ? 'timeout' : error.message);
    }
  }
  return { ...rulesAgent(context), agent: 'rules' };
}
