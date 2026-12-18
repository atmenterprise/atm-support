import { createRoot } from 'react-dom/client';
import { FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AppShell, PageColumn } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { ProductsProvider } from '@/lib/products';
import { useEffect } from 'react';
import { Loading } from '@/components/common/load-state';
import { Link, matchPath, navigate, usePath } from '@/lib/router';
import { SessionProvider, useSession } from '@/lib/session';
import { HomePage } from './pages/home.jsx';
import { AssistPage } from './pages/assist.jsx';
import { ArticlePage, KnowledgeBasePage } from './pages/knowledge-base.jsx';
import { NewTicketPage } from './pages/new-ticket.jsx';
import { SettingsPage } from './pages/settings.jsx';
import { AdminUsersPage } from './pages/admin-users.jsx';
import { SignInPage } from './pages/sign-in.jsx';
import { TicketPage } from './pages/ticket.jsx';
import { ViewsPage } from './pages/views.jsx';
import './style.css';

// Workspace pages fill the screen; document pages sit in a centred column.
const routes = [
  ['/', () => <HomePage />],
  ['/assist', () => <AssistPage />],
  ['/new', () => <NewTicketPage />],
  ['/tickets', () => <ViewsPage />],
  ['/views/:view', ({ view }) => <ViewsPage view={view} />],
  ['/tickets/:number', ({ number }) => <TicketPage key={number} number={number} />],
  ['/kb', () => <PageColumn><KnowledgeBasePage /></PageColumn>],
  ['/kb/:slug', ({ slug }) => <PageColumn><ArticlePage key={slug} slug={slug} /></PageColumn>],
  ['/login', () => <PageColumn><SignInPage /></PageColumn>],
  ['/signup', () => <PageColumn><SignInPage key="sign-up" initialMode="sign-up" /></PageColumn>],
  ['/settings', () => <PageColumn><SettingsPage /></PageColumn>],
  ['/admin/users', () => <PageColumn><AdminUsersPage /></PageColumn>],
];

function NotFound() {
  return (
    <PageColumn>
      <PageHeader title="Page not found" />
      <Card>
        <CardContent className="grid justify-items-start gap-4 pt-6">
          <FileQuestion className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">This page doesn’t exist. It may have moved.</p>
          <Button asChild><Link to="/">Go to support home</Link></Button>
        </CardContent>
      </Card>
    </PageColumn>
  );
}

// Signed out, people see only the home page and the pages to sign in or create an account.
const publicPaths = new Set(['/', '/login', '/signup']);

function Router() {
  const path = usePath();
  const { user, loading } = useSession();
  const blocked = !user && !publicPaths.has(path);

  useEffect(() => {
    if (loading || !blocked) return;
    navigate(`/login?next=${encodeURIComponent(path + window.location.search)}`, { replace: true });
  }, [loading, blocked, path]);

  if (blocked) return <PageColumn><Loading /></PageColumn>;
  for (const [pattern, render] of routes) {
    const params = matchPath(pattern, path);
    if (params) return render(params);
  }
  return <NotFound />;
}

function App() {
  return (
    <SessionProvider>
      <ProductsProvider>
        <AppShell>
          <Router />
        </AppShell>
      </ProductsProvider>
    </SessionProvider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
