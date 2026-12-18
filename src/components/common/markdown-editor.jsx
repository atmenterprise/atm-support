import { useRef, useState } from 'react';
import {
  Bold, Code, FileText, ImagePlus, Italic, Link2, List, LoaderCircle, Paperclip, Quote, SquareCode, X,
} from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { ApiError } from '@/lib/api';
import { authHeaders } from '@/lib/auth-client';
import { formatBytes } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { cn } from '@/lib/utils';

// Matches the server's limit, which stays under Vercel's 4.5 MB request body limit.
export const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,.txt,.log,.csv,.json,.yaml,.yml,.pdf,.zip,.gz';
const typeByExtension = { log: 'text/plain', txt: 'text/plain', csv: 'text/csv', json: 'application/json', yaml: 'application/x-yaml', yml: 'application/x-yaml', pdf: 'application/pdf', zip: 'application/zip', gz: 'application/gzip' };

export async function uploadFile(file) {
  const type = file.type && file.type !== 'application/octet-stream'
    ? file.type
    : typeByExtension[file.name.split('.').pop()?.toLowerCase()] ?? 'application/octet-stream';
  const response = await fetch('/api/attachments', {
    method: 'POST',
    headers: { ...await authHeaders(), 'Content-Type': type, 'X-Filename': encodeURIComponent(file.name || 'pasted-image.png') },
    body: file,
  }).catch(() => { throw new ApiError('The upload failed. Check your connection and try again.', 0); });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'The upload failed.', response.status);
  return data.attachment;
}

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/*
 * A Markdown text area with formatting, code and file uploads.
 * onChange and onFilesChange are state setters: they may be called with an updater function.
 * files: the attachments uploaded in this message; the parent sends their ids when it submits.
 */
