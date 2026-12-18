import { useState } from 'react';
import { CircleCheck, FileText, LoaderCircle, PartyPopper, Send, Sparkles, ThumbsUp, UserPen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { ProductIcon } from '@/components/common/product-icon';
import { GithubLinksEditor, ProductSelect, Property, SeveritySelect, TypeSelect, VersionInput } from '@/components/tickets/ticket-fields';
import { formatBytes } from '@/lib/format';
import { useProducts } from '@/lib/products';
import { Link } from '@/lib/router';
import { useSession } from '@/lib/session';
import { canSubmit } from '@/lib/tickets';
import { PaidOnlyNotice } from '@/components/common/paid-only';
import { cn } from '@/lib/utils';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Who filled in a field: the assistant, or the customer.
function Source({ field, draft }) {
  const mine = draft.locked?.includes(field);
  const value = draft[field];
  if (!mine && (!value || (Array.isArray(value) && !value.length))) return null;
  return mine
    ? <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground"><UserPen className="size-3" aria-hidden="true" /> You</span>
    : <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-brand"><Sparkles className="size-3" aria-hidden="true" /> ATM Assist</span>;
}

function Labelled({ label, field, draft, htmlFor, children }) {
  return (
    <Property label={<span className="flex items-center justify-between gap-2">{label} <Source field={field} draft={draft} /></span>} htmlFor={htmlFor}>
      {children}
    </Property>
  );
}

function Outcome({ session }) {
  const { user } = useSession();
  const ticket = session.messages.findLast(message => message.ticket)?.ticket;
  if (session.outcome === 'ticket' && ticket) {
    return (
      <div className="grid justify-items-start gap-3 rounded-lg border border-success/30 bg-success/5 p-4">
        <CircleCheck className="size-6 text-success" aria-hidden="true" />
        <div>
          <p className="font-semibold">Ticket #{ticket.number} created</p>
          <p className="mt-1 text-sm text-muted-foreground">The support team will reply {user ? 'in the ticket and ' : ''}by email.</p>
        </div>
        {user
          ? <Button size="sm" asChild><Link to={`/tickets/${ticket.number}`}>View ticket</Link></Button>
          : <p className="text-xs text-muted-foreground">Reference <code className="font-mono">{ticket.reference}</code></p>}
      </div>
    );
  }
  return (
    <div className="grid justify-items-start gap-3 rounded-lg border bg-muted/40 p-4">
      <PartyPopper className="size-6 text-amber-500" aria-hidden="true" />
      <p className="font-semibold">Glad that solved it</p>
      <p className="text-sm text-muted-foreground">No ticket was needed. Start a new conversation any time.</p>
    </div>
  );
}

export function DraftPanel({ assistant, onClose }) {
  const { session, draft, setEdits, createTicket, resolve, pending } = assistant;
  const { user } = useSession();
  const { active, byId } = useProducts();
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState(false);
  const edit = changes => setEdits(current => ({ ...current, ...changes }));

  const started = session?.messages.some(message => message.role === 'user');
  if (!started) {
    return (
      <div className="grid gap-4">
        <h2 className="text-[13px] font-semibold">Your ticket</h2>
        <p className="text-sm text-muted-foreground">As you describe the problem, ATM Assist fills in the details here: product, version, severity and a summary. You can change anything before the ticket is created.</p>
        <div className="grid gap-3" aria-hidden="true">
          {['w-2/3', 'w-1/2', 'w-3/4', 'w-full', 'w-5/6'].map(width => (
            <div key={width} className="grid gap-1.5"><span className="h-2.5 w-16 rounded bg-muted" /><span className={cn('h-8 rounded-md bg-muted/70', width)} /></div>
          ))}
        </div>
      </div>
    );
  }

  if (session.outcome !== 'open') return <Outcome session={session} />;

  const product = byId.get(draft.product);
  const required = [
    ['product', 'Product'], ['summary', 'Subject'], ['description', 'Description'],
  ];
  const missing = required.filter(([field]) => !String(draft[field] ?? '').trim());
  const needsEmail = !user;
  const emailValid = !needsEmail || emailPattern.test(email.trim());
  const canCreate = missing.length === 0 && emailValid;
  const filled = ['product', 'version', 'type', 'severity', 'summary', 'description'].filter(field => draft[field]).length;

  async function create() {
    if (await createTicket(needsEmail ? email.trim() : undefined)) onClose?.();
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        {/* On small screens the sheet's title already says this. */}
        <h2 className="text-[13px] font-semibold max-lg:sr-only">Your ticket</h2>
        <span className="text-xs text-muted-foreground">{filled} of 6 details</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(filled / 6) * 100}%` }} />
      </div>

      <Labelled label="Product impacted" field="product" draft={draft} htmlFor="draft-product">
        <div className="flex items-center gap-2">
          {product && <ProductIcon product={product} className="size-8 [&_img]:size-4" />}
          <div className="flex-1">
            <ProductSelect id="draft-product" value={draft.product} products={active} placeholder="Not known yet" onChange={value => edit({ product: value, version: '' })} />
          </div>
        </div>
      </Labelled>

      <Labelled label="Subject" field="summary" draft={draft} htmlFor="draft-summary">
        <Input id="draft-summary" value={draft.summary} maxLength={160} onChange={event => edit({ summary: event.target.value })} placeholder="A short summary" className="h-8 text-[13px]" />
      </Labelled>

      <div className="grid grid-cols-2 gap-3">
        <Labelled label="Type" field="type" draft={draft} htmlFor="draft-type">
          <TypeSelect id="draft-type" value={draft.type} onChange={type => edit({ type })} />
        </Labelled>
        <Labelled label="Severity" field="severity" draft={draft} htmlFor="draft-severity">
          <SeveritySelect id="draft-severity" value={draft.severity} onChange={severity => edit({ severity })} />
        </Labelled>
      </div>

      <Labelled label="Version" field="version" draft={draft} htmlFor="draft-version">
        <VersionInput id="draft-version" value={draft.version} versions={product?.versions ?? draft.versions} onChange={version => edit({ version })} />
      </Labelled>

      <Labelled label="Description" field="description" draft={draft} htmlFor="draft-description">
        {editing ? (
          <Textarea id="draft-description" rows={7} maxLength={10000} value={draft.description} onChange={event => edit({ description: event.target.value })} onBlur={() => setEditing(false)} autoFocus className="text-[13px]" />
        ) : (
          <button
            type="button"
            id="draft-description"
            onClick={() => setEditing(true)}
            className="line-clamp-5 w-full whitespace-pre-wrap rounded-md border bg-background px-3 py-2 text-left text-[13px] text-muted-foreground hover:bg-accent/50"
          >
            {draft.description || 'Built from your messages.'}
          </button>
        )}
      </Labelled>

      <Labelled label="GitHub issues" field="githubLinks" draft={draft} htmlFor="draft-github">
        <GithubLinksEditor id="draft-github" links={draft.githubLinks} onChange={githubLinks => edit({ githubLinks })} />
      </Labelled>

      {draft.attachments?.length > 0 && (
        <Property label="Attachments">
          <ul className="grid gap-1">
            {draft.attachments.map(file => (
              <li key={file.id} className="flex items-center gap-2 text-xs">
                <FileText className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{file.filename}</span>
                <span className="text-muted-foreground">{formatBytes(file.size)}</span>
              </li>
            ))}
          </ul>
        </Property>
      )}

      {needsEmail && (
        <Property label="Your email" htmlFor="draft-email" hint="We’ll reply to this address.">
          <Input id="draft-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" className="h-8 text-[13px]" />
        </Property>
      )}

      <div className="grid gap-2 border-t pt-4">
        {missing.length > 0 && (
          <p className="text-xs text-muted-foreground">Still needed: {missing.map(([, label]) => label.toLowerCase()).join(', ')}.</p>
        )}
        {canSubmit(user) ? (
          <Button onClick={create} disabled={!canCreate || pending === 'ticket'}>
            {pending === 'ticket' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />} Create ticket
          </Button>
        ) : <PaidOnlyNotice className="p-4" />}
        <Button variant="outline" onClick={resolve} disabled={Boolean(pending)}>
          <ThumbsUp aria-hidden="true" /> It’s solved, no ticket needed
        </Button>
      </div>
    </div>
  );
}
