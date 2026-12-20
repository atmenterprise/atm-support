import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUp, BookOpen, ChevronRight, CircleAlert, ClipboardList, ExternalLink, FileText, Lightbulb, ListChecks,
  LoaderCircle, Paperclip, RotateCcw, Search, ShieldCheck, Sparkles, Ticket, Wrench, X,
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

// The icon for each kind of step ATM Assist reports while it works.
const stepIcons = { think: Sparkles, search: Search, read: BookOpen, skill: ListChecks, attachment: Paperclip, check: ShieldCheck };

const formatTook = seconds => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

function useElapsed(startedAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.floor((now - startedAt) / 1000));
}

function StepRow({ step, current }) {
  const Icon = stepIcons[step.kind] ?? Sparkles;
  return (
    <li className={cn('assist-step-in flex items-start gap-2 text-[13px] leading-5', current ? 'font-medium' : 'text-muted-foreground')}>
      {current
        ? <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        : <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
      <span className={cn('min-w-0 break-words', current && 'assist-shimmer')}>{step.label}</span>
    </li>
  );
}

/*
 * What ATM Assist is doing while the customer waits: the steps the AI agent reports (searching
 * a product's documentation, reading a section, checking the answer), the latest one live.
 */
function WorkingPanel({ progress }) {
  const elapsed = useElapsed(progress.startedAt);
  const steps = progress.steps;
  const current = steps.at(-1) ?? { kind: 'think', label: elapsed < 2 ? 'Reading your message' : 'Thinking' };
  const done = steps.slice(0, -1);
  const shown = done.slice(-4);
  const earlier = done.length - shown.length;
  return (
    <div className="flex items-start gap-3">
      <AssistantAvatar />
      <div role="status" aria-label={`ATM Assist: ${current.label}`} className="grid w-full min-w-0 max-w-md gap-2 rounded-2xl rounded-tl-sm border bg-card px-4 py-3 shadow-xs">
        {earlier > 0 && <p className="text-xs text-muted-foreground">{earlier} earlier {earlier === 1 ? 'step' : 'steps'}</p>}
        <ol className="grid gap-1.5">
          {shown.map((step, index) => <StepRow key={`${earlier + index}`} step={step} />)}
          <StepRow key={`current-${steps.length}`} step={current} current />
        </ol>
        <p className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span>{elapsed >= 20 ? 'Still working. A careful answer can take up to a minute.' : 'Working on it'}</span>
          <span className="tabular-nums">{formatTook(elapsed)}</span>
        </p>
      </div>
    </div>
  );
}

// Above an answer: how long ATM Assist worked on it, and its steps when opened.
function WorkLog({ steps, took }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-1.5">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 justify-self-start rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden="true" />
        Worked for {formatTook(took ?? 1)} · {steps.length} {steps.length === 1 ? 'step' : 'steps'}
      </button>
      {open && (
        <ol className="ml-1.5 grid gap-1 border-l pl-3">
          {steps.map((step, index) => <StepRow key={index} step={step} />)}
        </ol>
      )}
    </div>
  );
}

/*
 * Shows a new answer a few words at a time, over about a second, so it reads like a reply
 * rather than a page that loaded. The answer was checked in full before it arrived: this is
 * only how it appears. Off when the customer prefers reduced motion.
 */
function useReveal(text, active, onDone) {
  const [count, setCount] = useState(active ? 0 : Infinity);
  useEffect(() => {
    if (!active) return undefined;
    const total = text.split(/(\s+)/).length;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || total < 8) {
      setCount(Infinity);
      onDone();
      return undefined;
    }
    const perTick = Math.max(2, Math.ceil(total / 45));
    let shown = 0;
    const timer = setInterval(() => {
      shown += perTick;
      if (shown < total) return setCount(shown);
      clearInterval(timer);
      setCount(Infinity);
      onDone();
    }, 25);
    return () => clearInterval(timer);
  }, [active, text, onDone]);
  return count === Infinity ? text : text.split(/(\s+)/).slice(0, count).join('');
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

function Message({ message, onOpenArticle, userName, reveal = false, onRevealed }) {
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

  return <AssistantMessage message={message} onOpenArticle={onOpenArticle} reveal={reveal} onRevealed={onRevealed} />;
}

function AssistantMessage({ message, onOpenArticle, reveal, onRevealed }) {
  const text = useReveal(message.content, reveal, onRevealed);
  const revealing = text !== message.content;
  return (
    <div className="flex items-start gap-3">
      <AssistantAvatar />
      <div className="grid min-w-0 max-w-[85%] gap-2.5">
        {message.steps?.length > 0 && <WorkLog steps={message.steps} took={message.took} />}
        <div className="rounded-2xl rounded-tl-sm bg-muted px-4 py-2.5">
          <Markdown text={text} />
        </div>
        {!revealing && message.suggestions?.length > 0 && (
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
  const { session, send, resolve, reset, pending, error, progress, fresh, revealed } = assistant;
  const { user } = useSession();
  const [text, setText] = useState('');
  const [article, setArticle] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const scroller = useRef(null);
  const content = useRef(null);
  // Follows the conversation as it grows, unless the customer has scrolled up to read.
  const following = useRef(true);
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
  useEffect(() => {
    const outer = scroller.current;
    const inner = content.current;
    if (!outer || !inner) return undefined;
    const observer = new ResizeObserver(() => { if (following.current) outer.scrollTop = outer.scrollHeight; });
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  // Sending a message always brings the conversation back to the bottom.
  useEffect(() => { if (pending === 'message') following.current = true; }, [pending]);
  const revealing = Boolean(fresh) && last?.role === 'assistant' && last.at === fresh;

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
            <p className="text-xs text-muted-foreground">Finds a fix or drafts your ticket · shows each step as it works</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {session && (
              <Button variant="ghost" size="sm" onClick={startOver}><RotateCcw aria-hidden="true" /> <span className="max-sm:hidden">New conversation</span></Button>
            )}
            {canSubmit(user) && <Button variant="ghost" size="sm" asChild className="max-sm:hidden"><Link to="/new"><ClipboardList aria-hidden="true" /> Use the form</Link></Button>}
          </div>
        </header>

        <div
          ref={scroller}
          onScroll={event => {
            const element = event.currentTarget;
            following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
          }}
          className="min-h-0 flex-1 overflow-y-auto"
          aria-live="polite"
        >
          <div ref={content} className="mx-auto grid w-full max-w-3xl gap-5 px-4 py-6 sm:px-6">
            {shown.map((message, index) => (
              <Message
                key={`${index}-${message.at ?? ''}`}
                message={message}
                onOpenArticle={openArticle}
                userName={userName}
                reveal={revealing && index === shown.length - 1}
                onRevealed={revealed}
              />
            ))}
            {pending === 'message' && (progress ? <WorkingPanel progress={progress} /> : <TypingIndicator />)}
            {open && pending !== 'message' && !revealing && last?.role === 'assistant' && <QuickReplies replies={last.quickReplies} onPick={pick} disabled={Boolean(pending)} />}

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
