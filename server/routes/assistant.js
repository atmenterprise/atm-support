import express from 'express';
import { randomUUID } from 'node:crypto';
import { db } from '../db/index.js';
import { agentName, cleanDraftPatch, fetchReport, fetchRun, MAX_STEPS, respond, runIdPattern } from '../assist/agent.js';
import { attachmentIds } from './attachments.js';
import { check } from '../lib/errors.js';
import { requireStaff, requireSubmitter } from '../lib/auth.js';

/*
 * ATM Assist conversations. A customer describes the problem; the agent suggests
 * articles and fills in a ticket draft; the customer either marks it solved or
 * creates the ticket. Only paid customers and the support team can use it.
 */
const MAX_MESSAGES = 60;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DRAFT_FIELDS = ['product', 'version', 'type', 'severity', 'summary', 'description', 'githubLinks'];

const emptyDraft = () => ({
  reference: randomUUID(),
  product: '', version: '', type: 'problem', severity: 'medium', summary: '', description: '',
  githubLinks: [], attachments: [], locked: [], asked: [],
});

export function assistantRoutes(app, { products, articles, createTicket }) {
  const articleBySlug = new Map(articles.map(article => [article.slug, article]));
  const productBySlug = new Map(products.map(product => [product.id, product]));

  function missingFields(draft) {
    const missing = [];
    if (!draft.product) missing.push('product');
    if (!draft.summary) missing.push('summary');
    if (!draft.description) missing.push('description');
    return missing;
  }

  function sessionJson(row) {
    const draft = row.draft;
    const missing = missingFields(draft);
    return {
      id: row.id,
      outcome: row.outcome,
      agent: row.agent,
      messages: row.messages.map(({ role, content, quick, attachments = [], suggestions = [], quickReplies = [], ticket, at, steps, took }) => ({
        role, content, quick: Boolean(quick), attachments, at, ticket,
        ...(steps?.length && { steps, took }),
        suggestions: suggestions.map(slug => articleBySlug.get(slug)).filter(Boolean)
          .map(({ slug, title, summary, product }) => ({ slug, title, summary, product })),
        quickReplies,
      })),
      draft: {
        product: draft.product, version: draft.version, type: draft.type, severity: draft.severity,
        summary: draft.summary, description: draft.description, githubLinks: draft.githubLinks,
        attachments: draft.attachments, locked: draft.locked,
        versions: productBySlug.get(draft.product)?.versions ?? [],
      },
      missing,
      ready: missing.length === 0,
    };
  }

  async function save(row) {
    await db.query(
      `UPDATE assistant_sessions SET messages = $2, draft = $3, outcome = $4, issue_reference = $5, agent = $6, updated_at = now() WHERE id = $1`,
      [row.id, JSON.stringify(row.messages), JSON.stringify(row.draft), row.outcome, row.issue_reference, row.agent],
    );
  }

  async function sessionParam(req, res, next) {
    const { rows } = uuidPattern.test(req.params.id)
      ? await db.query('SELECT * FROM assistant_sessions WHERE id = $1', [req.params.id])
      : { rows: [] };
    const row = rows[0];
    // A signed-in customer's conversation is theirs alone.
    if (!row || (row.user_id && row.user_id !== req.user?.id)) return res.status(404).json({ error: 'Conversation not found. Start a new one.' });
    req.chat = row;
    next();
  }

  // Applies the customer's own edits to the draft, and marks those fields as theirs so the agent leaves them alone.
  function applyEdits(draft, patch) {
    const clean = cleanDraftPatch(patch, products);
    const locked = new Set(draft.locked);
    const next = { ...draft };
    for (const key of DRAFT_FIELDS) {
      if (clean[key] === undefined || JSON.stringify(clean[key]) === JSON.stringify(draft[key])) continue;
      next[key] = clean[key];
      locked.add(key);
    }
    return { ...next, locked: [...locked] };
  }

  // The customer's own uploads that aren't used anywhere yet.
  async function ownUploads(ids, user) {
    if (!ids.length) return [];
    check(user, 'Sign in to attach files.');
    const { rows } = await db.query(
      `SELECT id, filename, content_type, size FROM attachments
       WHERE id = ANY($1::uuid[]) AND uploader_id = $2 AND issue_reference IS NULL`,
      [ids, user.id],
    );
    return rows.map(row => ({ id: row.id, url: `/api/attachments/${row.id}`, filename: row.filename, contentType: row.content_type, size: row.size }));
  }

  // ATM Assist is an AI agent for paid customers and the support team.
  app.use('/api/assistant', requireSubmitter);

  app.post('/api/assistant/sessions', async (req, res) => {
    const name = req.user?.displayName?.split(' ')[0];
    const greeting = {
      role: 'assistant',
      at: new Date().toISOString(),
      content: `Hi${name ? ` ${name}` : ''}, I’m **ATM Assist**. Tell me what’s going wrong, in your own words. Paste error messages or code, or attach a screenshot.\n\nI’ll look for a fix first. If I can’t find one, I’ll draft a ticket for the support team so you don’t have to fill in a form.`,
      quickReplies: [],
    };
    const { rows } = await db.query(
      `INSERT INTO assistant_sessions (user_id, messages, draft, agent) VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.user?.id ?? null, JSON.stringify([greeting]), JSON.stringify(emptyDraft()), agentName],
    );
    res.status(201).json({ session: sessionJson(rows[0]) });
  });

  app.get('/api/assistant/sessions/:id', sessionParam, (req, res) => res.json({ session: sessionJson(req.chat) }));

  // Staff only: an AI turn's run from atm-support-agent, linked from the ticket's internal note.
  app.get('/api/staff/agent-runs', requireStaff, async (req, res) => {
    const id = typeof req.query.id === 'string' ? req.query.id : '';
    check(runIdPattern.test(id), 'That is not an AI agent run id.');
    let run;
    try {
      run = await fetchRun(id);
    } catch (error) {
      console.error('Could not fetch an AI agent run:', error.message);
      return res.status(502).json({ error: 'The AI agent could not be reached.' });
    }
    if (!run) return res.status(404).json({ error: 'Run not found. Runs are kept for 30 days.' });
    res.set('Cache-Control', 'no-store').json(run);
  });

  // Staff only: the AI agent's "not covered" report, as Markdown. ?days=1-31, default 7.
  app.get('/api/staff/agent-report', requireStaff, async (req, res) => {
    const days = req.query.days === undefined ? 7 : Number(req.query.days);
    check(Number.isInteger(days) && days >= 1 && days <= 31, 'Choose between 1 and 31 days.');
    let report;
    try {
      report = await fetchReport(days);
    } catch (error) {
      console.error('Could not fetch the AI agent report:', error.message);
      return res.status(502).json({ error: 'The AI agent could not be reached.' });
    }
    if (!report) return res.status(404).json({ error: 'No report: the AI agent is not set up, or keeps no runs.' });
    res.set('Cache-Control', 'no-store').type('text/markdown; charset=utf-8').send(report.markdown);
  });

  app.post('/api/assistant/sessions/:id/messages', sessionParam, express.json({ limit: '64kb' }), async (req, res) => {
    const row = req.chat;
    const body = req.body ?? {};
    check(row.outcome === 'open', 'This conversation has ended. Start a new one.');
    check(row.messages.length < MAX_MESSAGES, 'This conversation is getting long. Create the ticket, or start a new conversation.');
    const content = typeof body.text === 'string' ? body.text.trim() : '';
    check(content.length > 0 && content.length <= 4000 && !content.includes('\0'), 'Write a message of up to 4,000 characters.');
    const ids = attachmentIds(body.attachments);
    check(ids, 'Some attachments could not be found. Upload them again.');
    const attachments = await ownUploads(ids, req.user);

    let draft = applyEdits(row.draft, body.draft);
    const quick = Boolean(body.set);
    if (quick) draft = applyEdits(draft, body.set);
    draft.attachments = [...draft.attachments, ...attachments].slice(0, 20);

    const messages = [...row.messages, { role: 'user', content, quick, attachments, at: new Date().toISOString() }];

    // With Accept: application/x-ndjson, the page gets one JSON line per step the AI agent
    // reports while it works, then {"type":"session"} with the answer, or {"type":"error"}.
    const streaming = Boolean(req.get('accept')?.includes('application/x-ndjson'));
    const write = line => { if (!res.writableEnded) res.write(`${JSON.stringify(line)}\n`); };
    if (streaming) {
      res.status(200).type('application/x-ndjson; charset=utf-8').set('X-Accel-Buffering', 'no');
      res.flushHeaders();
    }
    const started = Date.now();
    const steps = [];
    const onStep = step => {
      if (steps.length >= MAX_STEPS) return;
      steps.push(step);
      if (streaming) write({ type: 'step', ...step });
    };

    let next;
    try {
      const answer = await respond({
        session: row, user: req.user, messages, draft, products, articles,
        baseUrl: `${req.protocol}://${req.get('host')}`,
      }, { onStep });
      // Steps of an AI turn that failed aren't kept: the rules agent wrote this answer.
      const worked = answer.agent === 'external' && steps.length
        ? { steps, took: Math.max(1, Math.round((Date.now() - started) / 1000)) }
        : {};
      messages.push({
        role: 'assistant', content: answer.reply, suggestions: answer.suggestions, quickReplies: answer.quickReplies,
        agent: answer.agent, ...(answer.runId && { runId: answer.runId }), ...worked, at: new Date().toISOString(),
      });
      next = { ...row, messages, draft: { ...answer.draft, attachments: draft.attachments, locked: draft.locked }, agent: answer.agent };
      await save(next);
    } catch (error) {
      if (!streaming) throw error;
      console.error('ATM Assist turn failed:', error.code ?? error.name, error.code ? '' : error.message);
      write({ type: 'error', error: 'Something went wrong. Please try again.' });
      return res.end();
    }
    if (!streaming) return res.json({ session: sessionJson(next) });
    write({ type: 'session', session: sessionJson(next) });
    res.end();
  });

  app.post('/api/assistant/sessions/:id/ticket', sessionParam, express.json({ limit: '64kb' }), async (req, res) => {
    const row = req.chat;
    check(row.outcome !== 'resolved', 'This conversation was marked as solved. Start a new one to raise a ticket.');
    const draft = applyEdits(row.draft, req.body?.draft);
    const suggested = [...new Set(row.messages.flatMap(message => message.suggestions ?? []))]
      .map(slug => articleBySlug.get(slug)).filter(Boolean);

    const transcript = row.messages
      .map(message => `**${message.role === 'user' ? 'Customer' : 'ATM Assist'}:** ${message.content}`)
      .join('\n\n');
    // Staff can open each AI turn's run: what the bot read, every model and tool call, and the cost.
    const runIds = [...new Set(row.messages.map(message => message.runId).filter(Boolean))];
    const runs = runIds.length
      ? `\n\n**AI agent runs:** ${runIds.map(id => `[${id}](/api/staff/agent-runs?id=${encodeURIComponent(id)})`).join(', ')}`
      : '';
    const note = `**Conversation with ATM Assist** (${row.agent === 'external' ? 'AI agent' : 'rules agent'})${runs}\n\n${transcript}`.slice(0, 19000);
    const firstName = req.user?.displayName?.split(' ')[0];

    const result = await createTicket({
      reference: draft.reference,
      product: draft.product,
      version: draft.version,
      type: draft.type,
      severity: draft.severity,
      summary: draft.summary,
      description: draft.description,
      githubLinks: draft.githubLinks,
      attachments: draft.attachments.map(file => file.id),
      email: req.body?.email,
    }, req.user, {
      welcome: number => [
        `Thanks${firstName ? `, ${firstName}` : ''}. I’ve passed your request to the support team as **#${number}**, and they’ll reply here.`,
        ...(suggested.length ? ['', 'Articles we’ve already looked at:', '', ...suggested.map(article => `- [${article.title}](/kb/${article.slug})`)] : []),
      ].join('\n'),
      notes: [note],
    });
    check(result, 'This ticket could not be created. Start a new conversation and try again.');

    const ticket = { number: result.number, reference: draft.reference };
    const next = {
      ...row,
      draft,
      outcome: 'ticket',
      issue_reference: draft.reference,
      messages: row.outcome === 'ticket' ? row.messages : [...row.messages, {
        role: 'assistant', at: new Date().toISOString(), ticket,
        content: `Done. Your ticket is **#${result.number}**. The support team will reply ${req.user ? 'in the ticket and ' : ''}by email.`,
      }],
    };
    await save(next);
    res.status(result.created ? 201 : 200).json({ session: sessionJson(next), ticket });
  });

  app.post('/api/assistant/sessions/:id/resolve', sessionParam, async (req, res) => {
    const row = req.chat;
    check(row.outcome === 'open', 'This conversation has already ended.');
    const next = {
      ...row,
      outcome: 'resolved',
      messages: [...row.messages, { role: 'assistant', at: new Date().toISOString(), content: 'Glad that sorted it. If it comes back, start a new conversation and I’ll pick it up from there.' }],
    };
    await save(next);
    res.json({ session: sessionJson(next) });
  });
}
