import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, BookOpen, Bot, Check, CircleAlert, Copy, Download, FileText, History, Lock, LoaderCircle, Send, SlidersHorizontal,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { PageColumn } from '@/components/layout/app-shell';
import { Avatar } from '@/components/common/avatar';
import { LoadError, Loading } from '@/components/common/load-state';
import { MarkdownEditor } from '@/components/common/markdown-editor';
import { PageHeader } from '@/components/layout/page-header';
import { ProductIcon } from '@/components/common/product-icon';
import { SignInPrompt } from '@/components/common/sign-in-prompt';
import { SeverityLabel, StatusBadge } from '@/components/tickets/ticket-badges';
import {
  AssigneeSelect, GithubLinksEditor, ProductSelect, Property, ReadOnlyValue, SeveritySelect, StatusSelect, TypeSelect, VersionInput,
} from '@/components/tickets/ticket-fields';
import { api, useApi } from '@/lib/api';
import { formatBytes, formatDateTime, formatRelative } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { useProducts } from '@/lib/products';
import { Link } from '@/lib/router';
import { useSession } from '@/lib/session';
import { STATUSES, TYPES, canSubmit, isStaff } from '@/lib/tickets';
import { cn } from '@/lib/utils';

const roleBadges = {
  agent: { label: 'Support', className: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300' },
  admin: { label: 'Support', className: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300' },
  bot: { label: 'Bot', className: 'bg-brand text-brand-foreground' },
};

function Attachments({ attachments, body }) {
  // Files already shown inline in the message aren't repeated.
  const extra = attachments.filter(file => !body.includes(file.url));
  if (!extra.length) return null;
  const images = extra.filter(file => file.contentType.startsWith('image/'));
  const others = extra.filter(file => !file.contentType.startsWith('image/'));
  return (
    <div className="mt-3 grid gap-2">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map(file => (
            <a key={file.id} href={file.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border">
              <img src={file.url} alt={file.filename} className="h-24 w-auto max-w-48 object-cover" />
            </a>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {others.map(file => (
            <li key={file.id}>
              <a href={file.url} className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-xs hover:bg-accent">
                <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="max-w-48 truncate font-medium">{file.filename}</span>
                <span className="text-muted-foreground">{formatBytes(file.size)}</span>
                <Download className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Message({ entry }) {
  const note = entry.kind === 'note';
  const badge = roleBadges[entry.author.role];
  return (
    <article
      className={cn('flex gap-3 px-5 py-4 sm:px-6', note && 'border-l-4 border-amber-400 bg-amber-50 pl-4 sm:pl-5 dark:bg-amber-500/10')}
      aria-label={`${note ? 'Internal note' : 'Message'} from ${entry.author.name}`}
    >
      <Avatar name={entry.author.name} role={entry.author.role} />
      <div className="min-w-0 flex-1">
        <header className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold">{entry.author.name}</span>
          {badge && <span className={cn('rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide', badge.className)}>{badge.label}</span>}
          {entry.author.isRequester && <span className="text-xs text-muted-foreground">Requester</span>}
          {note && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              <Lock className="size-3" aria-hidden="true" /> Internal note
            </span>
          )}
          <time dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)} className="ml-auto text-xs text-muted-foreground">
            {formatRelative(entry.createdAt)}
          </time>
        </header>
        <Markdown text={entry.body} />
        <Attachments attachments={entry.attachments} body={entry.body} />
      </div>
    </article>
  );
}

function Event({ entry }) {
  return (
    <div className="flex items-center gap-2 px-5 py-1.5 text-xs text-muted-foreground sm:px-6">
      <History className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0"><span className="font-medium text-foreground/80">{entry.author.name}</span> · {entry.body}</span>
      <time dateTime={entry.createdAt} title={formatDateTime(entry.createdAt)} className="ml-auto shrink-0">{formatRelative(entry.createdAt)}</time>
    </div>
  );
}

function Composer({ ticket, staff, onPosted }) {
  const { user } = useSession();
  const [kind, setKind] = useState('reply');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState(ticket.status === 'new' ? 'open' : ticket.status);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [assisting, setAssisting] = useState(false);

  useEffect(() => { setStatus(ticket.status === 'new' ? 'open' : ticket.status); }, [ticket.status]);

  if (!staff && ticket.status === 'closed') {
    return (
      <div className="border-t bg-muted/40 px-6 py-4 text-sm text-muted-foreground">
        This request is closed.{' '}
        {canSubmit(user) && <><Link to="/new" className="font-medium text-foreground underline underline-offset-4">Submit a new request</Link> and mention #{ticket.number}.</>}
      </div>
    );
  }

  async function submit() {
    if (!body.trim() || pending) return;
    setPending(true);
    setError('');
    try {
      const result = await api(`/api/tickets/${ticket.number}/comments`, {
        method: 'POST',
        body: { body, kind, attachments: files.map(file => file.id), ...(staff && { status }) },
      });
      setBody('');
      setFiles([]);
      onPosted(result);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  async function assist() {
    setAssisting(true);
    setError('');
    try { onPosted(await api(`/api/tickets/${ticket.number}/assist`, { method: 'POST' })); }
    catch (failure) { setError(failure.message); }
    finally { setAssisting(false); }
  }

  const note = kind === 'note';
  return (
    <div className="border-t bg-background px-4 pb-4 pt-3 sm:px-6">
      {staff && (
        <div role="tablist" aria-label="Message type" className="mb-2 flex gap-4 text-[13px]">
          {[['reply', 'Public reply'], ['note', 'Internal note']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={kind === value}
              onClick={() => setKind(value)}
              className={cn(
                'border-b-2 border-transparent pb-1 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground',
                kind === value && (value === 'note' ? 'border-amber-500 text-foreground' : 'border-primary text-foreground'),
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <MarkdownEditor
        id="reply"
        value={body}
        onChange={setBody}
        files={files}
        onFilesChange={setFiles}
        tone={note ? 'note' : 'default'}
        rows={4}
        disabled={pending}
        onSubmitShortcut={submit}
        placeholder={note ? 'Add a note only the support team can see…' : staff ? `Reply to ${ticket.requester.name}…` : 'Add a reply, more details, or a screenshot…'}
      />
      {error && (
        <Alert variant="destructive" className="mt-2">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-muted-foreground">
          {note ? <><Lock className="mr-1 inline size-3" aria-hidden="true" />Only the support team sees internal notes.</>
            : staff ? `${ticket.requester.name} sees public replies.`
              : ['pending', 'solved'].includes(ticket.status) ? 'Replying reopens this request.' : 'The support team is notified when you reply.'}
        </p>
        {staff && (
          <Button type="button" variant="outline" size="sm" onClick={assist} disabled={assisting}>
            {assisting ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Bot aria-hidden="true" />} Ask ATM Assist
          </Button>
        )}
        {staff ? (
          <div className="flex items-center">
            <Button type="button" size="sm" onClick={submit} disabled={pending || !body.trim()} className="rounded-r-none">
              {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
              Submit as {STATUSES[status].label}
            </Button>
            <label className="sr-only" htmlFor="submit-status">Status after submitting</label>
            <select
              id="submit-status"
              value={status}
              onChange={event => setStatus(event.target.value)}
              className="h-8 rounded-r-md border-l border-primary-foreground/20 bg-primary px-1.5 text-[13px] text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {Object.entries(STATUSES).filter(([key]) => key !== 'new').map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select>
          </div>
        ) : (
          <Button type="button" size="sm" onClick={submit} disabled={pending || !body.trim()}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />} Send reply
          </Button>
        )}
      </div>
    </div>
  );
}

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})}
      aria-label={label}
      className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
    </button>
  );
}

function Properties({ ticket, staff, onPatch, saving }) {
  const { active, byId } = useProducts();
  const agents = useApi(staff ? '/api/agents' : null).data?.agents ?? [];
  const [version, setVersion] = useState(ticket.version);
  useEffect(() => setVersion(ticket.version), [ticket.version]);

  const product = byId.get(ticket.product) ?? { id: ticket.product, name: ticket.product, versions: [] };
  // A retired product stays selectable on its own tickets.
  const productOptions = active.some(item => item.id === product.id) ? active : [...active, product];

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold">Ticket properties</h2>
        <span aria-live="polite" className="text-[11px] text-muted-foreground">{saving === 'saving' ? 'Saving…' : saving === 'saved' ? 'Saved' : ''}</span>
      </div>

      <Property label="Requester">
        <div className="flex items-center gap-2">
          <Avatar name={ticket.requester.name} className="size-7 text-[10px]" />
          <div className="grid min-w-0 text-[13px]">
            <span className="truncate font-medium">{ticket.requester.name}</span>
            <span className="truncate text-xs text-muted-foreground">{ticket.requester.email}</span>
          </div>
        </div>
      </Property>

      <Property label="Assignee" htmlFor={staff ? 'prop-assignee' : undefined}>
        {staff
          ? <AssigneeSelect id="prop-assignee" value={ticket.assignee?.id} agents={agents} onChange={assigneeId => onPatch({ assigneeId })} />
          : <ReadOnlyValue>{ticket.assignee?.name ?? 'Not assigned yet'}</ReadOnlyValue>}
      </Property>

      <div className="grid grid-cols-2 gap-3">
        <Property label="Type" htmlFor={staff ? 'prop-type' : undefined}>
          {staff ? <TypeSelect id="prop-type" value={ticket.type} onChange={type => onPatch({ type })} /> : <ReadOnlyValue>{TYPES[ticket.type]}</ReadOnlyValue>}
        </Property>
        <Property label="Severity" htmlFor={staff ? 'prop-severity' : undefined}>
          {staff ? <SeveritySelect id="prop-severity" value={ticket.severity} onChange={severity => onPatch({ severity })} /> : <ReadOnlyValue><SeverityLabel severity={ticket.severity} /></ReadOnlyValue>}
        </Property>
      </div>

      <Property label="Status" htmlFor={staff ? 'prop-status' : undefined}>
        {staff ? <StatusSelect id="prop-status" value={ticket.status} onChange={status => onPatch({ status })} /> : <ReadOnlyValue><StatusBadge status={ticket.status} /></ReadOnlyValue>}
      </Property>

      <Property label="Product impacted" htmlFor={staff ? 'prop-product' : undefined}>
        {staff
          ? <ProductSelect id="prop-product" value={ticket.product} products={productOptions} onChange={value => onPatch({ product: value })} />
          : <ReadOnlyValue><span className="flex items-center gap-2"><ProductIcon product={product} className="size-6 [&_img]:size-3.5" /> {product.name}</span></ReadOnlyValue>}
      </Property>

      <Property label="Product version" htmlFor="prop-version">
        <VersionInput
          id="prop-version"
          value={version}
          versions={product.versions}
          onChange={setVersion}
          onCommit={() => { if (version.trim() !== ticket.version) onPatch({ version: version.trim() }); }}
        />
      </Property>

      <Property label="GitHub issues and pull requests" htmlFor="prop-github">
        <GithubLinksEditor id="prop-github" links={ticket.githubLinks} onChange={githubLinks => onPatch({ githubLinks })} />
      </Property>

      <div className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
        <span>Created {formatDateTime(ticket.createdAt)}</span>
        <span>Updated {formatRelative(ticket.updatedAt)}</span>
        <span className="flex items-center gap-1">
          Reference <code className="truncate font-mono text-[11px]">{ticket.reference.slice(0, 8)}…</code>
          <CopyButton text={ticket.reference} label="Copy full reference" />
        </span>
      </div>
    </div>
  );
}

function ContextPanel({ ticket }) {
  const { byId } = useProducts();
  const { data } = useApi('/api/kb');
  const articles = (data?.articles ?? []).filter(article => article.product === ticket.product || !article.product)
    .sort((a, b) => Number(b.product === ticket.product) - Number(a.product === ticket.product)).slice(0, 4);
  const product = byId.get(ticket.product);

  return (
    <div className="grid gap-5">
      <section className="grid gap-3 rounded-lg border bg-card p-4">
        <div className="flex items-center gap-3">
          <Avatar name={ticket.requester.name} className="size-10" />
          <div className="grid min-w-0">
            <span className="truncate text-sm font-semibold">{ticket.requester.name}</span>
            <a href={`mailto:${ticket.requester.email}`} className="truncate text-xs text-muted-foreground hover:underline">{ticket.requester.email}</a>
          </div>
        </div>
        {product && (
          <div className="flex items-center gap-2 border-t pt-3 text-[13px]">
            <ProductIcon product={product} className="size-6 [&_img]:size-3.5" />
            <span className="font-medium">{product.name}</span>
            {ticket.version && <span className="text-muted-foreground">v{ticket.version}</span>}
          </div>
        )}
      </section>

      {articles.length > 0 && (
        <section className="grid gap-2">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold"><BookOpen className="size-3.5" aria-hidden="true" /> Related articles</h2>
          <ul className="grid gap-1">
            {articles.map(article => (
              <li key={article.slug}>
                <Link to={`/kb/${article.slug}`} className="block rounded-md px-2 py-1.5 text-[13px] hover:bg-accent">
                  <span className="line-clamp-2 font-medium">{article.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TicketWorkspace({ number }) {
  const { user } = useSession();
  const staff = isStaff(user);
  const loaded = useApi(`/api/tickets/${encodeURIComponent(number)}`);
  const [local, setLocal] = useState(null);
  const [saving, setSaving] = useState('');
  const [patchError, setPatchError] = useState('');
  const timeline = useRef(null);
  const current = local ?? loaded.data;
  const ticket = current?.ticket;
  const count = current?.conversation.length ?? 0;

  useEffect(() => { if (ticket) document.title = `#${ticket.number} ${ticket.summary} | Apps That Matter Support`; }, [ticket]);
  // Newest messages are at the bottom, as in a chat.
  useEffect(() => { timeline.current?.scrollTo({ top: timeline.current.scrollHeight }); }, [count]);

  async function patch(changes) {
    setSaving('saving');
    setPatchError('');
    try {
      setLocal(await api(`/api/tickets/${ticket.number}`, { method: 'PATCH', body: changes }));
      setSaving('saved');
      setTimeout(() => setSaving(current => (current === 'saved' ? '' : current)), 1500);
    } catch (failure) {
      setSaving('');
      setPatchError(failure.message);
    }
  }

  if (loaded.loading && !current) return <PageColumn><Loading label="Loading ticket…" /></PageColumn>;
  if (loaded.error) {
    return (
      <PageColumn>
        <PageHeader title={loaded.error.status === 404 ? 'Ticket not found' : 'Ticket'} />
        <LoadError error={loaded.error} onRetry={loaded.error.status === 404 ? undefined : loaded.reload} />
      </PageColumn>
    );
  }

  const properties = <Properties ticket={ticket} staff={staff} onPatch={patch} saving={saving} />;

  return (
    <div className="flex h-full min-h-0">
      <aside className="w-72 shrink-0 overflow-y-auto border-r bg-muted/30 p-4 max-lg:hidden">
        {patchError && <p role="alert" className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">{patchError}</p>}
        {properties}
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-labelledby="ticket-title">
        <header className="border-b px-5 py-3 sm:px-6">
          <Link to="/tickets" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3" aria-hidden="true" /> {staff ? 'Views' : 'My requests'}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            <h1 id="ticket-title" className="min-w-0 text-lg font-semibold tracking-tight">{ticket.summary}</h1>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>#{ticket.number}</span><span aria-hidden="true">·</span>
            <span>Opened by {ticket.requester.name} {formatRelative(ticket.createdAt)}</span><span aria-hidden="true">·</span>
            <SeverityLabel severity={ticket.severity} />
          </p>
        </header>

        <details className="border-b lg:hidden">
          <summary className="flex cursor-pointer items-center gap-2 px-5 py-2.5 text-[13px] font-medium"><SlidersHorizontal className="size-4" aria-hidden="true" /> Ticket properties</summary>
          <div className="px-5 pb-4">{properties}</div>
        </details>

        <div ref={timeline} className="min-h-0 flex-1 overflow-y-auto py-2" aria-label="Conversation">
          {current.conversation.map(entry => entry.kind === 'event'
            ? <Event key={entry.id} entry={entry} />
            : <Message key={entry.id} entry={entry} />)}
        </div>

        <Composer ticket={ticket} staff={staff} onPosted={setLocal} />
      </section>

      <aside className="w-72 shrink-0 overflow-y-auto border-l p-4 max-xl:hidden">
        <ContextPanel ticket={ticket} />
      </aside>
    </div>
  );
}

export function TicketPage({ number }) {
  const { user, loading } = useSession();
  if (loading) return <PageColumn><Loading /></PageColumn>;
  if (!user) {
    return (
      <PageColumn>
        <PageHeader title={`Request #${number}`} />
        <SignInPrompt title="Sign in to view this request">Requests are only shown to the person who raised them and the support team.</SignInPrompt>
      </PageColumn>
    );
  }
  return <TicketWorkspace number={number} />;
}
