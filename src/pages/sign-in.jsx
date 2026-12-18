import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Info, LoaderCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/layout/page-header';
import { navigate, useSearchParam } from '@/lib/router';
import { useSession } from '@/lib/session';

/*
 * Sign in, create an account, verify an email address and reset a password, all
 * with Neon Auth. Codes for verification and password resets arrive by email.
 *
 * ?next=/tickets/1001 returns the person there once they're signed in; otherwise they go home.
 */
const screens = {
  'sign-in': { title: 'Sign in', description: 'Follow your requests and reply to the support team.', submit: 'Sign in', pending: 'Signing in…' },
  'sign-up': { title: 'Create an account', description: 'See the progress of every request you raise.', submit: 'Create account', pending: 'Creating account…' },
  verify: { title: 'Check your email', description: 'Enter the code we sent to confirm your email address.', submit: 'Verify email', pending: 'Verifying…' },
  forgot: { title: 'Reset your password', description: 'We’ll email you a code to choose a new password.', submit: 'Email me a code', pending: 'Sending…' },
  reset: { title: 'Choose a new password', description: 'Enter the code we emailed you and a new password.', submit: 'Save password', pending: 'Saving…' },
};

// Only paths inside the portal, so ?next= can't send someone to another site.
const safeNext = value => (/^\/(?!\/)/.test(value) && !value.startsWith('/login') && !value.startsWith('/signup') ? value : '/');

function Field({ id, label, hint, ...props }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {hint}
      </div>
      <Input id={id} name={id} {...props} />
    </div>
  );
}

export function SignInPage({ initialMode = 'sign-in' }) {
  const session = useSession();
  const { user, loading, signInAvailable } = session;
  const next = safeNext(useSearchParam('next'));
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  // Kept in memory only, to sign in again once the email address is verified.
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // The support team's home is its ticket views, so send them straight there.
  const destination = signedIn => (next === '/' && ['agent', 'admin'].includes(signedIn?.role) ? '/tickets' : next);

  useEffect(() => {
    if (user) navigate(destination(user), { replace: true });
  }, [user, next]); // eslint-disable-line react-hooks/exhaustive-deps

  // Someone signed in with Neon but not yet verified lands straight on the code step.
  useEffect(() => {
    if (loading || session.authState !== 'unverified') return;
    if (session.authEmail) setEmail(current => current || session.authEmail);
    setMode('verify');
  }, [loading, session.authState, session.authEmail]);

  // Signed in: confirm it on the next page and take them there.
  function finish(message, signedIn) {
    session.setFlash(message);
    navigate(destination(signedIn), { replace: true });
  }

  function go(nextMode, message = '') {
    setMode(nextMode);
    setError('');
    setNotice(message);
  }

  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'sign-in') {
        setEmail(form.email);
        setPassword(form.password);
        const { needsVerification, user: signedIn } = await session.signIn(form);
        if (needsVerification) go('verify', `Confirm your email to finish signing in. We sent a code to ${form.email}.`);
        else finish(`Welcome back${signedIn?.displayName ? `, ${signedIn.displayName}` : ''}. You’re signed in.`, signedIn);
      } else if (mode === 'sign-up') {
        if (form.password !== form.confirm) throw new Error('The passwords don’t match.');
        setEmail(form.email);
        setPassword(form.password);
        const { needsVerification, user: signedIn } = await session.signUp(form);
        if (needsVerification) go('verify', `Your account has been created. We sent a code to ${form.email} to confirm your email address.`);
        else finish('Your account has been created and you’re signed in.', signedIn);
      } else if (mode === 'verify') {
        const result = await session.verifyEmail({ email, otp: form.otp.trim(), password });
        if (result.user) finish('Your email is verified and your account is ready.', result.user);
        else go('sign-in', 'Your email is verified. Sign in to continue.');
      } else if (mode === 'forgot') {
        setEmail(form.email);
        await session.requestPasswordReset(form.email);
        go('reset', `If ${form.email} has an account, we sent it a code.`);
      } else if (mode === 'reset') {
        if (form.password !== form.confirm) throw new Error('The passwords don’t match.');
        await session.resetPassword({ email, otp: form.otp.trim(), password: form.password });
        go('sign-in', 'Your password has changed. Sign in with the new one.');
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    setError('');
    setNotice('');
    try {
      if (mode === 'reset') await session.requestPasswordReset(email);
      else await session.sendVerificationCode(email);
      setNotice(`We sent a new code to ${email}.`);
    } catch (failure) {
      setError(failure.message);
    }
  }

  const screen = screens[mode];
  const codeField = (
    <Field
      id="otp" label="Code" required inputMode="numeric" autoComplete="one-time-code" maxLength={12} placeholder="123456"
      hint={<button type="button" onClick={resend} className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">Send a new code</button>}
    />
  );
  const newPasswordFields = (
    <>
      <Field id="password" label={mode === 'reset' ? 'New password' : 'Password'} type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
      <Field id="confirm" label="Confirm password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
    </>
  );

  return (
    <div className="mx-auto max-w-sm">
      <PageHeader title={screen.title} description={screen.description} />
      <Card className="overflow-hidden">
        <form key={mode} onSubmit={submit}>
          <fieldset disabled={pending || !signInAvailable} className="min-w-0">
            <CardHeader>
              <CardTitle>{mode === 'verify' || mode === 'reset' ? email || 'Your account' : 'Your account'}</CardTitle>
              <CardDescription>
                {mode === 'sign-up' ? 'Use the email address you report issues with, so your earlier requests appear too.' : 'Use the email address you report issues with.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 pt-5">
              {!loading && !signInAvailable && (
                <Alert>
                  <Info aria-hidden="true" />
                  <AlertDescription className="text-muted-foreground">
                    Accounts aren’t available on this portal yet. Email the support team instead.
                  </AlertDescription>
                </Alert>
              )}
              {notice && (
                <Alert>
                  <CircleCheck aria-hidden="true" />
                  <AlertDescription className="text-muted-foreground">{notice}</AlertDescription>
                </Alert>
              )}

              {mode === 'sign-up' && <Field id="name" label="Name" required autoComplete="name" maxLength={80} />}
              {['sign-in', 'sign-up', 'forgot'].includes(mode) && (
                <Field id="email" label="Email" type="email" required autoComplete="email" maxLength={254} placeholder="you@example.com" defaultValue={email} />
              )}
              {mode === 'sign-in' && (
                <Field
                  id="password" label="Password" type="password" required autoComplete="current-password"
                  hint={<button type="button" onClick={() => go('forgot')} className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">Forgot password?</button>}
                />
              )}
              {mode === 'sign-up' && newPasswordFields}
              {(mode === 'verify' || mode === 'reset') && codeField}
              {mode === 'reset' && newPasswordFields}

              {error && (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden="true" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" className="w-full">
                {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                {pending ? screen.pending : screen.submit}
              </Button>
            </CardContent>
            <CardFooter className="flex-col gap-2 bg-muted/40 text-[13px] text-muted-foreground">
              {mode === 'sign-in' && (
                <p>New here? <button type="button" onClick={() => go('sign-up')} className="font-medium text-foreground underline underline-offset-4">Create an account</button></p>
              )}
              {mode !== 'sign-in' && (
                <p>
                  {mode === 'sign-up' ? 'Already have an account? ' : ''}
                  <button type="button" onClick={() => go('sign-in')} className="font-medium text-foreground underline underline-offset-4">
                    {mode === 'sign-up' ? 'Sign in' : 'Back to sign in'}
                  </button>
                </p>
              )}
            </CardFooter>
          </fieldset>
        </form>
      </Card>
    </div>
  );
}
