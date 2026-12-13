import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight, Check, CircleAlert, CircleCheck, Copy, LifeBuoy, LoaderCircle, Mail, ShieldAlert, Sparkles,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupIndicator, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { ThemeToggle } from '@/components/theme-toggle';
import { products } from './products.js';
import './style.css';

const SUPPORT_EMAIL = 'atmenterprise23@gmail.com';

function ProductIcon({ product, className = 'size-9' }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-md border bg-background shadow-xs ${className}`}>
      {product.icon
        ? <img src={product.icon} alt="" className="size-5 object-contain" />
        : <Sparkles className="size-4 text-muted-foreground" aria-hidden="true" />}
    </span>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <a href="https://www.appsthatmatter.uk/" className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <img className="h-7 w-auto dark:invert" src="/atm-logo-inline.svg" alt="Apps That Matter" />
          </a>
          <Separator orientation="vertical" className="data-[orientation=vertical]:h-5" />
          <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <LifeBuoy className="size-4" aria-hidden="true" /> Support
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild className="hidden text-muted-foreground sm:inline-flex">
            <a href={`mailto:${SUPPORT_EMAIL}`}><Mail aria-hidden="true" /> Contact us</a>
          </Button>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

function Confirmation({ reference, onReset, headingRef }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable: the reference stays visible */ }
  }

  return (
    <Card>
      <CardContent className="grid justify-items-start gap-5 pt-6">
        <span className="grid size-10 place-items-center rounded-full bg-success/10 text-success">
          <CircleCheck className="size-5" aria-hidden="true" />
        </span>
        <div className="grid gap-1.5">
          <h2 tabIndex={-1} ref={headingRef} className="text-lg font-semibold tracking-tight outline-none">Issue submitted</h2>
          <p className="text-sm text-muted-foreground">
            Thanks for the report. Include this reference if you{' '}
            <a className="font-medium text-foreground underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}?subject=Support%20issue%20${reference}`}>email us about it</a>.
          </p>
        </div>
        <div className="flex w-full items-center gap-2 rounded-lg border bg-muted/50 py-1.5 pl-3 pr-1.5">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ref</span>
          <code className="min-w-0 flex-1 truncate font-mono text-sm">{reference}</code>
          <Button type="button" variant="ghost" size="sm" onClick={copy} aria-label="Copy reference">
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
          </Button>
        </div>
      </CardContent>
      <CardFooter className="justify-end bg-muted/40">
        <Button type="button" variant="outline" onClick={onReset}>Report another issue</Button>
      </CardFooter>
    </Card>
  );
}

