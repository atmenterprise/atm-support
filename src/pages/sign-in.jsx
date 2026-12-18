import { useEffect, useState } from 'react';
import { CircleAlert, Info, LoaderCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/layout/page-header';
import { Link, navigate } from '@/lib/router';
import { useSession } from '@/lib/session';

/*
 * The sign-in screen. It posts to /api/session, which answers 501 until
 * authentication is implemented on the server. Swap the fields here if the
 * chosen provider uses a different flow, such as a magic link or SSO redirect.
 */
export function SignInPage() {
  const { user, signInAvailable, signIn } = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) navigate('/tickets', { replace: true });
  }, [user]);

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await signIn(Object.fromEntries(new FormData(event.currentTarget)));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm">
      <PageHeader title="Sign in" description="Track your tickets and save your preferences." />
      <Card className="overflow-hidden">
        <form onSubmit={submit}>
          <fieldset disabled={pending} className="min-w-0">
            <CardHeader>
              <CardTitle>Your account</CardTitle>
              <CardDescription>Use the email address you report issues with.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 pt-5">
              {!signInAvailable && (
                <Alert>
                  <Info aria-hidden="true" />
                  <AlertDescription className="text-muted-foreground">
                    Accounts are coming soon. You can still submit a request without signing in.
                  </AlertDescription>
                </Alert>
              )}
              <div className="grid gap-2">
                <Label htmlFor="sign-in-email">Email</Label>
                <Input id="sign-in-email" name="email" type="email" required autoComplete="email" maxLength={254} placeholder="you@example.com" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="sign-in-password">Password</Label>
                <Input id="sign-in-password" name="password" type="password" required autoComplete="current-password" />
              </div>
              {error && (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" className="w-full">
                {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                {pending ? 'Signing in…' : 'Sign in'}
              </Button>
            </CardContent>
            <CardFooter className="justify-center bg-muted/40 text-[13px] text-muted-foreground">
              <Link to="/new" className="font-medium text-foreground underline underline-offset-4">Submit a request without an account</Link>
            </CardFooter>
          </fieldset>
        </form>
      </Card>
    </div>
  );
}
