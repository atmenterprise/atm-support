import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Check, CircleCheck, CircleHelp, Lightbulb, Sparkles } from 'lucide-react';
import { products } from './products.js';
import './style.css';

function App() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const attempt = useRef(null);
  const form = useRef(null);
  const confirmation = useRef(null);

  useEffect(() => {
    if (reference) confirmation.current?.focus();
  }, [reference]);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;

    const issue = Object.fromEntries(new FormData(event.currentTarget));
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
      attempt.current = null;
      setReference(result.reference);
    } catch {
      setError('Your report could not be submitted. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="wrap header-inner">
          <a href="https://www.appsthatmatter.uk/"><img className="brand" src="/atm-logo-inline.svg" alt="Apps That Matter" /></a>
          <span className="header-label"><CircleHelp size={17} aria-hidden="true" /> Support</span>
        </div>
      </header>
      <main className="wrap">
        <section className="intro">
          <h1>Report an issue</h1>
          <p>Tell us what went wrong with an Apps That Matter product.</p>
        </section>
        <div className="layout">
          <section className="card">
            {reference ? (
              <div className="confirmation">
                <CircleCheck size={34} aria-hidden="true" />
                <h2 tabIndex={-1} ref={confirmation}>Issue submitted</h2>
                <p>Include this reference if you <a href={`mailto:atmenterprise23@gmail.com?subject=Support%20issue%20${reference}`}>email us about your report</a>.</p>
                <code>{reference}</code>
                <button type="button" onClick={() => setReference('')}>Report another issue</button>
              </div>
            ) : (
              <form ref={form} onSubmit={submit}>
                <fieldset disabled={pending}>
                  <legend>Which product is affected?</legend>
                  <div className="products">
                    {products.map(product => (
                      <label className="product" key={product.id}>
                        <input required type="radio" name="product" value={product.id} />
                        <span className="product-top">
                          <span className="product-icon">
                            {product.icon ? <img src={product.icon} alt="" /> : <Sparkles size={20} aria-hidden="true" />}
                          </span>
                          <span className="indicator" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>
                        </span>
                        <strong>{product.name}</strong>
                        <span className="product-description">{product.description}</span>
                      </label>
                    ))}
                  </div>
                  <div className="fields">
                    <label>Issue summary
                      <input required name="summary" maxLength={160} placeholder="A short title for the issue" />
                    </label>
                    <label>What happened?
                      <textarea required name="description" maxLength={10000} rows={5} placeholder="Describe what you were doing, what you expected, and what happened." />
                    </label>
                    <label>Your email
                      <input required type="email" name="email" autoComplete="email" maxLength={254} placeholder="you@example.com" aria-describedby="email-help" />
                    </label>
                    <p id="email-help" className="email-help">We may use this address to follow up on your report.</p>
                  </div>
                  <div className="form-end">
                    {error && <p role="alert" className="error">{error}</p>}
                    <button type="submit">{pending ? 'Submitting…' : 'Submit issue'}</button>
                  </div>
                </fieldset>
              </form>
            )}
          </section>
          <aside>
            <section className="tips">
              <Lightbulb aria-hidden="true" size={22} />
              <h2>What to include</h2>
              <ul>
                <li>Steps to reproduce the issue</li>
                <li>Any error message you saw</li>
                <li>Your browser, OS, or app version</li>
              </ul>
              <p>Leave out passwords, API keys, and private file contents.</p>
            </section>
            <nav className="links" aria-label="Product websites">
              <h2>Product resources</h2>
              {products.map(product => <a key={product.id} href={product.url}>{product.name}</a>)}
            </nav>
          </aside>
        </div>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
