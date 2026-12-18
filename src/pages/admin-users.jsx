import { useEffect, useMemo, useState } from 'react';
import { Check, CircleAlert, LoaderCircle, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { Avatar } from '@/components/common/avatar';
import { LoadError, Loading } from '@/components/common/load-state';
import { PageHeader } from '@/components/layout/page-header';
import { api, useApi } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

/*
 * Administrators review new accounts and manage everyone's role here.
 * A new account is a guest waiting for approval: approve it as a paid customer
 * (ATM Assist and tickets), or deny it. Any role can be changed later.
 */
const roles = [
  ['customer', 'Guest', 'Signs in and follows earlier requests'],
  ['paid', 'Paid customer', 'Uses ATM Assist and raises tickets'],
  ['agent', 'Support agent', 'Works every ticket'],
  ['admin', 'Administrator', 'Works every ticket and manages users'],
];
const roleNames = Object.fromEntries(roles.map(([value, label]) => [value, label]));

const access = {
  pending: { label: 'Waiting for approval', variant: 'warning' },
  denied: { label: 'Denied', variant: 'outline' },
  guest: { label: 'Guest', variant: 'default' },
  approved: { label: 'Approved', variant: 'success' },
};

const filters = [
  ['pending', 'Waiting for approval'],
  ['all', 'All users'],
  ['customers', 'Customers'],
  ['staff', 'Support team'],
];

function matches(filter, user) {
  if (filter === 'pending') return user.access === 'pending';
  if (filter === 'customers') return user.role === 'customer' || user.role === 'paid';
  if (filter === 'staff') return user.role === 'agent' || user.role === 'admin';
  return true;
}

function UserRow({ user, self, onChanged, onDeleted }) {
  const [role, setRole] = useState(user.role);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setRole(user.role), [user.role]);

  async function remove() {
    setPending('delete');
    setError('');
    try {
      await api(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      onDeleted(user.id);
    } catch (failure) {
      setError(failure.message);
      setPending('');
    }
  }

  async function run(kind, request) {
    setPending(kind);
    setError('');
    try {
      const { user: updated } = await request();
      onChanged(updated);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending('');
    }
  }

  const setRoleTo = value => run(value === 'paid' && user.access === 'pending' ? 'approve' : 'role', () =>
    api(`/api/admin/users/${user.id}/role`, { method: 'PUT', body: { role: value } }));
  const deny = () => run('deny', () => api(`/api/admin/users/${user.id}/deny`, { method: 'POST' }));
  const name = user.displayName || user.email;
  const status = access[user.access] ?? access.guest;

  return (
    <li className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} className="size-9" />
        <div className="grid min-w-0 gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium">{name}</span>
            <Badge variant={status.variant}>{status.label}</Badge>
            {self && <Badge variant="outline">You</Badge>}
          </span>
          <span className="truncate text-[13px] text-muted-foreground">
            {user.displayName ? `${user.email} · ` : ''}
            {user.signedUpAt ? `Signed up ${formatRelative(user.signedUpAt)}` : 'No account yet'}
            {user.reviewedAt && ` · Reviewed ${formatRelative(user.reviewedAt)}${user.reviewedBy ? ` by ${user.reviewedBy}` : ''}`}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {user.access === 'pending' && !self ? (
          <>
            <Button size="sm" onClick={() => setRoleTo('paid')} disabled={Boolean(pending)}>
              {pending === 'approve' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />} Approve as paid
            </Button>
            <Button size="sm" variant="outline" onClick={deny} disabled={Boolean(pending)}>
              {pending === 'deny' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />} Deny
            </Button>
          </>
        ) : (
          <>
            <label htmlFor={`role-${user.id}`} className="sr-only">Role for {name}</label>
            <div className="w-44">
              <NativeSelect
                id={`role-${user.id}`}
                value={role}
                disabled={self || Boolean(pending)}
                title={self ? 'Ask another administrator to change your role.' : undefined}
                onChange={event => { setRole(event.target.value); setRoleTo(event.target.value); }}
                className="h-8 text-[13px]"
              >
                {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect>
            </div>
            {pending === 'role' && <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label="Saving" />}
          </>
        )}
        {!self && !confirming && (
          <Button size="icon" variant="ghost" onClick={() => setConfirming(true)} disabled={Boolean(pending)} aria-label={`Delete ${name}`} title="Delete user" className="size-8 text-muted-foreground hover:text-destructive">
            <Trash2 aria-hidden="true" />
          </Button>
        )}
      </div>
      {confirming && (
        <div role="alertdialog" aria-labelledby={`delete-${user.id}`} className="grid gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm sm:col-span-2 sm:flex sm:items-center">
          <p id={`delete-${user.id}`} className="flex-1">
            <span className="font-medium">Delete {name}?</span>{' '}
            <span className="text-muted-foreground">Their account and ATM Assist chats are removed. Their tickets stay. If they sign in again, they’ll come back as a new account waiting for approval.</span>
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" onClick={remove} disabled={pending === 'delete'} autoFocus>
              {pending === 'delete' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Delete user
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={pending === 'delete'}>Cancel</Button>
          </div>
        </div>
      )}
      {error && (
        <Alert variant="destructive" className="sm:col-span-2">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </li>
  );
}

export function AdminUsersPage() {
  const { user: me, loading } = useSession();
  const isAdmin = me?.role === 'admin';
  const { data, error, loading: loadingUsers, reload } = useApi(isAdmin ? '/api/admin/users' : null);
  const [users, setUsers] = useState(null);
  const [filter, setFilter] = useState('pending');
  const [query, setQuery] = useState('');

  useEffect(() => { document.title = 'Users | Apps That Matter Support'; }, []);
  useEffect(() => { if (data) setUsers(data.users); }, [data]);

  const pendingCount = users?.filter(user => user.access === 'pending').length ?? 0;
  const shown = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (users ?? []).filter(user => matches(filter, user) &&
      terms.every(term => `${user.displayName ?? ''} ${user.email} ${roleNames[user.role]}`.toLowerCase().includes(term)));
  }, [users, filter, query]);

  if (loading) return <Loading />;
  if (!isAdmin) {
    return (
      <Card className="mt-8">
        <CardContent className="flex items-center gap-3 pt-6 text-sm text-muted-foreground">
          <ShieldAlert className="size-5" aria-hidden="true" /> Only administrators can manage users.
        </CardContent>
      </Card>
    );
  }

  const changed = updated => setUsers(current => current.map(user => (user.id === updated.id ? updated : user)));
  const deleted = id => setUsers(current => current.filter(user => user.id !== id));

  return (
    <>
      <PageHeader title="Users" description="Approve new accounts and choose what each person can do. Approved and denied people get an email." />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Filter users" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={cn('rounded-md px-3 py-1 text-[13px] font-medium text-muted-foreground transition-colors', filter === value && 'bg-background text-foreground shadow-xs')}
            >
              {label}{value === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name or email" aria-label="Search users" className="h-8 pl-8 text-[13px]" />
        </div>
      </div>

      {error ? <LoadError error={error} onRetry={reload} />
        : loadingUsers && !users ? <Loading label="Loading users…" />
          : shown.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                {filter === 'pending' && !query ? 'No accounts are waiting for approval.' : 'No users match.'}
              </CardContent>
            </Card>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {shown.map(user => <UserRow key={user.id} user={user} self={user.id === me.id} onChanged={changed} onDeleted={deleted} />)}
            </ul>
          )}

      <dl className="mt-8 grid gap-3 text-[13px] sm:grid-cols-2">
        {roles.map(([value, label, description]) => (
          <div key={value} className="rounded-lg border p-3">
            <dt className="font-medium">{label}</dt>
            <dd className="text-muted-foreground">{description}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
