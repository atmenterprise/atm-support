import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Github, Inbox, Plus, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageColumn } from '@/components/layout/app-shell';
import { Avatar } from '@/components/common/avatar';
import { LoadError, Loading } from '@/components/common/load-state';
import { PageHeader } from '@/components/layout/page-header';
import { ProductIcon } from '@/components/common/product-icon';
import { SignInPrompt } from '@/components/common/sign-in-prompt';
import { SeverityLabel, StatusBadge } from '@/components/tickets/ticket-badges';
import { useApi } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useProducts } from '@/lib/products';
import { Link, navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { SEVERITIES, STATUSES, canSubmit, isStaff, viewsFor } from '@/lib/tickets';
import { cn } from '@/lib/utils';

const severityRank = Object.fromEntries(Object.keys(SEVERITIES).map((key, index) => [key, index]));
const statusRank = Object.fromEntries(Object.keys(STATUSES).map((key, index) => [key, index]));

const sorters = {
  updated: (a, b) => new Date(a.updatedAt) - new Date(b.updatedAt),
  number: (a, b) => a.number - b.number,
  severity: (a, b) => severityRank[b.severity] - severityRank[a.severity],
  status: (a, b) => statusRank[a.status] - statusRank[b.status],
};

function SortHeader({ id, label, sort, onSort, className }) {
  const active = sort.by === id;
  const Icon = sort.desc ? ArrowDown : ArrowUp;
  return (
    <th scope="col" aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined} className={cn('px-3 py-2 font-medium', className)}>
      <button type="button" onClick={() => onSort(id)} className="inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
        {label} {active && <Icon className="size-3" aria-hidden="true" />}
      </button>
    </th>
  );
}

