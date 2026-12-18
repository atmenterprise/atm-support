import { suggestArticles } from './replies.js';

/*
 * The built-in agent: rules, not a language model. It runs when no AI agent is
 * configured (AGENT_URL), or when the configured agent fails. It fills in the
 * ticket draft from what the customer wrote, asks for what's missing one thing
 * at a time, and suggests knowledge base articles.
 */

const githubPattern = /https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/(?:issues|pull)\/\d+/g;
const severityReasons = [
  ['critical', /\b(outage|is down|production( is)? down|data loss|lost data|corrupt\w*|security|breach|vulnerab\w*)\b/i, 'it sounds like production or data is affected'],
  ['high', /\b(can'?t|cannot|unable|blocked|blocking|fails?|failed|failing|crash\w*|broken|stuck|error|exception)\b/i, 'something is failing'],
  ['low', /\b(typo|cosmetic|minor|nice to have|would be nice|question|wondering|curious)\b/i, 'it sounds minor or like a question'],
];

function detectType(text) {
  if (/\b(feature|would be (nice|great)|please add|add support|could you add|request)\b/i.test(text)) return 'feature_request';
  if (/\b(outage|is down|all users|everyone|production)\b/i.test(text)) return 'incident';
  if (/\?\s*$|^(how|what|why|when|where|can|does|is|do)\b/im.test(text.trim()) && !/\b(error|fail|crash|broken|exception)\b/i.test(text)) return 'question';
  return 'problem';
}

function detectSeverity(text, type) {
  if (type === 'question' || type === 'feature_request') return { severity: 'low', reason: 'it’s a question or a request' };
  for (const [severity, pattern, reason] of severityReasons) if (pattern.test(text)) return { severity, reason };
  return { severity: 'medium', reason: null };
}

function detectProduct(text, products) {
  const lower = text.toLowerCase();
  return products.find(product => [product.name, product.id, product.id.replace(/-/g, ' ')]
    .some(name => new RegExp(`\\b${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)));
}

function detectVersion(text, product) {
  const known = product?.versions ?? [];
  // Leave out code blocks and inline code, where numbers are usually IP addresses, ports or line numbers.
  const prose = text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  // Not part of a longer dotted number such as an IP address (127.0.0.1).
  const found = [...prose.matchAll(/(?<![\d.])v?(\d+\.\d+(?:\.\d+)?(?:-[\w.]+)?)(?![\d]|\.\d)/g)].map(match => match[1]);
  return found.find(version => known.includes(version)) ?? found[0] ?? null;
}

function summarize(text) {
  // Drop greetings and code first, then take the first real sentence.
  const prose = text.replace(/```[\s\S]*?```/g, ' ').replace(/^\s*(hi|hello|hey)( there)?\b[,!.\s]*/i, '');
  const sentence = prose.split(/\n|(?<=[.!?])\s/).map(line => line.trim().replace(/[.!]+$/, '')).find(line => line.length > 3) ?? '';
  const capitalised = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  return capitalised.length > 100 ? `${capitalised.slice(0, 97).trimEnd()}…` : capitalised;
}

const productChips = products => products.map(product => ({ label: product.name, set: { product: product.id } }));

export function rulesAgent({ messages, draft, products, articles }) {
  const active = products.filter(product => product.active);
  // Typed messages describe the problem; quick-reply clicks only answer a question.
  const typed = messages.filter(message => message.role === 'user' && !message.quick).map(message => message.content);
  const text = typed.join('\n\n');
  const next = { ...draft };
  const locked = new Set(draft.locked ?? []);
  const asked = new Set(draft.asked ?? []);
  const notes = [];

  if (!locked.has('product') && !next.product) next.product = detectProduct(text, active)?.id ?? '';
  const product = active.find(item => item.id === next.product);
  if (!locked.has('version') && !next.version) next.version = detectVersion(text, product) ?? '';
  if (!locked.has('type')) next.type = detectType(text);
  if (!locked.has('severity')) {
    const { severity, reason } = detectSeverity(text, next.type);
    if (severity !== draft.severity && reason) notes.push(`I’ve set the severity to **${severity}** because ${reason}. You can change it.`);
    next.severity = severity;
  }
  if (!locked.has('summary') && typed[0]) next.summary = summarize(typed[0]);
  if (!locked.has('description')) next.description = text;
  next.githubLinks = [...new Set([...(draft.githubLinks ?? []), ...(text.match(githubPattern) ?? [])])].slice(0, 10);

  const alreadySuggested = new Set(messages.flatMap(message => message.suggestions ?? []));
  const suggestions = suggestArticles(articles, { product: next.product, text }, 3).map(article => article.slug).filter(slug => !alreadySuggested.has(slug));
  const lines = [];
  let quickReplies = [];

  // The article cards are shown under the message, so the message says so.
  if (suggestions.length) {
    lines.push(suggestions.length === 1 ? 'I found an article below that might solve this.' : `I found ${suggestions.length} articles below that might solve this.`);
  }

  if (!next.product) {
    lines.push(`${suggestions.length ? '\n' : ''}Which product is this about?`);
    quickReplies = productChips(active);
  } else if (product?.versions?.length && !next.version && !asked.has('version')) {
    asked.add('version');
    lines.push(`${suggestions.length ? '\n' : ''}Which version of ${product.name} are you using?`);
    quickReplies = [...product.versions.slice(0, 4).map(version => ({ label: version, set: { version } })), { label: 'Not sure', set: { version: '' } }];
  } else if (text.length < 60 && !asked.has('details')) {
    asked.add('details');
    lines.push(`${suggestions.length ? '\n' : ''}Can you tell me a bit more? What were you doing, what did you expect, and what happened instead? Paste any error message, or attach a screenshot.`);
  } else {
    const intro = suggestions.length
      ? '\nIf they don’t help, I’ve drafted a ticket from what you’ve told me.'
      : alreadySuggested.size
        ? 'If the articles above didn’t help, I’ve drafted a ticket from what you’ve told me.'
        : 'I couldn’t find an article that answers this, so I’ve drafted a ticket from what you’ve told me.';
    lines.push(intro, 'Check the details, then create it and the support team will pick it up.');
    quickReplies = [
      ...(alreadySuggested.size || suggestions.length ? [{ label: 'That solved it', action: 'resolve' }] : []),
      { label: 'Create the ticket', action: 'create' },
    ];
  }
  if (notes.length) lines.push('', ...notes);

  return {
    reply: lines.join('\n').trim(),
    draft: { ...next, asked: [...asked] },
    suggestions,
    quickReplies,
  };
}
