import { useEffect, useRef, useState } from 'react';
import { BookOpen, Inbox, LogIn, LogOut, Mail, MessageSquareText, Moon, Plus, Search, Settings, Sun, UserRoundCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipProvider } from '@/components/ui/tooltip';
import { Avatar } from '@/components/common/avatar';
import { api, useApi } from '@/lib/api';
import { Link, navigate, usePath } from '@/lib/router';
import { useSession } from '@/lib/session';
import { isStaff } from '@/lib/tickets';
import { cn } from '@/lib/utils';

import { SUPPORT_EMAIL } from '@/lib/contact';

export { SUPPORT_EMAIL };

const roleLabels = { customer: 'Customer', agent: 'Support agent', admin: 'Administrator' };

function RailLink({ to, label, icon: Icon, active }) {
  return (
    <Tooltip content={label}>
      <Link
        to={to}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative grid size-10 place-items-center rounded-lg text-rail-muted outline-none transition-colors hover:bg-white/10 hover:text-rail-foreground focus-visible:ring-2 focus-visible:ring-brand',
          active && 'bg-white/10 text-rail-foreground before:absolute before:-left-3 before:h-6 before:w-1 before:rounded-r before:bg-brand',
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </Link>
    </Tooltip>
  );
}

function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch { /* storage unavailable */ }
    setDark(next);
  }
  return (
    <Tooltip content={dark ? 'Light theme' : 'Dark theme'}>
      <button
        type="button"
        onClick={toggle}
        aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        className="grid size-10 place-items-center rounded-lg text-rail-muted outline-none transition-colors hover:bg-white/10 hover:text-rail-foreground focus-visible:ring-2 focus-visible:ring-brand"
      >
        {dark ? <Sun className="size-5" aria-hidden="true" /> : <Moon className="size-5" aria-hidden="true" />}
      </button>
    </Tooltip>
  );
}

// Development only: the server offers /api/dev/users when DEV_USER_EMAIL is set.
function DevUserSwitcher({ current }) {
  const { data } = useApi('/api/dev/users');
  if (!data?.users?.length) return null;
  async function switchTo(email) {
    await api('/api/dev/switch', { method: 'POST', body: { email } });
    window.location.assign('/tickets');
  }
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <UserRoundCog className="size-3.5" aria-hidden="true" /> Development: view as
      </DropdownMenuLabel>
      {data.users.map(user => (
        <DropdownMenuItem key={user.email} disabled={user.email === current} onSelect={() => switchTo(user.email)}>
          <span className="grid min-w-0">
            <span className="truncate">{user.displayName || user.email}</span>
            <span className="text-xs text-muted-foreground">{roleLabels[user.role]}</span>
          </span>
        </DropdownMenuItem>
      ))}
    </>
  );
}

