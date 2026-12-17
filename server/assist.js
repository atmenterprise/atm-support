/*
 * ATM Assist: rule-based replies from the support bot. It suggests knowledge
 * base articles and checks a ticket for missing details. It never changes a
 * ticket's fields; the support team decides.
 */
const stopWords = new Set('a an and are as at be but by can do does for from has have how i if in is it its my no not of on or so that the this to was we what when where which why will with you your'.split(' '));

const words = text => new Set(text.toLowerCase().match(/[a-z0-9][a-z0-9.+-]{2,}/g)?.filter(word => !stopWords.has(word)) ?? []);

export function suggestArticles(articles, { product, text }, limit = 3) {
  const query = words(text);
  return articles
    .map(article => {
      const articleWords = words(`${article.title} ${article.summary}`);
      let score = [...query].filter(word => articleWords.has(word)).length;
      if (article.product === product) score += 2;
      else if (article.product) score -= 1;
      return { article, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ article }) => article);
}

export function welcomeReply(ticket, articles, productName) {
  const suggestions = suggestArticles(articles, { product: ticket.product, text: `${ticket.summary} ${ticket.description}` });
  const lines = [
    `Thanks for contacting Apps That Matter support. We've logged your ${productName} request as **#${ticket.number}**, and someone from the team will reply here.`,
  ];
  if (suggestions.length) {
    lines.push('', 'While you wait, these articles might help:', '');
    for (const article of suggestions) lines.push(`- [${article.title}](/kb/${article.slug})`);
  }
  lines.push('', 'You can add details or screenshots by replying to this conversation.');
  return lines.join('\n');
}

const severityLabels = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };

export function triageNote(ticket, articles, conversation) {
  const checks = [];
  const text = `${ticket.summary}\n${ticket.description}\n${conversation.map(comment => comment.body).join('\n')}`;

  if (!ticket.version) checks.push('No product version recorded. Ask which release they are on.');
  if (ticket.type === 'problem' && !/(step|reproduc|\n\s*1[.)])/i.test(text)) checks.push('No reproduction steps found in the conversation.');
  if (ticket.type === 'problem' && !/(error|exception|stack|trace|failed|```)/i.test(text)) checks.push('No error message or log found. Ask for the exact error text.');
  if (['high', 'critical'].includes(ticket.severity) && !ticket.assignee) checks.push(`Severity is ${severityLabels[ticket.severity]} but nobody is assigned.`);
  if (['problem', 'incident'].includes(ticket.type) && ticket.githubLinks.length === 0) checks.push('No GitHub issue is linked. Link one if this is a confirmed defect.');
  if (/(password|api[_ -]?key|secret|token)\s*[:=]/i.test(text)) checks.push('The conversation may contain a credential. Ask the requester to rotate it.');

  const suggestions = suggestArticles(articles, { product: ticket.product, text });
  const lines = ['**Triage check**', ''];
  if (checks.length) for (const check of checks) lines.push(`- ${check}`);
  else lines.push('- Nothing missing: version, steps and error details are present.');
  if (suggestions.length) {
    lines.push('', '**Related articles**', '');
    for (const article of suggestions) lines.push(`- [${article.title}](/kb/${article.slug})`);
  }
  return lines.join('\n');
}
