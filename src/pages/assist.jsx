import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUp, BookOpen, CircleAlert, ClipboardList, ExternalLink, FileText, Lightbulb, LoaderCircle, Paperclip,
  RotateCcw, Sparkles, Ticket, Wrench, X,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { Avatar } from '@/components/common/avatar';
import { DraftPanel } from '@/components/tickets/draft-panel';
import { ContactOptions } from '@/components/common/contact-options';
import { MAX_BYTES, uploadFile } from '@/components/common/markdown-editor';
import { ProductIcon } from '@/components/common/product-icon';
import { useApi } from '@/lib/api';
import { useAssistant } from '@/lib/assistant';
import { formatBytes } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { useProducts } from '@/lib/products';
import { Link, navigate, useSearchParam } from '@/lib/router';
import { useSession } from '@/lib/session';
import { canSubmit } from '@/lib/tickets';
import { PageColumn } from '@/components/layout/app-shell';
import { Loading } from '@/components/common/load-state';
import { PaidOnlyNotice } from '@/components/common/paid-only';
import { cn } from '@/lib/utils';

const starters = [
  { icon: Wrench, label: 'Something isn’t working', text: 'Something isn’t working: ' },
  { icon: Lightbulb, label: 'I have a question', text: 'I have a question: ' },
  { icon: Sparkles, label: 'I’d like a feature', text: 'I’d like to request a feature: ' },
];

