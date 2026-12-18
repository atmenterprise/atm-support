import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Search, SquarePen } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadError, Loading } from '@/components/common/load-state';
import { SignInPrompt } from '@/components/common/sign-in-prompt';
import { PageHeader } from '@/components/layout/page-header';
import { ProductIcon } from '@/components/common/product-icon';
import { useApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useProducts } from '@/lib/products';
import { Link, useSearchParam } from '@/lib/router';
import { useSession } from '@/lib/session';
import { canSubmit } from '@/lib/tickets';
import { cn } from '@/lib/utils';

const GENERAL = 'general';

function ProductFilter({ options, value, onChange }) {
  return (
    <div role="group" aria-label="Filter by product" className="flex flex-wrap gap-1.5">
      {options.map(option => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={cn(
            'inline-flex h-8 items-center rounded-full border px-3 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            value === option.id && 'border-primary bg-primary text-primary-foreground hover:text-primary-foreground',
          )}
        >
          {option.name}
        </button>
      ))}
    </div>
  );
}

function ArticleList({ articles }) {
  const { byId } = useProducts();
  const { user } = useSession();
  const initialQuery = useSearchParam('q');
  const [query, setQuery] = useState(initialQuery);
  const [product, setProduct] = useState('all');
  useEffect(() => setQuery(initialQuery), [initialQuery]);

  // Offer a filter only for products that have articles.
  const options = useMemo(() => {
    const ids = [...new Set(articles.map(article => article.product ?? GENERAL))];
    return [
      { id: 'all', name: 'All' },
      ...ids.filter(id => id !== GENERAL).map(id => byId.get(id) ?? { id, name: id }),
      ...(ids.includes(GENERAL) ? [{ id: GENERAL, name: 'General' }] : []),
    ];
  }, [articles, byId]);

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = articles.filter(article =>
    (product === 'all' || (article.product ?? GENERAL) === product) &&
    terms.every(term => `${article.title} ${article.summary}`.toLowerCase().includes(term)));

  return (
    <div className="grid gap-4">
      <div className="grid gap-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search articles" aria-label="Search articles" className="pl-9" />
        </div>
        <ProductFilter options={options} value={product} onChange={setProduct} />
      </div>

      <p className="sr-only" aria-live="polite">{shown.length} {shown.length === 1 ? 'article' : 'articles'}</p>

      {shown.length === 0 ? (
        <Card>
          <CardContent className="grid justify-items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">No articles match your search.</p>
            {canSubmit(user) && <Button variant="outline" size="sm" asChild><Link to="/new"><SquarePen aria-hidden="true" /> Submit a request instead</Link></Button>}
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map(article => {
            const articleProduct = article.product && byId.get(article.product);
            return (
              <li key={article.slug}>
                <Link
                  to={`/kb/${article.slug}`}
                  className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs outline-none transition-colors hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    {articleProduct
                      ? <><ProductIcon product={articleProduct} className="size-6" /> {articleProduct.name}</>
                      : <Badge variant="outline">General</Badge>}
                  </span>
                  <span className="grid flex-1 gap-1.5">
                    <span className="font-medium leading-snug">{article.title}</span>
                    <span className="text-sm text-muted-foreground">{article.summary}</span>
                  </span>
                  <span className="flex items-center justify-between text-[13px] text-muted-foreground">
                    {article.updated ? <span>Updated {formatDate(article.updated)}</span> : <span />}
                    <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// The knowledge base is for signed-in users; the server refuses everyone else too.
function SignedInOnly({ children }) {
  const { user, loading } = useSession();
  if (loading) return <Loading />;
  if (!user) {
    return (
      <SignInPrompt title="Sign in to read the knowledge base">
        Guides and answers for every Apps That Matter product are available to everyone with an account. Creating one is free.
      </SignInPrompt>
    );
  }
  return children;
}

export function KnowledgeBasePage() {
  const { user } = useSession();
  const { data, error, loading, reload } = useApi(user ? '/api/kb' : null);

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Support', to: '/' }, { label: 'Knowledge base' }]}
        title="Knowledge base"
        description="Guides and answers for Apps That Matter products."
      />
      <SignedInOnly>
        {loading ? <Loading label="Loading articles…" />
          : error ? <LoadError error={error} onRetry={reload} />
            : data && <ArticleList articles={data.articles} />}
      </SignedInOnly>
    </>
  );
}

export function ArticlePage({ slug }) {
  const { byId } = useProducts();
  const { user } = useSession();
  const { data, error, loading, reload } = useApi(user ? `/api/kb/${encodeURIComponent(slug)}` : null);
  const article = data?.article;
  const product = article?.product && byId.get(article.product);

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Support', to: '/' }, { label: 'Knowledge base', to: '/kb' }, { label: article?.title ?? 'Article' }]}
        title={article?.title ?? (error ? 'Article not found' : user ? 'Loading…' : 'Knowledge base article')}
        description={article?.summary}
      />
      <SignedInOnly>
      {loading || !article && !error ? <Loading label="Loading article…" />
        : error ? <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
          : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
              <Card>
                <CardContent className="pt-6">
                  {/* Articles are Markdown files from this repository, rendered by the server. */}
                  <article className="prose max-w-none" dangerouslySetInnerHTML={{ __html: article.html }} />
                </CardContent>
              </Card>
              <aside className="grid gap-4">
                <Card>
                  <CardContent className="grid gap-3 pt-6 text-sm">
                    {product && <span className="flex items-center gap-2"><ProductIcon product={product} className="size-6" /> {product.name}</span>}
                    {article.updated && <span className="text-muted-foreground">Updated {formatDate(article.updated)}</span>}
                    <Button variant="outline" size="sm" asChild className="mt-1">
                      <Link to="/kb"><ArrowLeft aria-hidden="true" /> All articles</Link>
                    </Button>
                  </CardContent>
                </Card>
                {canSubmit(user) && <Card>
                  <CardContent className="grid gap-3 pt-6">
                    <p className="text-sm font-medium">Still stuck?</p>
                    <p className="text-sm text-muted-foreground">Report the problem and we’ll look into it.</p>
                    <Button size="sm" asChild><Link to="/new"><SquarePen aria-hidden="true" /> Submit a request</Link></Button>
                  </CardContent>
                </Card>}
              </aside>
            </div>
          )}
      </SignedInOnly>
    </>
  );
}
