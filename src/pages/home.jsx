import { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen, Inbox, Search, SquarePen } from 'lucide-react';
import { PageColumn } from '@/components/app-shell';
import { Loading } from '@/components/load-state';
import { ProductIcon } from '@/components/product-icon';
import { useProducts } from '@/lib/products';
import { Link, navigate } from '@/lib/router';
import { useSession } from '@/lib/session';

const actions = [
  { to: '/new', icon: SquarePen, title: 'Submit a request', text: 'Report a problem, ask a question, or request a feature.' },
  { to: '/kb', icon: BookOpen, title: 'Knowledge base', text: 'Guides and answers for every product.' },
  { to: '/login', icon: Inbox, title: 'Track your requests', text: 'Sign in to follow conversations with the support team.' },
];

// The help-centre landing page. Signed-in people go straight to their tickets.
export function HomePage() {
  const { user, loading } = useSession();
  const { active } = useProducts();
  const [query, setQuery] = useState('');

  useEffect(() => { if (user) navigate('/tickets', { replace: true }); }, [user]);
  useEffect(() => { document.title = 'Apps That Matter Support'; }, []);
  if (loading || user) return <PageColumn><Loading /></PageColumn>;

  return (
    <>
      <section className="bg-rail px-4 py-14 text-center text-rail-foreground sm:py-20">
        <img src="/atm-support-icon.svg" alt="" className="mx-auto mb-5 size-14" />
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">How can we help?</h1>
        <p className="mt-2 text-rail-muted">Search the knowledge base or get in touch with the Apps That Matter team.</p>
        <form
          role="search"
          onSubmit={event => { event.preventDefault(); navigate(`/kb${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`); }}
          className="relative mx-auto mt-7 max-w-xl"
        >
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search for answers"
            aria-label="Search the knowledge base"
            className="h-12 w-full rounded-lg bg-white pl-12 pr-4 text-[15px] text-neutral-900 shadow-lg outline-none placeholder:text-neutral-500 focus-visible:ring-4 focus-visible:ring-brand/60"
          />
        </form>
      </section>

      <PageColumn className="pt-10">
        <div className="grid gap-4 sm:grid-cols-3">
          {actions.map(({ to, icon: Icon, title, text }) => (
            <Link key={to} to={to} className="group grid content-start gap-2 rounded-xl border bg-card p-5 shadow-xs outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <span className="grid size-10 place-items-center rounded-lg bg-brand text-brand-foreground"><Icon className="size-5" aria-hidden="true" /></span>
              <span className="mt-1 font-semibold">{title}</span>
              <span className="text-sm text-muted-foreground">{text}</span>
            </Link>
          ))}
        </div>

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
