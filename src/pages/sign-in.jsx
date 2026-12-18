import { useEffect, useState } from 'react';
import {
  BellRing, BookOpen, Check, CircleAlert, CircleCheck, Info, LoaderCircle, MessageSquareText, Paperclip, Ticket,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { COMMUNITY_DISCORD_URL, SUPPORT_EMAIL } from '@/lib/contact';
import { navigate, useSearchParam } from '@/lib/router';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

/*
 * Sign in, create an account, verify an email address and reset a password, all
 * with Neon Auth. Codes for verification and password resets arrive by email.
 *
 * ?next=/tickets/1001 returns the person there once they're signed in; otherwise they go home.
 */
const screens = {
  'sign-in': { title: 'Welcome back', description: 'Sign in to ATM Support.', submit: 'Sign in', pending: 'Signing in…' },
  'sign-up': { title: 'Create your account', description: 'Use the email address you report issues with, so your earlier requests appear too.', submit: 'Create account', pending: 'Creating account…' },
  verify: { title: 'Check your email', description: 'Enter the code we sent to', submit: 'Verify email', pending: 'Verifying…' },
  forgot: { title: 'Reset your password', description: 'We’ll email you a code to choose a new password.', submit: 'Email me a code', pending: 'Sending…' },
  reset: { title: 'Choose a new password', description: 'Enter the code we sent to', submit: 'Save password', pending: 'Saving…' },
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

  const card = (
    <div className="w-full rounded-[10px] border bg-card p-6 shadow-[0_12px_40px_rgb(24_24_27/9%)] sm:p-8">
      <div className="mb-6 text-center">
        <img src="/atm-support-agent.svg" alt="" className="mx-auto mb-3 size-14 rounded-xl" />
        <h1 className="text-[clamp(22px,4vw,28px)] font-extrabold leading-tight tracking-[-0.035em]">{screen.title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {mode === 'verify' || mode === 'reset' ? <>{screen.description} {email && <span className="font-medium text-foreground">{email}</span>}</> : screen.description}
        </p>
      </div>

      <form key={mode} onSubmit={submit}>
        <fieldset disabled={pending || !signInAvailable} className="grid min-w-0 gap-4">
          {!loading && !signInAvailable && (
            <Alert>
              <Info aria-hidden="true" />
              <AlertDescription className="text-muted-foreground">
                Accounts aren’t available on this portal yet. Email <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-4">{SUPPORT_EMAIL}</a> instead.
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
              hint={<button type="button" onClick={() => go('forgot')} className="text-[13px] text-[#745a00] underline-offset-4 hover:underline dark:text-brand">Forgot password?</button>}
            />
          )}
          {mode === 'sign-up' && <div className="grid gap-4 sm:grid-cols-2">{newPasswordFields}</div>}
          {(mode === 'verify' || mode === 'reset') && codeField}
          {mode === 'reset' && newPasswordFields}

          {error && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" className="h-10 w-full rounded-lg bg-brand font-bold text-brand-foreground hover:bg-[#f5cd38]">
            {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {pending ? screen.pending : screen.submit}
          </Button>
        </fieldset>
      </form>

      <p className="mt-6 text-center text-[13px] text-muted-foreground">
        {mode === 'sign-in' ? 'New to ATM Support? ' : mode === 'sign-up' ? 'Already have an account? ' : ''}
        <button type="button" onClick={() => go(mode === 'sign-in' ? 'sign-up' : 'sign-in')} className="font-semibold text-[#745a00] underline-offset-4 hover:underline dark:text-brand">
          {mode === 'sign-in' ? 'Create an account' : mode === 'sign-up' ? 'Sign in' : 'Back to sign in'}
        </button>
      </p>
    </div>
  );

  return (
    <div className="relative min-h-svh bg-[#fcfcfc] text-foreground dark:bg-[#18181b]">
      {/* The Koonj sign-in backdrop: the Apps That Matter banner under a soft wash. */}
      <div aria-hidden="true" className="fixed inset-0 bg-[url('/img/atm-banner-16x9-clean.jpg')] bg-cover bg-[70%_center] bg-no-repeat" />
      <div aria-hidden="true" className="fixed inset-0 bg-[linear-gradient(90deg,rgb(252_252_252/96%),rgb(252_252_252/80%)_45%,rgb(252_252_252/30%))] max-lg:bg-[rgb(252_252_252/88%)] dark:bg-[linear-gradient(90deg,rgb(24_24_27/97%),rgb(24_24_27/86%)_45%,rgb(24_24_27/60%))] dark:max-lg:bg-[rgb(24_24_27/92%)]" />

      <div className="relative mx-auto flex min-h-svh w-full max-w-6xl flex-col px-5 sm:px-8">
        <header className="flex items-center justify-between py-5">
          <span className="flex items-center gap-2.5">
            <img src="/atm-support-agent.svg" alt="" className="size-8 rounded-md" />
            <span className="grid leading-tight">
              <strong className="text-[15px] font-extrabold tracking-tight">ATM Support</strong>
              <small className="text-[11px] text-muted-foreground">Apps That Matter</small>
            </span>
          </span>
          <ThemeToggle />
        </header>

        <main className="grid flex-1 items-start gap-10 py-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-16 lg:py-10">
          <div className="lg:sticky lg:top-8 lg:order-2 lg:self-start">{card}</div>
          <PortalIntro onCreate={() => go('sign-up')} />
        </main>

        <footer className="py-6 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} Apps That Matter</footer>
      </div>
    </div>
  );
}

// What the support portal offers, beside the sign-in form.
const features = [
  { icon: MessageSquareText, title: 'ATM Assist', text: 'An AI agent that searches our guides for a fix, and drafts the ticket for you when there isn’t one.' },
  { icon: Ticket, title: 'Tickets with the team', text: 'Raise requests, follow their status, and talk to the engineers who build the products.' },
  { icon: BookOpen, title: 'Knowledge base', text: 'Step-by-step guides for Koonj, LangBraid, OpenMarkdown and the storage connectors.' },
  { icon: Paperclip, title: 'Logs and screenshots', text: 'Attach files and paste errors, so we can reproduce the problem quickly.' },
  { icon: BellRing, title: 'Email updates', text: 'Hear the moment we reply or a request changes status.' },
];

/*
 * Pricing. PAID_PRICE is the line shown under "Support"; set it to your published price,
 * such as '£49 / month'. Until then the plan asks people to get in touch.
 */
const PAID_PRICE = 'Contact us';
const PAID_PRICE_NOTE = 'Per organisation, billed by Apps That Matter';

const plans = [
  {
    name: 'Community',
    price: 'Free',
    note: 'For everyone',
    perks: ['Discord community', 'Product docs and guides', 'Help from other users'],
    action: { label: 'Join on Discord', href: COMMUNITY_DISCORD_URL, external: true },
  },
  {
    name: 'Support',
    price: PAID_PRICE,
    note: PAID_PRICE_NOTE,
    featured: true,
    perks: ['Everything in Community', 'ATM Assist AI agent', 'Tickets answered by our team', 'Knowledge base and email updates'],
    action: { label: 'Talk to us', href: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('ATM Support plan')}` },
  },
];

function DiscordLogo({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className={className}>
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.028C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.873-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function PortalIntro({ onCreate }) {
  return (
    <div className="grid gap-10 lg:order-1">
      <section>
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-brand" /> Apps That Matter Support
        </p>
        <h2 className="mt-4 max-w-xl text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.05] tracking-[-0.04em] text-balance">
          Help from the people who build your tools.
        </h2>
        <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted-foreground">
          One place to get unstuck with Koonj, LangBraid, OpenMarkdown and our storage connectors.
        </p>
        <ul className="mt-8 grid max-w-2xl gap-x-8 gap-y-5 sm:grid-cols-2">
          {features.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/25 text-[#745a00] dark:bg-brand/15 dark:text-brand"><Icon className="size-4" aria-hidden="true" /></span>
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold">{title}</span>
                <span className="text-[13px] leading-relaxed text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="pricing-heading">
        <h3 id="pricing-heading" className="text-lg font-bold tracking-tight">Pricing</h3>
        <p className="mt-1 text-sm text-muted-foreground">Start free with the community. Upgrade when you need our team.</p>
        <div className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
          {plans.map(plan => (
            <div key={plan.name} className={cn('grid content-start gap-3 rounded-[10px] border bg-card/80 p-5 backdrop-blur-sm', plan.featured && 'border-brand ring-1 ring-brand')}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{plan.name}</span>
                {plan.featured && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-brand-foreground">Paid</span>}
              </div>
              <div>
                <p className="text-2xl font-extrabold tracking-tight">{plan.price}</p>
                <p className="text-xs text-muted-foreground">{plan.note}</p>
              </div>
              <ul className="grid gap-1.5 text-[13px]">
                {plan.perks.map(perk => (
                  <li key={perk} className="flex items-start gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" /> {perk}</li>
                ))}
              </ul>
              <a
                href={plan.action.href}
                {...(plan.action.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                className="mt-1 text-[13px] font-semibold text-[#745a00] underline-offset-4 hover:underline dark:text-brand"
              >
                {plan.action.label} →
              </a>
            </div>
          ))}
        </div>
        <p className="mt-3 max-w-2xl text-[13px] text-muted-foreground">
          <button type="button" onClick={onCreate} className="font-semibold text-foreground underline underline-offset-4">Create an account</button>, then we’ll match it to your subscription and switch on paid support. You’ll get an email when it’s ready.
        </p>
      </section>

      <section className="flex max-w-2xl flex-wrap items-center gap-4 rounded-[10px] bg-[#5865f2]/10 p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#5865f2] text-white"><DiscordLogo className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Join the Apps That Matter community</p>
          <p className="text-[13px] text-muted-foreground">Ask questions, share what you’re building, and help decide what we build next. Free and open to everyone.</p>
        </div>
        <a href={COMMUNITY_DISCORD_URL} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#5865f2] px-4 text-sm font-semibold text-white hover:bg-[#4752c4]">
          <DiscordLogo className="size-4" /> Join Discord
        </a>
      </section>
    </div>
  );
}
