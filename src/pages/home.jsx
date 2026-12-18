import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUp, ArrowUpRight, BookOpen, ClipboardList, Inbox, Lightbulb, LogIn, MessageSquareText, Ticket, UserPlus } from 'lucide-react';
import { PageColumn } from '@/components/layout/app-shell';
import { ContactOptions } from '@/components/common/contact-options';
import { Loading } from '@/components/common/load-state';
import { ProductIcon } from '@/components/common/product-icon';
import { StatusBadge } from '@/components/tickets/ticket-badges';
import { useApi } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useProducts } from '@/lib/products';
import { Link, navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { canSubmit, isStaff } from '@/lib/tickets';
import { cn } from '@/lib/utils';
import { PaidOnlyNotice } from '@/components/common/paid-only';

const examples = [
  'Koonj archive fails with a checksum error',
  'How do I connect Claude Code to OpenMarkdown?',
  'Where do I download storage connectors?',
];

const steps = [
  { icon: MessageSquareText, title: 'Describe it', text: 'In your own words. Paste errors or code, or add a screenshot.' },
  { icon: Lightbulb, title: 'Get a fix', text: 'ATM Assist looks for an answer in the knowledge base first.' },
  { icon: Ticket, title: 'Or a ready-made ticket', text: 'If nothing fits, it drafts the ticket for you. Check it and send.' },
];

function RecentRequests() {
  const { data } = useApi('/api/tickets');
  const tickets = (data?.tickets ?? []).slice(0, 3);
  if (!tickets.length) return null;
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Your recent requests</h2>
        <Link to="/tickets" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">All requests <ArrowRight className="size-3.5" aria-hidden="true" /></Link>
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {tickets.map(ticket => (
          <li key={ticket.number}>
            <Link to={`/tickets/${ticket.number}`} className="flex items-center gap-3 px-4 py-3 hover:bg-accent/40">
              <StatusBadge status={ticket.status} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{ticket.summary}</span>
              <span className="text-xs text-muted-foreground">#{ticket.number} · {formatRelative(ticket.updatedAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// The help-centre landing page, built around asking ATM Assist. The support team goes to its ticket views.
export function HomePage() {
  const { user, loading } = useSession();
  const { active } = useProducts();
  const [question, setQuestion] = useState('');
  const staff = isStaff(user);

  useEffect(() => { if (staff) navigate('/tickets', { replace: true }); }, [staff]);
  useEffect(() => { document.title = 'Apps That Matter Support'; }, []);
  if (loading || staff) return <PageColumn><Loading /></PageColumn>;

  const ask = text => navigate(text.trim() ? `/assist?q=${encodeURIComponent(text.trim())}` : '/assist');
  const name = user?.displayName?.split(' ')[0];

  return (
    <>
      <section className="relative overflow-hidden bg-rail px-4 pb-16 pt-14 text-rail-foreground sm:pb-20 sm:pt-20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-brand/10 blur-3xl" />
        <div className="relative mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-rail-muted">
            <img src="/atm-support-agent.svg" alt="" className="size-4" /> ATM Assist is here to help
          </span>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            {name ? `Hi ${name}, what can we help with?` : 'What can we help with?'}
          </h1>
          <p className="mt-3 text-rail-muted">Describe the problem and get a fix, or a ticket drafted for you, in under a minute.</p>

          {user && !canSubmit(user) ? <PaidOnlyNotice className="mx-auto mt-8 max-w-xl text-left text-foreground" /> : (<>
          <form
            onSubmit={event => { event.preventDefault(); ask(question); }}
            className="mx-auto mt-8 flex items-end gap-2 rounded-2xl bg-white p-2 text-left shadow-2xl ring-1 ring-black/5 focus-within:ring-4 focus-within:ring-brand/50"
          >
            <label htmlFor="home-question" className="sr-only">Describe your problem</label>
            <textarea
              id="home-question"
              rows={2}
              value={question}
              onChange={event => setQuestion(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); ask(question); } }}
              placeholder="Describe your problem, or ask a question…"
              className="min-h-12 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] text-neutral-900 outline-none placeholder:text-neutral-500"
            />
            <button type="submit" aria-label="Ask ATM Assist" className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground transition-transform hover:scale-105">
              <ArrowUp className="size-5" aria-hidden="true" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {examples.map(example => (
              <button key={example} type="button" onClick={() => ask(example)} className="rounded-full border border-white/15 px-3 py-1 text-xs text-rail-muted transition-colors hover:border-white/30 hover:text-rail-foreground">
                {example}
              </button>
            ))}
          </div>
          </>)}
        </div>
      </section>

      <PageColumn className="pt-10">
        <ol className="grid gap-4 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold text-brand-foreground">{index + 1}</span>
              <span className="grid gap-0.5">
                <span className="flex items-center gap-1.5 font-semibold"><Icon className="size-4 text-muted-foreground" aria-hidden="true" /> {title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ol>

        {user && <RecentRequests />}

        <div className={cn('mt-10 grid gap-4', user ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          {(user ? [
            { to: '/kb', icon: BookOpen, title: 'Browse the knowledge base', text: 'Guides and answers for every product.' },
            canSubmit(user) && { to: '/new', icon: ClipboardList, title: 'Prefer a form?', text: 'Fill in every detail of your request yourself.' },
            { to: '/tickets', icon: Inbox, title: 'My requests', text: 'Follow conversations with the support team.' },
          ] : [
            { to: '/login', icon: LogIn, title: 'Sign in', text: 'Ask ATM Assist, raise requests and follow them with the support team.' },
            { to: '/signup', icon: UserPlus, title: 'Create an account', text: 'Use the email address you report issues with, so earlier requests appear too.' },
          ]).filter(Boolean).map(({ to, icon: Icon, title, text }) => (
            <Link key={to} to={to} className="group grid content-start gap-2 rounded-xl border bg-card p-5 shadow-xs outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <span className="font-semibold">{title}</span>
              <span className="text-sm text-muted-foreground">{text}</span>
            </Link>
          ))}
        </div>

        <ContactOptions className="mt-12" />

        {active.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-4 text-lg font-semibold tracking-tight">Products</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {active.map(product => (
                <li key={product.id}>
                  <a href={product.url} className="group flex items-center gap-3 rounded-lg border bg-card p-4 hover:bg-accent/40">
                    <ProductIcon product={product} />
                    <span className="grid flex-1">
                      <span className="font-medium">{product.name}</span>
                      <span className="text-[13px] text-muted-foreground">{product.description}</span>
                    </span>
                    <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </PageColumn>
    </>
  );
}