export function MarkdownEditor({
  id, value, onChange, files, onFilesChange, canUpload = true, uploadHint = 'Sign in to attach files.',
  placeholder, rows = 5, tone = 'default', onSubmitShortcut, disabled, describedBy,
}) {
  const textarea = useRef(null);
  const fileInput = useRef(null);
  const [mode, setMode] = useState('write');
  const [uploading, setUploading] = useState([]);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);

  // Replace the selection, keeping the cursor where the person expects it.
  function edit(transform) {
    const element = textarea.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    const { text, select = [text.length, text.length] } = transform(value.slice(start, end));
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + select[0], start + select[1]);
    });
  }

  const wrap = (before, after = before, fallback = 'text') => edit(selected => {
    const inner = selected || fallback;
    return { text: before + inner + after, select: [before.length, before.length + inner.length] };
  });
  const prefixLines = prefix => edit(selected => {
    const text = (selected || 'item').split('\n').map(line => prefix + line).join('\n');
    return { text, select: [text.length, text.length] };
  });

  const tools = [
    { label: 'Bold', icon: Bold, run: () => wrap('**') },
    { label: 'Italic', icon: Italic, run: () => wrap('_') },
    { label: 'Inline code', icon: Code, run: () => wrap('`', '`', 'code') },
    {
      label: 'Code block', icon: SquareCode, run: () => edit(selected => {
        const lead = value && !value.endsWith('\n') ? '\n' : '';
        const body = selected || 'paste code here';
        const text = `${lead}\`\`\`\n${body}\n\`\`\`\n`;
        return { text, select: [lead.length + 4, lead.length + 4 + body.length] };
      }),
    },
    { label: 'Quote', icon: Quote, run: () => prefixLines('> ') },
    { label: 'Bulleted list', icon: List, run: () => prefixLines('- ') },
    {
      label: 'Link', icon: Link2, run: () => edit(selected => {
        const label = selected || 'link text';
        const text = `[${label}](https://)`;
        return { text, select: [label.length + 3, label.length + 11] };
      }),
    },
  ];

  async function upload(list) {
    setError('');
    if (!canUpload) return setError(uploadHint);
    for (const file of list) {
      if (file.size > MAX_BYTES) { setError(`${file.name} is larger than 4 MB.`); continue; }
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setUploading(current => [...current, { key, name: file.name || 'image' }]);
      try {
        const attachment = await uploadFile(file);
        onFilesChange(current => [...current, attachment]);
        if (attachment.contentType.startsWith('image/')) {
          // The upload is async, so insert into the text as it is now, at the current cursor.
          const markdown = `![${attachment.filename}](${attachment.url})\n`;
          onChange(current => {
            const at = Math.min(textarea.current?.selectionStart ?? current.length, current.length);
            return current.slice(0, at) + markdown + current.slice(at);
          });
        }
      } catch (failure) {
        setError(failure.message);
      } finally {
        setUploading(current => current.filter(item => item.key !== key));
      }
    }
  }

  function remove(attachment) {
    onFilesChange(current => current.filter(file => file.id !== attachment.id));
    onChange(value.replace(new RegExp(`!?\\[[^\\]]*\\]\\(${escapeRegExp(attachment.url)}\\)\\n?`, 'g'), ''));
  }

  function keyDown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); onSubmitShortcut?.(); }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') { event.preventDefault(); wrap('**'); }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'i') { event.preventDefault(); wrap('_'); }
  }

  const toolButton = 'grid size-7 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40';

  return (
    <div
      className={cn(
        'rounded-lg border bg-background shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30',
        tone === 'note' && 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10',
        dragging && 'border-primary ring-[3px] ring-primary/20',
      )}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        upload([...event.dataTransfer.files]);
      }}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-inherit px-1.5 py-1">
        <div role="tablist" aria-label="Editor mode" className="mr-1 flex rounded-md bg-muted/70 p-0.5">
          {['write', 'preview'].map(item => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={mode === item}
              onClick={() => setMode(item)}
              className={cn('rounded-[5px] px-2 py-0.5 text-xs font-medium capitalize text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50', mode === item && 'bg-background text-foreground shadow-xs')}
            >
              {item}
            </button>
          ))}
        </div>
        {tools.map(({ label, icon: Icon, run }) => (
          <Tooltip key={label} content={label} side="top">
            <button type="button" className={toolButton} onClick={run} disabled={disabled || mode !== 'write'} aria-label={label}>
              <Icon className="size-4" aria-hidden="true" />
            </button>
          </Tooltip>
        ))}
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <Tooltip content={canUpload ? 'Insert image' : uploadHint} side="top">
          <button type="button" className={toolButton} disabled={disabled} aria-label="Insert image" onClick={() => { fileInput.current.accept = 'image/png,image/jpeg,image/gif,image/webp'; fileInput.current.click(); }}>
            <ImagePlus className="size-4" aria-hidden="true" />
          </button>
        </Tooltip>
        <Tooltip content={canUpload ? 'Attach file' : uploadHint} side="top">
          <button type="button" className={toolButton} disabled={disabled} aria-label="Attach file" onClick={() => { fileInput.current.accept = ACCEPT; fileInput.current.click(); }}>
            <Paperclip className="size-4" aria-hidden="true" />
          </button>
        </Tooltip>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={event => { upload([...event.target.files]); event.target.value = ''; }}
        />
      </div>

      {mode === 'write' ? (
        <textarea
          id={id}
          ref={textarea}
          value={value}
          onChange={event => onChange(event.target.value)}
          onKeyDown={keyDown}
          onPaste={event => {
            const pasted = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
            if (pasted.length) { event.preventDefault(); upload(pasted); }
          }}
          rows={rows}
          disabled={disabled}
          placeholder={placeholder}
          aria-describedby={describedBy}
          className="block w-full resize-y bg-transparent px-3 py-2.5 text-sm leading-6 outline-none placeholder:text-muted-foreground"
        />
      ) : (
        <div className="min-h-28 px-3 py-2.5">
          {value.trim() ? <Markdown text={value} /> : <p className="text-sm text-muted-foreground">Nothing to preview.</p>}
        </div>
      )}

      {(files.length > 0 || uploading.length > 0 || error) && (
        <div className="grid gap-2 border-t border-inherit px-3 py-2">
          <ul className="flex flex-wrap gap-1.5">
            {files.map(file => (
              <li key={file.id} className="flex items-center gap-1.5 rounded-md border bg-card py-1 pl-2 pr-1 text-xs">
                <FileText className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="max-w-40 truncate">{file.filename}</span>
                <span className="text-muted-foreground">{formatBytes(file.size)}</span>
                <button type="button" onClick={() => remove(file)} aria-label={`Remove ${file.filename}`} className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground">
                  <X className="size-3" aria-hidden="true" />
                </button>
              </li>
            ))}
            {uploading.map(item => (
              <li key={item.key} className="flex items-center gap-1.5 rounded-md border border-dashed py-1 px-2 text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> Uploading {item.name}…
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      )}

      <p className="border-t border-inherit px-3 py-1.5 text-[11px] text-muted-foreground">
        Markdown supported · Paste or drop images · ``` for code blocks{onSubmitShortcut ? ' · ⌘/Ctrl+Enter to send' : ''}
      </p>
    </div>
  );
}
