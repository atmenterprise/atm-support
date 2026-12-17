import { STATUSES, SEVERITIES } from '@/lib/tickets';
import { cn } from '@/lib/utils';

export function StatusBadge({ status, compact = false, className }) {
  const meta = STATUSES[status] ?? { label: status, letter: '?', className: 'bg-muted text-foreground' };
  return (
    <span
      title={meta.label}
      className={cn(
        'inline-flex h-5 shrink-0 items-center justify-center rounded-[4px] text-[11px] font-semibold uppercase tracking-wide',
        compact ? 'w-5' : 'px-1.5',
        meta.className,
        className,
      )}
    >
      {compact ? meta.letter : meta.label}
    </span>
  );
}

export function SeverityLabel({ severity, className }) {
  const meta = SEVERITIES[severity];
  if (!meta) return null;
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <span className={cn('size-2 rounded-full', meta.dot)} aria-hidden="true" /> {meta.label}
    </span>
  );
}