function AccountMenu() {
  const { user, loading, signInAvailable, signOut } = useSession();
  if (loading) return <span className="size-9" aria-hidden="true" />;

  if (!user) {
    return <RailLink to="/login" label="Sign in" icon={LogIn} />;
  }

  const name = user.displayName || user.email;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Account menu" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand">
        <Avatar name={name} className="size-9" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-60">
        <DropdownMenuLabel>
          <span className="block font-medium">{name}</span>
          <span className="block truncate text-[13px] text-muted-foreground">{user.email}</span>
          <span className="mt-1.5 inline-block rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium">{roleLabels[user.role]}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/settings')}><Settings aria-hidden="true" /> Settings</DropdownMenuItem>
        <DropdownMenuItem asChild><a href={`mailto:${SUPPORT_EMAIL}`}><Mail aria-hidden="true" /> Email support</a></DropdownMenuItem>
        {signInAvailable && (
          <DropdownMenuItem onSelect={() => signOut().then(() => navigate('/'), () => {})}>
            <LogOut aria-hidden="true" /> Sign out
          </DropdownMenuItem>
        )}
        <DevUserSwitcher current={user.email} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Rail() {
  const path = usePath();
  const { user } = useSession();
  const items = [
    { to: '/assist', label: 'Ask ATM Assist', icon: MessageSquareText, match: /^\/assist/ },
    user && { to: '/tickets', label: isStaff(user) ? 'Ticket views' : 'My requests', icon: Inbox, match: /^\/(tickets|views)/ },
    { to: '/new', label: isStaff(user) ? 'New ticket' : 'Submit a request form', icon: Plus, match: /^\/new/ },
    { to: '/kb', label: 'Knowledge base', icon: BookOpen, match: /^\/kb/ },
    user && { to: '/settings', label: 'Settings', icon: Settings, match: /^\/settings/ },
  ].filter(Boolean);

  return (
    <nav aria-label="Main" className="flex w-16 shrink-0 flex-col items-center gap-1 bg-rail py-3 max-md:hidden">
      <Link to="/" className="mb-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand" aria-label="ATM Support home">
        <img src="/atm-support-agent.svg" alt="" className="size-9" />
      </Link>
      {items.map(item => <RailLink key={item.to} {...item} active={item.match.test(path)} />)}
      <div className="mt-auto flex flex-col items-center gap-2">
        <ThemeButton />
        <AccountMenu />
      </div>
    </nav>
  );
}

function MobileNav() {
  const path = usePath();
  const { user } = useSession();
  const items = [
    { to: '/assist', label: 'Get help', icon: MessageSquareText, match: /^\/assist/ },
    user && { to: '/tickets', label: 'Requests', icon: Inbox, match: /^\/(tickets|views)/ },
    isStaff(user) && { to: '/new', label: 'New', icon: Plus, match: /^\/new/ },
    { to: '/kb', label: 'Articles', icon: BookOpen, match: /^\/kb/ },
    { to: user ? '/settings' : '/login', label: user ? 'Settings' : 'Sign in', icon: user ? Settings : LogIn, match: /^\/(settings|login)/ },
  ].filter(Boolean);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-rail md:hidden">
      {items.map(({ to, label, icon: Icon, match }) => (
        <Link
          key={to}
          to={to}
          aria-current={match.test(path) ? 'page' : undefined}
          className={cn('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-rail-muted', match.test(path) && 'text-brand')}
        >
          <Icon className="size-5" aria-hidden="true" /> {label}
        </Link>
      ))}
    </nav>
  );
}

function TopBar() {
  const { user } = useSession();
  const [query, setQuery] = useState('');

  function search(event) {
    event.preventDefault();
    const text = query.trim().replace(/^#/, '');
    if (!text) return;
    navigate(/^\d+$/.test(text) && user ? `/tickets/${text}` : `/kb?q=${encodeURIComponent(text)}`);
    setQuery('');
  }

  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4">
      <Link to="/" className="flex items-center gap-2 md:hidden">
        <img src="/atm-support-agent.svg" alt="" className="size-7" />
      </Link>
      <span className="hidden text-sm font-semibold md:inline">Apps That Matter <span className="font-normal text-muted-foreground">Support</span></span>
      <form role="search" onSubmit={search} className="relative ml-auto w-full max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder={user ? 'Ticket number or search articles' : 'Search articles'}
          aria-label={user ? 'Go to a ticket number or search articles' : 'Search articles'}
          className="h-8 w-full rounded-md border bg-muted/50 pl-8 pr-3 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </form>
      <Button size="sm" asChild className="max-sm:hidden">
        {isStaff(user)
          ? <Link to="/new"><Plus aria-hidden="true" /> New ticket</Link>
          : <Link to="/assist"><MessageSquareText aria-hidden="true" /> Get help</Link>}
      </Button>
    </header>
  );
}

export function AppShell({ children }) {
  // Pages scroll inside <main>, so start each new page at its top.
  const path = usePath();
  const main = useRef(null);
  useEffect(() => main.current?.scrollTo(0, 0), [path]);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-svh overflow-hidden">
        <Rail />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main ref={main} className="min-h-0 flex-1 overflow-y-auto max-md:pb-14">{children}</main>
        </div>
        <MobileNav />
      </div>
    </TooltipProvider>
  );
}

// A centred, padded column for document-style pages such as the knowledge base and settings.
export function PageColumn({ children, className }) {
  return <div className={cn('mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6', className)}>{children}</div>;
}
