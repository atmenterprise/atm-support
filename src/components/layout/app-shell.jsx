import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen, ChevronsUpDown, CircleCheck, Users, X, Inbox, LogIn, LogOut, Mail, MessageSquareText, Moon, PanelLeft, Plus, Search, Settings, Sun, UserRoundCog,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipProvider } from '@/components/ui/tooltip';
import { Avatar } from '@/components/common/avatar';
import { api, useApi } from '@/lib/api';
import { Link, navigate, usePath } from '@/lib/router';
import { useSession } from '@/lib/session';
import { canSubmit, isStaff } from '@/lib/tickets';
import { cn } from '@/lib/utils';

import { SUPPORT_EMAIL } from '@/lib/contact';

export { SUPPORT_EMAIL };

const roleLabels = { customer: 'Customer', paid: 'Paid customer', agent: 'Support agent', admin: 'Administrator' };

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const shortcutLabel = isMac ? '⌘B' : 'Ctrl+B';

// Sidebar state is remembered per browser, like the theme.
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('sidebar') === 'collapsed'; } catch { return false; }
  });
  const toggle = useCallback(() => setCollapsed(previous => {
    try { localStorage.setItem('sidebar', previous ? 'expanded' : 'collapsed'); } catch { /* storage unavailable */ }
    return !previous;
  }), []);
  useEffect(() => {
    // Ctrl/⌘ + B toggles the sidebar, as in most editors; ignored while typing.
    function onKey(event) {
      if (event.key.toLowerCase() !== 'b' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      toggle();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
  return [collapsed, toggle];
}

function useDarkTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch { /* storage unavailable */ }
    setDark(next);
  }
  return [dark, toggle];
}

const navItemClass = 'group flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-foreground';

function NavLink({ to, label, icon: Icon, active, collapsed }) {
  return (
    <Tooltip content={label} disabled={!collapsed}>
      <Link
        to={to}
        aria-label={collapsed ? label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(navItemClass, collapsed && 'justify-center px-0')}
      >
        <Icon className="size-4 shrink-0 opacity-80 group-aria-[current=page]:opacity-100" aria-hidden="true" />
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>
    </Tooltip>
  );
}

function ThemeButton({ collapsed }) {
  const [dark, toggle] = useDarkTheme();
  const label = dark ? 'Light theme' : 'Dark theme';
  const Icon = dark ? Sun : Moon;
  return (
    <Tooltip content={label} disabled={!collapsed}>
      <button type="button" onClick={toggle} aria-label={collapsed ? label : undefined} className={cn(navItemClass, collapsed && 'justify-center px-0')}>
        <Icon className="size-4 shrink-0 opacity-80" aria-hidden="true" />
        {!collapsed && <span className="truncate">{label}</span>}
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

function AccountMenu({ collapsed }) {
  const { user, loading, signInAvailable, signOut } = useSession();
  const [dark, toggleTheme] = useDarkTheme();
  const path = usePath();
  if (loading) return <span className="block h-11" aria-hidden="true" />;

  if (!user) {
    return (
      <div className="grid gap-0.5">
        <ThemeButton collapsed={collapsed} />
        <NavLink to="/login" label="Sign in" icon={LogIn} active={path.startsWith('/login')} collapsed={collapsed} />
      </div>
    );
  }

  const name = user.displayName || user.email;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        title={collapsed ? name : undefined}
        className={cn(
          'flex h-11 w-full min-w-0 items-center gap-2 rounded-md px-1.5 text-left text-[13px] font-medium outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:bg-sidebar-accent',
          collapsed && 'mx-auto size-9 justify-center px-0',
        )}
      >
        <Avatar name={name} className="size-7" />
        {!collapsed && (
          <>
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate">{name}</span>
              <span className="truncate text-[11px] font-normal text-muted-foreground">{user.email}</span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={collapsed ? 'right' : 'top'}
        align={collapsed ? 'end' : 'start'}
        className={collapsed ? 'w-60' : 'w-[var(--radix-dropdown-menu-trigger-width)] min-w-56'}
      >
        <DropdownMenuLabel>
          <span className="block truncate text-[13px] font-semibold">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          <span className="mt-2 inline-block rounded-md border bg-muted px-1.5 py-0.5 text-[11px] font-medium">{roleLabels[user.role]}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={toggleTheme}>
          {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />} {dark ? 'Light theme' : 'Dark theme'}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/settings')}><Settings aria-hidden="true" /> Settings</DropdownMenuItem>
        <DropdownMenuItem asChild><a href={`mailto:${SUPPORT_EMAIL}`}><Mail aria-hidden="true" /> Email support</a></DropdownMenuItem>
        {signInAvailable && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => signOut().then(() => navigate('/'), () => {})}>
              <LogOut aria-hidden="true" /> Sign out
            </DropdownMenuItem>
          </>
        )}
        <DevUserSwitcher current={user.email} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Sidebar({ collapsed, onToggle }) {
  const path = usePath();
  const { user } = useSession();
  const staff = isStaff(user);
  // Signed out, the sidebar offers only the theme and sign-in, at its foot.
  const items = !user ? [] : [
    canSubmit(user) && { to: '/assist', label: 'Ask ATM Assist', icon: MessageSquareText, match: /^\/assist/ },
    user && { to: '/tickets', label: staff ? 'Ticket views' : 'My requests', icon: Inbox, match: /^\/(tickets|views)/ },
    canSubmit(user) && { to: '/new', label: staff ? 'New ticket' : 'Submit a request', icon: Plus, match: /^\/new/ },
    { to: '/kb', label: 'Knowledge base', icon: BookOpen, match: /^\/kb/ },
  ].filter(Boolean);
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 max-md:hidden',
        collapsed ? 'w-[60px]' : 'w-60',
      )}
    >
      <div className={cn('group/brand relative flex h-14 shrink-0 items-center gap-1 px-3', collapsed && 'justify-center px-0')}>
        <Link
          to="/"
          aria-label="ATM Support home"
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring/60',
            collapsed && 'flex-none group-hover/brand:opacity-0 group-has-[button:focus-visible]/brand:opacity-0',
          )}
        >
          <img src="/atm-support-agent.svg" alt="" className="size-7 shrink-0 rounded-md" />
          {!collapsed && (
            <span className="grid min-w-0 leading-tight">
              <strong className="text-[15px] font-semibold tracking-tight">ATM Support</strong>
              <small className="truncate text-[11px] text-muted-foreground">Apps That Matter</small>
            </span>
          )}
        </Link>
        <Tooltip
          content={<span className="flex items-center gap-2">{toggleLabel}<kbd className="rounded border border-current/30 px-1 font-sans text-[10px] opacity-80">{shortcutLabel}</kbd></span>}
        >
          <button
            type="button"
            onClick={onToggle}
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            aria-controls="main-navigation"
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60',
              collapsed && 'absolute inset-0 m-auto opacity-0 group-hover/brand:opacity-100 focus-visible:opacity-100',
            )}
          >
            <PanelLeft className="size-4" aria-hidden="true" />
          </button>
        </Tooltip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {!collapsed && user && <p className="mb-1.5 px-2 text-[11px] font-medium text-muted-foreground">Support</p>}
        <nav id="main-navigation" aria-label="Main" className="grid gap-0.5">
          {items.map(item => <NavLink key={item.to} {...item} active={item.match.test(path)} collapsed={collapsed} />)}
        </nav>
        {user && (
          <>
            <hr className="my-2 border-border" />
            {user.role === 'admin' && <NavLink to="/admin/users" label="Users" icon={Users} active={/^\/admin\/users/.test(path)} collapsed={collapsed} />}
            <NavLink to="/settings" label="Settings" icon={Settings} active={/^\/settings/.test(path)} collapsed={collapsed} />
          </>
        )}
      </div>

      <div className="shrink-0 border-t p-2">
        <AccountMenu collapsed={collapsed} />
      </div>
    </aside>
  );
}

