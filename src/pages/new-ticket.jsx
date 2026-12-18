import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, CircleAlert, CircleCheck, Copy, LoaderCircle, Send, ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SUPPORT_EMAIL, PageColumn } from '@/components/layout/app-shell';
import { LoadError, Loading } from '@/components/common/load-state';
import { MarkdownEditor } from '@/components/common/markdown-editor';
import { ProductIcon } from '@/components/common/product-icon';
import {
  AssigneeSelect, GithubLinksEditor, ProductSelect, Property, SeverityPicker, TypeSelect, VersionInput,
} from '@/components/tickets/ticket-fields';
import { api, useApi } from '@/lib/api';
import { useProducts } from '@/lib/products';
import { Link, navigate } from '@/lib/router';
import { useSession } from '@/lib/session';
import { canSubmit, isStaff } from '@/lib/tickets';
import { PaidOnlyNotice } from '@/components/common/paid-only';

const stopWords = new Set('the and for with not but this that from have has was are can how what when why your you our its into after before'.split(' '));
const keywords = text => (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(word => !stopWords.has(word));

// Articles that might answer the request before it's sent.
function useSuggestions(product, text) {
  // Only signed-in users can read the knowledge base.
  const { user } = useSession();
  const { data } = useApi(user ? '/api/kb' : null);
  return useMemo(() => {
    const words = new Set(keywords(text));
    return (data?.articles ?? [])
      .map(article => {
        const own = new Set(keywords(`${article.title} ${article.summary}`));
        let score = [...words].filter(word => own.has(word)).length;
        if (product && article.product === product) score += 1.5;
        return { article, score };
      })
      .filter(({ score }) => score >= 1.5)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(({ article }) => article);
  }, [data, product, text]);
}

function Confirmation({ result }) {
  const [copied, setCopied] = useState(false);
  const heading = useRef(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <PageColumn className="max-w-2xl pt-12">
      <Card>
        <CardContent className="grid justify-items-start gap-5 pt-6">
          <span className="grid size-10 place-items-center rounded-full bg-success/10 text-success"><CircleCheck className="size-5" aria-hidden="true" /></span>
          <div className="grid gap-1.5">
            <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">Request #{result.number} submitted</h1>
            <p className="text-sm text-muted-foreground">
              We’ll reply by email. Include the request number if you{' '}
              <a className="font-medium text-foreground underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}?subject=Request%20%23${result.number}`}>email us about it</a>.
              {' '}<Link className="font-medium text-foreground underline underline-offset-4" to={`/signup?next=/tickets/${result.number}`}>Create an account</Link>
              {' '}or sign in with the same email address to follow its progress here.
            </p>
          </div>
          <div className="flex w-full items-center gap-2 rounded-lg border bg-muted/50 py-1.5 pl-3 pr-1.5">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ref</span>
            <code className="min-w-0 flex-1 truncate font-mono text-sm">{result.reference}</code>
            <Button type="button" variant="ghost" size="sm" aria-label="Copy reference" onClick={() => navigator.clipboard.writeText(result.reference).then(() => setCopied(true), () => {})}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </CardContent>
        <CardFooter className="justify-end gap-2 bg-muted/40">
          <Button variant="outline" asChild><Link to="/kb">Browse articles</Link></Button>
          <Button onClick={() => window.location.assign('/new')}>Submit another request</Button>
        </CardFooter>
      </Card>
    </PageColumn>
  );
}

function TicketForm() {
  const { user } = useSession();
  const staff = isStaff(user);
  const { active } = useProducts();
  const agents = useApi(staff ? '/api/agents' : null).data?.agents ?? [];

  const [values, setValues] = useState(() => ({
    product: user?.defaultProduct || '',
    type: 'problem',
    severity: 'medium',
    version: '',
    githubLinks: [],
    assigneeId: null,
    summary: '',
    email: user && !staff ? user.email : '',
  }));
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const attempt = useRef(null);
  const set = changes => setValues(current => ({ ...current, ...changes }));

  const product = active.find(item => item.id === values.product);
  const suggestions = useSuggestions(values.product, `${values.summary} ${description}`);

  async function submit(event) {
    event?.preventDefault();
    if (pending) return;
    if (!values.product) return setError('Choose the product that’s affected.');
    if (!description.trim()) return setError('Describe the issue.');

    const payload = { ...values, description, attachments: files.map(file => file.id) };
    const key = JSON.stringify(payload);
    // Reuse the same reference when retrying an unchanged request, so it isn't created twice.
    if (attempt.current?.key !== key) attempt.current = { key, reference: crypto.randomUUID() };

    setPending(true);
    setError('');
    try {
      const result = await api('/api/tickets', { method: 'POST', body: { ...payload, reference: attempt.current.reference } });
      if (user) navigate(`/tickets/${result.number}`);
      else setDone(result);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  useEffect(() => { document.title = `${staff ? 'New ticket' : 'Submit a request'} | Apps That Matter Support`; }, [staff]);

  if (done) return <Confirmation result={done} />;

  return (
    <form onSubmit={submit} className="flex h-full min-h-0 max-lg:flex-col max-lg:overflow-y-auto">
      <aside className="w-72 shrink-0 border-r bg-muted/30 p-4 lg:overflow-y-auto max-lg:order-2 max-lg:w-full max-lg:border-r-0 max-lg:border-t">
        <fieldset disabled={pending} className="grid gap-4">
          <legend className="mb-4 text-[13px] font-semibold">Ticket properties</legend>

          {staff && (
            <Property label="Assigned support person" htmlFor="new-assignee">
              <AssigneeSelect id="new-assignee" value={values.assigneeId} agents={agents} onChange={assigneeId => set({ assigneeId })} />
            </Property>
          )}

          <Property label="Product impacted" htmlFor="new-product">
            <div className="flex items-center gap-2">
              {product && <ProductIcon product={product} className="size-8 [&_img]:size-4" />}
              <div className="flex-1">
                <ProductSelect id="new-product" value={values.product} products={active} placeholder="Choose a product" onChange={value => set({ product: value, version: '' })} />
              </div>
            </div>
          </Property>

          <Property label="Product version (if known)" htmlFor="new-version">
            <VersionInput id="new-version" value={values.version} versions={product?.versions} onChange={version => set({ version })} />
          </Property>

          <Property label="Type" htmlFor="new-type">
            <TypeSelect id="new-type" value={values.type} onChange={type => set({ type })} />
          </Property>

          <Property label="Severity">
            <SeverityPicker value={values.severity} onChange={severity => set({ severity })} />
          </Property>

          <Property label="Linked GitHub issues" htmlFor="new-github" hint="Paste an issue or pull request link and press Enter.">
            <GithubLinksEditor id="new-github" links={values.githubLinks} onChange={githubLinks => set({ githubLinks })} />
          </Property>
        </fieldset>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col lg:overflow-y-auto">
        <div className="mx-auto grid w-full max-w-3xl gap-5 px-5 py-6 sm:px-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{staff ? 'New ticket' : 'Submit a request'}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {staff ? 'Log a request on behalf of a customer.' : 'Tell us what went wrong. We reply in the conversation and by email.'}
            </p>
          </div>

          {!staff && (
            <Link to="/assist" className="group flex items-center gap-3 rounded-xl border bg-brand/15 p-3 text-sm hover:bg-brand/25 dark:bg-brand/10">
              <img src="/atm-support-agent.svg" alt="" className="size-8" />
              <span className="grid flex-1">
                <span className="font-medium">Prefer to chat?</span>
                <span className="text-[13px] text-muted-foreground">Describe the problem to ATM Assist. It looks for a fix and fills in this form for you.</span>
              </span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          )}

          {(!user || staff) && (
            <div className="grid gap-1.5">
              <label htmlFor="new-email" className="text-sm font-medium">{staff ? 'Requester email' : 'Your email'}</label>
              <Input id="new-email" type="email" required autoComplete={staff ? 'off' : 'email'} maxLength={254} value={values.email} onChange={event => set({ email: event.target.value })} placeholder="you@example.com" disabled={pending} />
            </div>
          )}

          <div className="grid gap-1.5">
            <label htmlFor="new-summary" className="text-sm font-medium">Subject</label>
            <Input id="new-summary" required maxLength={160} value={values.summary} onChange={event => set({ summary: event.target.value })} placeholder="A short summary of the issue" disabled={pending} className="h-10 text-[15px]" />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="new-description" className="text-sm font-medium">Description</label>
            <MarkdownEditor
              id="new-description"
              value={description}
              onChange={setDescription}
              files={files}
              onFilesChange={setFiles}
              canUpload={Boolean(user)}
              uploadHint="Sign in to attach files and screenshots."
              rows={10}
              disabled={pending}
              onSubmitShortcut={submit}
              placeholder={'What were you doing, what did you expect, and what happened?\n\nPaste error messages in a code block:\n```\nError: …\n```'}
            />
          </div>

          <div className="flex gap-2.5 rounded-md border bg-muted/50 p-3 text-[13px] text-muted-foreground">
            <ShieldAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
            <p>Leave out passwords, API keys, tokens and private file contents. Screenshots are only visible to you and the support team.</p>
          </div>

          {error && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => window.history.back()} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending}>
              {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
              {pending ? 'Submitting…' : staff ? 'Create ticket' : 'Submit request'}
            </Button>
          </div>
        </div>
      </section>

      <aside className="w-72 shrink-0 overflow-y-auto border-l p-4 max-xl:hidden">
        <h2 className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold"><BookOpen className="size-3.5" aria-hidden="true" /> Suggested articles</h2>
        {!user ? (
          <p className="text-xs text-muted-foreground">
            <Link to="/login?next=/new" className="font-medium text-foreground underline underline-offset-4">Sign in</Link> to see knowledge base articles that match your request as you type.
          </p>
        ) : suggestions.length === 0 ? (
          <p className="text-xs text-muted-foreground">Articles that match your subject and description appear here as you type.</p>
        ) : (
          <>
            <p className="mb-2 text-xs text-muted-foreground">These might answer your question:</p>
            <ul className="grid gap-1">
              {suggestions.map(article => (
                <li key={article.slug}>
                  <a href={`/kb/${article.slug}`} target="_blank" rel="noopener" className="block rounded-md border bg-card px-3 py-2 text-[13px] hover:bg-accent">
                    <span className="font-medium">{article.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{article.summary}</span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </form>
  );
}

export function NewTicketPage() {
  const { user, loading: sessionLoading } = useSession();
  const { loading, error, reload } = useProducts();
  if (sessionLoading || loading) return <PageColumn><Loading /></PageColumn>;
  if (!canSubmit(user)) return <PageColumn className="max-w-2xl pt-8"><PaidOnlyNotice /></PageColumn>;
  if (error) return <PageColumn className="pt-8"><LoadError error={error} onRetry={reload} /></PageColumn>;
  return <TicketForm />;
}