function AssistantAvatar() {
  return <img src="/atm-support-agent.svg" alt="" className="size-8 shrink-0 rounded-full" />;
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-3" role="status" aria-label="ATM Assist is typing">
      <AssistantAvatar />
      <div className="flex gap-1 rounded-2xl rounded-bl-sm bg-muted px-4 py-3">
        {[0, 150, 300].map(delay => (
          <span key={delay} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/70" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </div>
    </div>
  );
}

function SuggestionCard({ article, onOpen }) {
  const { byId } = useProducts();
  const product = article.product && byId.get(article.product);
  return (
    <button
      type="button"
      onClick={() => onOpen(article.slug)}
      className="group grid gap-1.5 rounded-xl border bg-card p-3 text-left shadow-xs outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        {product ? <><ProductIcon product={product} className="size-5 [&_img]:size-3" /> {product.name}</> : <><BookOpen className="size-3.5" aria-hidden="true" /> Article</>}
      </span>
      <span className="text-[13px] font-semibold leading-snug">{article.title}</span>
      <span className="line-clamp-2 text-xs text-muted-foreground">{article.summary}</span>
      <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-foreground/80 group-hover:text-foreground">
        Read the fix <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </button>
  );
}

function Message({ message, onOpenArticle, userName }) {
  if (message.role === 'user') {
    return (
      <div className="flex items-end justify-end gap-3">
        <div className="grid max-w-[85%] justify-items-end gap-1.5">
          <div className={cn('rounded-2xl rounded-br-sm px-4 py-2.5', message.quick ? 'border bg-background' : 'bg-primary text-primary-foreground')}>
            {message.quick
              ? <p className="text-sm">{message.content}</p>
              : <Markdown text={message.content} className="text-primary-foreground [&_a]:text-inherit [&_code]:bg-primary-foreground/15 [&_pre]:border-primary-foreground/20 [&_pre]:bg-primary-foreground/10" />}
          </div>
          {message.attachments?.length > 0 && (
            <div className="flex flex-wrap justify-end gap-1.5">
              {message.attachments.map(file => file.contentType.startsWith('image/')
                ? <a key={file.id} href={file.url} target="_blank" rel="noopener noreferrer"><img src={file.url} alt={file.filename} className="h-20 rounded-lg border object-cover" /></a>
                : <span key={file.id} className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs"><FileText className="size-3.5" aria-hidden="true" /> {file.filename}</span>)}
            </div>
          )}
        </div>
        <Avatar name={userName} className="max-sm:hidden" />
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <AssistantAvatar />
      <div className="grid min-w-0 max-w-[85%] gap-2.5">
        <div className="rounded-2xl rounded-tl-sm bg-muted px-4 py-2.5">
          <Markdown text={message.content} />
        </div>
        {message.suggestions?.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {message.suggestions.map(article => <SuggestionCard key={article.slug} article={article} onOpen={onOpenArticle} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function QuickReplies({ replies, onPick, disabled }) {
  if (!replies?.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pl-11" role="group" aria-label="Suggested replies">
      {replies.map(reply => (
        <button
          key={reply.label}
          type="button"
          disabled={disabled}
          onClick={() => onPick(reply)}
          className={cn(
            'rounded-full border px-3.5 py-1.5 text-[13px] font-medium shadow-xs outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50',
            reply.action === 'create' && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
            reply.action === 'resolve' && 'border-success/40 text-success hover:bg-success/10',
          )}
        >
          {reply.label}
        </button>
      ))}
    </div>
  );
}

function Composer({ onSend, disabled, value, onChange, inputRef }) {
  const { user } = useSession();
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const fileInput = useRef(null);

  // Grow with the text, up to a limit.
  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 220)}px`;
  }, [value, inputRef]);

  async function upload(list) {
    setError('');
    if (!user) return setError('Sign in to attach screenshots and files. You can paste error text instead.');
    for (const file of list) {
      if (file.size > MAX_BYTES) { setError(`${file.name} is larger than 4 MB.`); continue; }
      setUploading(count => count + 1);
      try { const attachment = await uploadFile(file); setFiles(current => [...current, attachment]); }
      catch (failure) { setError(failure.message); }
      finally { setUploading(count => count - 1); }
    }
  }

  async function submit(event) {
    event?.preventDefault();
    const text = value.trim() || (files.length ? 'Here’s a screenshot.' : '');
    if (!text || disabled || uploading) return;
    const sent = await onSend(text, { attachments: files });
    if (sent) { onChange(''); setFiles([]); }
  }

  return (
    <form onSubmit={submit} className="grid gap-2">
      <div
        className="rounded-2xl border bg-background shadow-sm transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30"
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); upload([...event.dataTransfer.files]); } }}
      >
        {(files.length > 0 || uploading > 0) && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {files.map(file => (
              <span key={file.id} className="flex items-center gap-1.5 rounded-lg border bg-muted/50 py-1 pl-1 pr-1.5 text-xs">
                {file.contentType.startsWith('image/')
                  ? <img src={file.url} alt="" className="size-8 rounded object-cover" />
                  : <FileText className="ml-1 size-4 text-muted-foreground" aria-hidden="true" />}
                <span className="max-w-32 truncate">{file.filename}</span>
                <span className="text-muted-foreground">{formatBytes(file.size)}</span>
                <button type="button" onClick={() => setFiles(current => current.filter(item => item.id !== file.id))} aria-label={`Remove ${file.filename}`} className="grid size-5 place-items-center rounded hover:bg-accent">
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ))}
            {uploading > 0 && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> Uploading…</span>}
          </div>
        )}
        <div className="flex items-end gap-1 p-2">
          <Tooltip content={user ? 'Attach a screenshot or file' : 'Sign in to attach files'} side="top">
            <button type="button" onClick={() => fileInput.current.click()} aria-label="Attach a screenshot or file" disabled={disabled} className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50">
              <Paperclip className="size-[18px]" aria-hidden="true" />
            </button>
          </Tooltip>
          <input ref={fileInput} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp,.txt,.log,.json,.yaml,.yml,.csv,.pdf,.zip" onChange={event => { upload([...event.target.files]); event.target.value = ''; }} />
          <label htmlFor="assist-input" className="sr-only">Message ATM Assist</label>
          <textarea
            id="assist-input"
            ref={inputRef}
            rows={1}
            value={value}
            onChange={event => onChange(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event); }}
            onPaste={event => {
              const images = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
              if (images.length) { event.preventDefault(); upload(images); }
            }}
            placeholder="Describe the problem, paste an error, or drop a screenshot…"
            className="max-h-56 min-h-9 flex-1 resize-none bg-transparent px-1 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground"
          />
          <button type="submit" aria-label="Send" disabled={disabled || uploading > 0 || (!value.trim() && !files.length)} className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:opacity-30">
            <ArrowUp className="size-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>
      {error && <p role="alert" className="px-2 text-xs text-destructive">{error}</p>}
      <p className="px-2 text-center text-[11px] text-muted-foreground">
        Enter to send · Shift+Enter for a new line · Use ``` for code · Leave out passwords and API keys
      </p>
    </form>
  );
}

function ArticlePreview({ slug, onBack }) {
  const { user } = useSession();
  const { data, error, loading } = useApi(user ? `/api/kb/${encodeURIComponent(slug)}` : null);
  const article = data?.article;
  return (
    <div className="grid gap-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 justify-self-start text-xs text-muted-foreground hover:text-foreground">
        <ClipboardList className="size-3.5" aria-hidden="true" /> Back to your ticket
      </button>
      {!user ? (
        <div className="grid gap-3 rounded-lg border bg-card p-4">
          <p className="text-sm font-medium">Sign in to read this article</p>
          <p className="text-[13px] text-muted-foreground">The knowledge base is available to everyone with an account. Creating one is free.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild><Link to="/login?next=/assist">Sign in</Link></Button>
            <Button size="sm" variant="outline" asChild><Link to="/signup?next=/assist">Create an account</Link></Button>
          </div>
        </div>
      ) : loading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Loading article…</p>
        : error ? <p className="text-sm text-destructive">{error.message}</p>
          : (
            <>
              <div>
                <h2 className="text-base font-semibold leading-snug">{article.title}</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">{article.summary}</p>
              </div>
              {/* Knowledge base articles come from this repository, rendered by the server. */}
              <article className="prose prose-chat max-w-none" dangerouslySetInnerHTML={{ __html: article.html }} />
              <a href={`/kb/${slug}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-medium hover:underline">
                Open in a new tab <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </>
          )}
    </div>
  );
}

function AssistWorkspace() {
  const assistant = useAssistant();
  const { session, send, resolve, reset, pending, error } = assistant;
  const { user } = useSession();
  const [text, setText] = useState('');
  const [article, setArticle] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const scroller = useRef(null);
  const input = useRef(null);
  const initialQuery = useSearchParam('q');
  const [queued, setQueued] = useState(null);

  useEffect(() => { document.title = 'ATM Assist | Apps That Matter Support'; }, []);

  // A question typed on the home page starts a new conversation. It waits for any
  // saved conversation to load and be cleared, so it isn't added to the old one.
  useEffect(() => {
    if (!initialQuery || pending === 'resume') return;
    navigate('/assist', { replace: true });
    reset();
    setQueued(initialQuery);
  }, [initialQuery, pending, reset]);
  useEffect(() => {
    if (!queued || session) return;
    setQueued(null);
    send(queued);
  }, [queued, session, send]);

  const messages = session?.messages ?? [];
  const last = messages.at(-1);
  const open = !session || session.outcome === 'open';
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [messages.length, pending]);

  async function pick(reply) {
    if (reply.action === 'resolve') return resolve();
    if (reply.action === 'create') { setArticle(null); setSheetOpen(true); return document.getElementById('draft-summary')?.focus(); }
    await send(reply.label, reply.set ? { set: reply.set } : {});
  }

  function openArticle(slug) {
    setArticle(slug);
    setSheetOpen(true);
  }

  function startOver() {
    reset();
    setArticle(null);
    setText('');
    input.current?.focus();
  }

  const greeting = {
    role: 'assistant',
    content: `Hi${user?.displayName ? ` ${user.displayName.split(' ')[0]}` : ''}, I’m **ATM Assist**. Tell me what’s going wrong, in your own words. Paste error messages or code, or attach a screenshot.\n\nI’ll look for a fix first. If I can’t find one, I’ll draft a ticket for the support team so you don’t have to fill in a form.`,
  };
  const shown = messages.length ? messages : [greeting];
  const userName = user?.displayName || user?.email || 'You';
  const ready = session?.ready && open;

  const side = article
    ? <ArticlePreview slug={article} onBack={() => setArticle(null)} />
    : <DraftPanel assistant={assistant} onClose={() => setSheetOpen(false)} />;

  return (
    <div className="flex h-full min-h-0">
      <section className="flex min-w-0 flex-1 flex-col" aria-label="Conversation with ATM Assist">
        <header className="flex items-center gap-3 border-b px-4 py-2.5 sm:px-6">
          <AssistantAvatar />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold">ATM Assist</h1>
            <p className="text-xs text-muted-foreground">Finds a fix or drafts your ticket · usually answers in seconds</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {session && (
              <Button variant="ghost" size="sm" onClick={startOver}><RotateCcw aria-hidden="true" /> <span className="max-sm:hidden">New conversation</span></Button>
            )}
            {canSubmit(user) && <Button variant="ghost" size="sm" asChild className="max-sm:hidden"><Link to="/new"><ClipboardList aria-hidden="true" /> Use the form</Link></Button>}
          </div>
        </header>

        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          <div className="mx-auto grid w-full max-w-3xl gap-5 px-4 py-6 sm:px-6">
            {shown.map((message, index) => (
              <Message key={`${index}-${message.at ?? ''}`} message={message} onOpenArticle={openArticle} userName={userName} />
            ))}
            {pending === 'message' && <TypingIndicator />}
            {open && pending !== 'message' && last?.role === 'assistant' && <QuickReplies replies={last.quickReplies} onPick={pick} disabled={Boolean(pending)} />}

            {!session && pending !== 'resume' && (
              <div className="grid gap-2 pl-11 sm:grid-cols-3">
                {starters.map(({ icon: Icon, label, text: prefix }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => { setText(prefix); input.current?.focus(); }}
                    className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-left text-[13px] font-medium shadow-xs hover:bg-accent/60"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand text-brand-foreground"><Icon className="size-4" aria-hidden="true" /></span>
                    {label}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        </div>

        <div className="border-t bg-background px-4 pb-4 pt-3 sm:px-6">
          <div className="mx-auto max-w-3xl">
            {ready && (
              <button type="button" onClick={() => { setArticle(null); setSheetOpen(true); }} className="mb-2 flex w-full items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-left text-[13px] lg:hidden">
                <Ticket className="size-4" aria-hidden="true" /> Your ticket is ready to review <ArrowRight className="ml-auto size-4" aria-hidden="true" />
              </button>
            )}
            {open
              ? <Composer onSend={send} disabled={Boolean(pending)} value={text} onChange={setText} inputRef={input} />
              : (
                <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
                  <span className="text-muted-foreground">This conversation has ended.</span>
                  <Button size="sm" onClick={startOver}><RotateCcw aria-hidden="true" /> Start a new conversation</Button>
                </div>
              )}
            <ContactOptions variant="inline" className="mt-2.5" />
          </div>
        </div>
      </section>

      <aside className="w-96 shrink-0 overflow-y-auto border-l bg-muted/30 p-5 max-lg:hidden" aria-label={article ? 'Article' : 'Ticket draft'}>
        {side}
      </aside>

      {sheetOpen && (
        <div className="fixed inset-0 z-30 flex flex-col bg-background lg:hidden" role="dialog" aria-modal="true" aria-label={article ? 'Article' : 'Ticket draft'}>
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <span className="text-sm font-semibold">{article ? 'Suggested fix' : 'Your ticket'}</span>
            <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close" className="grid size-8 place-items-center rounded-md hover:bg-accent"><X className="size-4" aria-hidden="true" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{side}</div>
        </div>
      )}
    </div>
  );
}

// ATM Assist is for paid customers and the support team; guests see why they can't use it.
export function AssistPage() {
  const { user, loading } = useSession();
  if (loading) return <PageColumn><Loading /></PageColumn>;
  if (!canSubmit(user)) return <PageColumn className="max-w-2xl pt-8"><PaidOnlyNotice /></PageColumn>;
  return <AssistWorkspace />;
}