function MobileNav() {
  const path = usePath();
  const { user } = useSession();
  const [dark, toggleTheme] = useDarkTheme();
  const items = !user ? [
    { to: '/login', label: 'Sign in', icon: LogIn, match: /^\/(login|signup)/ },
  ] : [
    canSubmit(user) && { to: '/assist', label: 'Get help', icon: MessageSquareText, match: /^\/assist/ },
    user && { to: '/tickets', label: 'Requests', icon: Inbox, match: /^\/(tickets|views)/ },
    isStaff(user) && { to: '/new', label: 'New', icon: Plus, match: /^\/new/ },
    { to: '/kb', label: 'Articles', icon: BookOpen, match: /^\/kb/ },
    { to: user ? '/settings' : '/login', label: user ? 'Settings' : 'Sign in', icon: user ? Settings : LogIn, match: /^\/(settings|login)/ },
  ].filter(Boolean);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-sidebar md:hidden">
      {items.map(({ to, label, icon: Icon, match }) => (
        <Link
          key={to}
          to={to}
          aria-current={match.test(path) ? 'page' : undefined}
          className={cn('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground', match.test(path) && 'text-foreground')}
        >
          <Icon className="size-5" aria-hidden="true" /> {label}
        </Link>
      ))}
      {!user && (
        <button type="button" onClick={toggleTheme} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground">
          {dark ? <Sun className="size-5" aria-hidden="true" /> : <Moon className="size-5" aria-hidden="true" />} {dark ? 'Light' : 'Dark'}
        </button>
      )}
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
        <img src="/atm-support-agent.svg" alt="" className="size-7 rounded-md" />
        <span className="text-sm font-semibold">ATM Support</span>
      </Link>
      {user && (<>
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
      {canSubmit(user) && <Button size="sm" asChild className="max-sm:hidden">
        {isStaff(user)
          ? <Link to="/new"><Plus aria-hidden="true" /> New ticket</Link>
          : <Link to="/assist"><MessageSquareText aria-hidden="true" /> Get help</Link>}
      </Button>}
      </>)}
    </header>
  );
}

// The confirmation left by sign-in or sign-up, shown once on the page it leads to.
function FlashBanner() {
  const { flash, setFlash } = useSession();
  if (!flash) return null;
  return (
    <div role="status" className="mx-auto mt-4 flex w-full max-w-5xl items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm max-sm:mx-4 max-sm:w-auto">
      <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      <p className="flex-1">{flash}</p>
      <button type="button" onClick={() => setFlash('')} className="text-muted-foreground hover:text-foreground" aria-label="Dismiss">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function AppShell({ children }) {
  // Pages scroll inside <main>, so start each new page at its top.
  const path = usePath();
  const main = useRef(null);
  const [collapsed, toggleSidebar] = useSidebarCollapsed();
  useEffect(() => main.current?.scrollTo(0, 0), [path]);
  // A confirmation belongs to the page it led to: clear it when the person moves on.
  const { flash, setFlash } = useSession();
  const flashPath = useRef(null);
  useEffect(() => {
    if (!flash) { flashPath.current = null; return; }
    if (flashPath.current === null) flashPath.current = path;
    else if (flashPath.current !== path) setFlash('');
  }, [flash, path, setFlash]);

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex h-svh overflow-hidden">
        <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main ref={main} className="min-h-0 flex-1 overflow-y-auto max-md:pb-14"><FlashBanner />{children}</main>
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