function TicketTable({ tickets, staff }) {
  const { byId } = useProducts();
  const [sort, setSort] = useState({ by: 'updated', desc: true });
  const sorted = useMemo(() => {
    const list = [...tickets].sort(sorters[sort.by]);
    return sort.desc ? list.reverse() : list;
  }, [tickets, sort]);
  const onSort = by => setSort(current => ({ by, desc: current.by === by ? !current.desc : true }));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead className="sticky top-0 z-[1] border-b bg-background text-xs text-muted-foreground">
          <tr>
            <SortHeader id="status" label="Status" sort={sort} onSort={onSort} className="w-24 pl-5" />
            <SortHeader id="number" label="Ticket" sort={sort} onSort={onSort} className="w-full" />
            {staff && <th scope="col" className="px-3 py-2 font-medium">Requester</th>}
            <th scope="col" className="px-3 py-2 font-medium">Product</th>
            <SortHeader id="severity" label="Severity" sort={sort} onSort={onSort} />
            <th scope="col" className="px-3 py-2 font-medium">{staff ? 'Assignee' : 'Support contact'}</th>
            <SortHeader id="updated" label="Updated" sort={sort} onSort={onSort} className="pr-5" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {sorted.map(ticket => {
            const product = byId.get(ticket.product) ?? { id: ticket.product, name: ticket.product };
            return (
              <tr
                key={ticket.number}
                onClick={event => { if (!event.target.closest('a')) navigate(`/tickets/${ticket.number}`); }}
                className="cursor-pointer transition-colors hover:bg-accent/60"
              >
                <td className="py-2.5 pl-5 pr-3"><StatusBadge status={ticket.status} /></td>
                <td className="max-w-0 px-3 py-2.5">
                  <Link to={`/tickets/${ticket.number}`} className="flex min-w-0 items-center gap-2 font-medium outline-none hover:underline focus-visible:underline">
                    <span className="truncate">{ticket.summary}</span>
                    {ticket.githubLinks.length > 0 && <Github className="size-3.5 shrink-0 text-muted-foreground" aria-label="Linked to GitHub" />}
                  </Link>
                  <span className="text-xs text-muted-foreground">#{ticket.number}{ticket.version && ` · v${ticket.version}`}</span>
                </td>
                {staff && (
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className="flex items-center gap-2"><Avatar name={ticket.requester.name} className="size-6 text-[9px]" /> <span className="truncate">{ticket.requester.name}</span></span>
                  </td>
                )}
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2 whitespace-nowrap"><ProductIcon product={product} className="size-6 [&_img]:size-3.5" /> {product.name}</span>
                </td>
                <td className="px-3 py-2.5"><SeverityLabel severity={ticket.severity} /></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{ticket.assignee?.name ?? (staff ? '—' : 'Not assigned yet')}</td>
                <td className="whitespace-nowrap py-2.5 pl-3 pr-5 text-muted-foreground" title={formatDateTime(ticket.updatedAt)}>{formatRelative(ticket.updatedAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Workspace({ view: viewId }) {
  const { user } = useSession();
  const staff = isStaff(user);
  const views = viewsFor(user);
  const view = views.find(item => item.id === viewId) ?? views[0];
  const { data, error, loading, reload } = useApi('/api/tickets');
  const [query, setQuery] = useState('');

  useEffect(() => { document.title = `${view.label} | Apps That Matter Support`; }, [view.label]);
  const unknownView = Boolean(viewId) && !views.some(item => item.id === viewId);
  useEffect(() => { if (unknownView) navigate('/tickets', { replace: true }); }, [unknownView]);

  const tickets = data?.tickets ?? [];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = tickets.filter(view.match).filter(ticket => terms.every(term =>
    `#${ticket.number} ${ticket.summary} ${ticket.requester.name} ${ticket.requester.email} ${ticket.product} ${ticket.version}`.toLowerCase().includes(term)));

  return (
    <div className="flex h-full min-h-0">
      <aside className="w-64 shrink-0 overflow-y-auto border-r bg-muted/40 p-3 max-lg:hidden">
        <div className="mb-2 flex items-center justify-between px-2">
          <h2 className="text-[13px] font-semibold">{staff ? 'Views' : 'My requests'}</h2>
          <button type="button" onClick={reload} aria-label="Refresh" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Ticket views" className="grid gap-0.5">
          {views.map(item => {
            const count = tickets.filter(item.match).length;
            const current = item.id === view.id;
            return (
              <Link
                key={item.id}
                to={`/views/${item.id}`}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50',
                  current && 'bg-background font-medium shadow-xs ring-1 ring-border',
                )}
              >
                <span className="truncate">{item.label}</span>
                <span className={cn('tabular-nums text-muted-foreground', current && 'text-foreground')}>{loading && !data ? '·' : count}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-labelledby="view-title">
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <h1 id="view-title" className="text-lg font-semibold tracking-tight">{view.label}</h1>
            <p className="text-xs text-muted-foreground">{shown.length} {shown.length === 1 ? 'ticket' : 'tickets'}</p>
          </div>
          <div className="lg:hidden">
            <select value={view.id} onChange={event => navigate(`/views/${event.target.value}`)} aria-label="Ticket view" className="h-8 rounded-md border bg-background px-2 text-[13px]">
              {views.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </div>
          <div className="relative ml-auto w-full max-w-60">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Filter this view"
              aria-label="Filter this view"
              className="h-8 w-full rounded-md border bg-background pl-8 pr-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !data ? <div className="px-5"><Loading label="Loading tickets…" /></div>
            : error ? <div className="p-5"><LoadError error={error} onRetry={reload} /></div>
              : shown.length === 0 ? (
                <div className="grid justify-items-center gap-3 px-5 py-20 text-center">
                  <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Inbox className="size-5" aria-hidden="true" /></span>
                  <p className="font-medium">{terms.length ? 'No tickets match your filter' : 'No tickets in this view'}</p>
                  <p className="text-sm text-muted-foreground">{staff ? 'Nice work.' : 'Requests you submit while signed in appear here.'}</p>
                  {!staff && canSubmit(user) && <Button asChild size="sm"><Link to="/new"><Plus aria-hidden="true" /> Submit a request</Link></Button>}
                </div>
              ) : <TicketTable tickets={shown} staff={staff} />}
        </div>
      </section>
    </div>
  );
}

export function ViewsPage({ view }) {
  const { user, loading } = useSession();
  if (loading) return <PageColumn><Loading /></PageColumn>;
  if (!user) {
    return (
      <PageColumn>
        <PageHeader title="My requests" />
        <SignInPrompt title="Sign in to see your requests">Your requests and their conversations are listed here once you’re signed in. You can still submit a request without an account.</SignInPrompt>
      </PageColumn>
    );
  }
  return <Workspace view={view} />;
}
