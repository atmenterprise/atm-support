import { useId, useState } from 'react';
import { ExternalLink, Github, Plus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { SeverityLabel, StatusBadge } from '@/components/tickets/ticket-badges';
import { SEVERITIES, STATUSES, TYPES, githubLabel } from '@/lib/tickets';
import { cn } from '@/lib/utils';

const githubPattern = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/(issues|pull)\/\d+\/?$/;

// One labelled property in a ticket's side panel.
export function Property({ label, htmlFor, hint, children }) {
  return (
    <div className="grid gap-1.5">
      {htmlFor
        ? <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">{label}</label>
        : <span className="text-xs font-medium text-muted-foreground">{label}</span>}
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ReadOnlyValue({ children }) {
  return <div className="flex min-h-9 items-center text-sm">{children || <span className="text-muted-foreground">—</span>}</div>;
}

const selectClass = 'h-8 text-[13px]';

export function StatusSelect({ id, value, onChange, disabled }) {
  return (
    <div className="flex items-center gap-2">
      <StatusBadge status={value} compact />
      <div className="flex-1">
        <NativeSelect id={id} value={value} onChange={event => onChange(event.target.value)} disabled={disabled} className={selectClass}>
          {Object.entries(STATUSES).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
        </NativeSelect>
      </div>
    </div>
  );
}

export function TypeSelect({ id, value, onChange, disabled }) {
  return (
    <NativeSelect id={id} value={value} onChange={event => onChange(event.target.value)} disabled={disabled} className={selectClass}>
      {Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </NativeSelect>
  );
}

export function SeveritySelect({ id, value, onChange, disabled }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn('size-2.5 shrink-0 rounded-full', SEVERITIES[value]?.dot)} aria-hidden="true" />
      <div className="flex-1">
        <NativeSelect id={id} value={value} onChange={event => onChange(event.target.value)} disabled={disabled} className={selectClass}>
          {Object.entries(SEVERITIES).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
        </NativeSelect>
      </div>
    </div>
  );
}

// Severity as a choice with an explanation of each level, for the new-ticket form.
export function SeverityPicker({ value, onChange, disabled }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Severity" className="grid gap-1.5">
      {Object.entries(SEVERITIES).map(([key, meta]) => (
        <label
          key={key}
          className={cn(
            'flex cursor-pointer items-start gap-2.5 rounded-md border bg-background px-2.5 py-2 text-[13px] transition-colors hover:bg-accent/60 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
            value === key && 'border-primary ring-1 ring-primary',
          )}
        >
          <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} disabled={disabled} className="sr-only" />
          <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', meta.dot)} aria-hidden="true" />
          <span className="grid gap-0.5">
            <span className="font-medium">{meta.label}</span>
            <span className="text-xs text-muted-foreground">{meta.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function ProductSelect({ id, value, onChange, products, disabled, placeholder }) {
  return (
    <NativeSelect id={id} value={value} onChange={event => onChange(event.target.value)} disabled={disabled} className={selectClass} required>
      {placeholder && <option value="" disabled>{placeholder}</option>}
      {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
    </NativeSelect>
  );
}

// Free text, with the product's known releases offered as suggestions.
export function VersionInput({ id, value, onChange, onCommit, versions = [], disabled }) {
  const listId = `${id}-versions`;
  return (
    <>
      <Input
        id={id}
        value={value}
        list={listId}
        maxLength={40}
        placeholder={versions[0] ? `e.g. ${versions[0]}` : 'e.g. 1.2.0'}
        onChange={event => onChange(event.target.value)}
        onBlur={() => onCommit?.()}
        onKeyDown={event => { if (event.key === 'Enter' && onCommit) { event.preventDefault(); event.currentTarget.blur(); } }}
        disabled={disabled}
        className="h-8 text-[13px]"
      />
      <datalist id={listId}>{versions.map(version => <option key={version} value={version} />)}</datalist>
    </>
  );
}

export function AssigneeSelect({ id, value, onChange, agents, disabled }) {
  return (
    <NativeSelect id={id} value={value ?? ''} onChange={event => onChange(event.target.value || null)} disabled={disabled} className={selectClass}>
      <option value="">Unassigned</option>
      {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
    </NativeSelect>
  );
}

export function GithubLink({ url }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="group flex min-w-0 items-center gap-1.5 text-[13px] font-medium hover:underline">
      <Github className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{githubLabel(url)}</span>
      <span className="shrink-0 text-xs font-normal text-muted-foreground">{url.includes('/pull/') ? 'PR' : 'Issue'}</span>
      <ExternalLink className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden="true" />
    </a>
  );
}

// Add and remove links to GitHub issues and pull requests.
export function GithubLinksEditor({ id, links, onChange, disabled }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  function add() {
    const url = draft.trim();
    if (!url) return;
    if (!githubPattern.test(url)) return setError('Paste a link like https://github.com/owner/repo/issues/123');
    if (links.length >= 10) return setError('You can link up to 10.');
    setError('');
    setDraft('');
    if (!links.includes(url)) onChange([...links, url]);
  }

  return (
    <div className="grid gap-1.5">
      {links.length > 0 && (
        <ul className="grid gap-1">
          {links.map(url => (
            <li key={url} className="flex items-center gap-1 rounded-md border bg-background py-1 pl-2 pr-1">
              <GithubLink url={url} />
              {!disabled && (
                <button type="button" onClick={() => onChange(links.filter(link => link !== url))} aria-label={`Unlink ${githubLabel(url)}`} className="ml-auto grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground">
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="flex gap-1">
          <Input
            id={id}
            value={draft}
            onChange={event => { setDraft(event.target.value); setError(''); }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
            placeholder="https://github.com/owner/repo/issues/1"
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="h-8 text-[13px]"
          />
          <button type="button" onClick={add} aria-label="Link GitHub issue" className="grid size-8 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground shadow-xs hover:bg-accent hover:text-foreground">
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {error && <p id={`${id}-error`} className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

export { SeverityLabel };