function App() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [product, setProduct] = useState('');
  const [productError, setProductError] = useState(false);
  const attempt = useRef(null);
  const form = useRef(null);
  const productGroup = useRef(null);
  const confirmation = useRef(null);

  useEffect(() => {
    if (reference) confirmation.current?.focus();
  }, [reference]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    if (!product) {
      setProductError(true);
      productGroup.current?.querySelector('button')?.focus();
      return;
    }

    const issue = { ...Object.fromEntries(new FormData(event.currentTarget)), product };
    const payload = JSON.stringify(issue);
    setPending(true);
    setError('');

    try {
      // Reuse the same reference when retrying an unchanged report.
      if (attempt.current?.payload !== payload) {
        attempt.current = { payload, reference: crypto.randomUUID() };
      }
      const response = await fetch('/api/issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...issue, reference: attempt.current.reference }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || 'Your report could not be submitted. Please try again.');
        return;
      }
      form.current.reset();
      setProduct('');
      attempt.current = null;
      setReference(result.reference);
    } catch {
      setError('Your report could not be submitted. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 sm:px-6">
        <div className="py-10 sm:py-14">
          <p className="mb-3 text-sm text-muted-foreground">Support <span className="mx-1.5 text-border">/</span> <span className="text-foreground">New issue</span></p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Report an issue</h1>
          <p className="mt-2 text-muted-foreground">Tell us what went wrong with an Apps That Matter product.</p>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          {reference ? (
            <Confirmation reference={reference} headingRef={confirmation} onReset={() => setReference('')} />
          ) : (
            <Card className="overflow-hidden">
              <form ref={form} onSubmit={submit}>
                <fieldset disabled={pending} className="min-w-0">
                  <CardHeader>
                    <CardTitle id="product-label">Which product is affected?</CardTitle>
                    <CardDescription>Choose the product where you ran into the problem.</CardDescription>
                  </CardHeader>
                  <CardContent className="pt-4">
                    <RadioGroup
                      ref={productGroup}
                      aria-labelledby="product-label"
                      aria-invalid={productError || undefined}
                      aria-describedby={productError ? 'product-error' : undefined}
                      value={product}
                      onValueChange={value => { setProduct(value); setProductError(false); }}
                      className="grid-cols-1 sm:grid-cols-3"
                    >
                      {products.map(item => (
                        <RadioGroupItem
                          key={item.id}
                          value={item.id}
                          className="group relative flex items-center gap-3 rounded-lg border bg-card p-3 text-left transition-[border-color,box-shadow,background-color] hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:border-primary data-[state=checked]:ring-1 data-[state=checked]:ring-primary sm:flex-col sm:items-start sm:p-4"
                        >
                          <ProductIcon product={item} />
                          <span className="grid min-w-0 gap-0.5 pr-6 sm:pr-0">
                            <span className="text-sm font-medium">{item.name}</span>
                            <span className="text-[13px] text-muted-foreground">{item.description}</span>
                          </span>
                          <span className="absolute right-3 top-3 grid size-4 place-items-center rounded-full border border-input transition-colors group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary">
                            <RadioGroupIndicator>
                              <Check className="size-2.5 text-primary-foreground" strokeWidth={3.5} aria-hidden="true" />
                            </RadioGroupIndicator>
                          </span>
                        </RadioGroupItem>
                      ))}
                    </RadioGroup>
                    {productError && (
                      <p id="product-error" className="mt-2 text-[13px] text-destructive">Select a product to continue.</p>
                    )}
                  </CardContent>

                  <Separator />

                  <CardContent className="grid gap-5 pt-6">
                    <div className="grid gap-2">
                      <Label htmlFor="summary">Issue summary</Label>
                      <Input id="summary" required name="summary" maxLength={160} placeholder="A short title for the issue" />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="description">What happened?</Label>
                      <Textarea id="description" required name="description" maxLength={10000} rows={6} placeholder="Describe what you were doing, what you expected, and what happened." />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="email">Your email</Label>
                      <Input id="email" required type="email" name="email" autoComplete="email" maxLength={254} placeholder="you@example.com" aria-describedby="email-help" />
                      <p id="email-help" className="text-[13px] text-muted-foreground">We may use this address to follow up on your report.</p>
                    </div>
                    {error && (
                      <Alert variant="destructive">
                        <CircleAlert aria-hidden="true" />
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    )}
                  </CardContent>

                  <CardFooter className="flex-col-reverse items-stretch gap-3 bg-muted/40 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[13px] text-muted-foreground">Please don’t include passwords or API keys.</p>
                    <Button type="submit">
                      {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                      {pending ? 'Submitting…' : 'Submit issue'}
                    </Button>
                  </CardFooter>
                </fieldset>
              </form>
            </Card>
          )}

          <aside className="grid gap-4">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle>What to include</CardTitle>
              </CardHeader>
              <CardContent className="pt-3">
                <ul className="grid gap-2.5 text-sm">
                  {['Steps to reproduce the issue', 'Any error message you saw', 'Your browser, OS, or app version'].map(tip => (
                    <li key={tip} className="flex gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex gap-2.5 rounded-md border bg-muted/50 p-3 text-[13px] text-muted-foreground">
                  <ShieldAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
                  <p>Leave out passwords, API keys, and private file contents.</p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1">
                <CardTitle>Product resources</CardTitle>
              </CardHeader>
              <CardContent className="px-3 pb-3 pt-2">
                <nav aria-label="Product websites" className="grid gap-0.5">
                  {products.map(item => (
                    <a
                      key={item.id}
                      href={item.url}
                      className="group flex items-center gap-3 rounded-md px-3 py-2 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <ProductIcon product={item} className="size-7" />
                      <span className="flex-1 font-medium">{item.name}</span>
                      <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
                    </a>
                  ))}
                </nav>
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>
      <footer className="border-t bg-background">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 text-[13px] text-muted-foreground sm:px-6">
          <span>© {new Date().getFullYear()} Apps That Matter</span>
          <a href="https://www.appsthatmatter.uk/" className="hover:text-foreground">appsthatmatter.uk</a>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
