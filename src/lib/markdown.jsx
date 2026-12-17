import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { cn } from '@/lib/utils';

// Conversation text is written by users, so its HTML is sanitized. Images may only
// come from this portal's attachments; links to other sites open in a new tab.
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'IMG' && !node.getAttribute('src')?.startsWith('/api/attachments/')) node.remove();
  if (node.tagName === 'A' && /^https?:/i.test(node.getAttribute('href') ?? '')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

export function renderMarkdown(text) {
  return DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true }), { FORBID_TAGS: ['style', 'form', 'input'] });
}

export function Markdown({ text, className }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  return <div className={cn('prose prose-chat max-w-none', className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
