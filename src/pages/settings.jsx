import { useState } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Loading } from '@/components/common/load-state';
import { PageHeader } from '@/components/layout/page-header';
import { SignInPrompt } from '@/components/common/sign-in-prompt';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { api } from '@/lib/api';
import { useProducts } from '@/lib/products';
import { useSession } from '@/lib/session';

function Section({ title, description, children }) {
  return (
    <div className="grid gap-4 py-6 first:pt-0 last:pb-0 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
      <div className="grid content-start gap-1">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="grid gap-5">{children}</div>
    </div>
  );
}

function SettingsForm({ user }) {
  const { updateUser } = useSession();
  const { active } = useProducts();
  const [values, setValues] = useState({
    displayName: user.displayName,
    defaultProduct: user.defaultProduct,
    ticketUpdates: user.ticketUpdates,
  });
  const [status, setStatus] = useState({ pending: false, error: '', saved: false });
  const set = changes => {
    setValues(previous => ({ ...previous, ...changes }));
    setStatus(previous => ({ ...previous, saved: false }));
  };

  async function submit(event) {
    event.preventDefault();
    setStatus({ pending: true, error: '', saved: false });
    try {
      const { settings } = await api('/api/settings', { method: 'PUT', body: values });
      updateUser(settings);
      setStatus({ pending: false, error: '', saved: true });
    } catch (failure) {
      setStatus({ pending: false, error: failure.message, saved: false });
    }
  }

  return (
    <Card className="overflow-hidden">
      <form onSubmit={submit}>
        <fieldset disabled={status.pending} className="min-w-0">
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>These settings follow you on any device you sign in on.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y pt-6">
            <Section title="Profile" description="How we address you in replies.">
              <div className="grid gap-2">
                <Label htmlFor="display-name">Display name</Label>
                <Input id="display-name" maxLength={80} autoComplete="name" value={values.displayName} onChange={event => set({ displayName: event.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="account-email">Email</Label>
                <Input id="account-email" type="email" value={user.email} readOnly disabled aria-describedby="account-email-help" />
                <p id="account-email-help" className="text-[13px] text-muted-foreground">Your sign-in email. It’s managed by your account and can’t be changed here.</p>
              </div>
            </Section>

            <Section title="Reporting" description="Defaults for new issues.">
              <div className="grid gap-2">
                <Label htmlFor="default-product">Default product</Label>
                <NativeSelect id="default-product" value={values.defaultProduct} onChange={event => set({ defaultProduct: event.target.value })}>
                  <option value="">None: choose each time</option>
                  {active.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
                </NativeSelect>
              </div>
            </Section>

            <Section title="Notifications" description="Emails we send about your tickets.">
              <div className="flex items-start justify-between gap-4">
                <div className="grid gap-1">
                  <Label htmlFor="ticket-updates">Ticket updates</Label>
                  <p id="ticket-updates-help" className="text-[13px] text-muted-foreground">Email me when the status of one of my tickets changes.</p>
                </div>
                <Switch id="ticket-updates" checked={values.ticketUpdates} onCheckedChange={checked => set({ ticketUpdates: checked })} aria-describedby="ticket-updates-help" />
              </div>
            </Section>

            {status.error && (
              <div className="pt-6">
                <Alert variant="destructive">
                  <CircleAlert aria-hidden="true" />
                  <AlertDescription>{status.error}</AlertDescription>
                </Alert>
              </div>
            )}
          </CardContent>
          <CardFooter className="justify-end gap-3 bg-muted/40">
            <p aria-live="polite" className="flex items-center gap-1.5 text-[13px] text-success">
              {status.saved && <><CircleCheck className="size-4" aria-hidden="true" /> Saved</>}
            </p>
            <Button type="submit">
              {status.pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {status.pending ? 'Saving…' : 'Save changes'}
            </Button>
          </CardFooter>
        </fieldset>
      </form>
    </Card>
  );
}

export function SettingsPage() {
  const { user, loading } = useSession();

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Support', to: '/' }, { label: 'Settings' }]}
        title="Settings"
        description="Manage your profile and preferences."
      />
      <div className="grid gap-6">
        {loading ? <Loading />
          : user ? <SettingsForm key={user.id} user={user} />
            : <SignInPrompt title="Sign in to manage your settings">Your profile and notification preferences are saved to your account.</SignInPrompt>}

        <Card>
          <CardContent className="pt-6">
            <Section title="Appearance" description="Saved in this browser.">
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm font-medium">Theme</span>
                <ThemeToggle />
              </div>
            </Section>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
