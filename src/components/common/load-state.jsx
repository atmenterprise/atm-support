import { CircleAlert, LoaderCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function Loading({ label = 'Loading…' }) {
  return (
    <p role="status" className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> {label}
    </p>
  );
}

export function LoadError({ error, onRetry }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{error.message}</span>
        {onRetry && <Button type="button" size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
      </AlertDescription>
    </Alert>
  );
}
