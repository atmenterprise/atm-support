import { cn } from '@/lib/utils';

export const fieldStyles =
  'w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20';

export function Input({ className, type, ...props }) {
  return <input type={type} data-slot="input" className={cn(fieldStyles, 'h-9 py-1', className)} {...props} />;
}

export function Textarea({ className, ...props }) {
  return <textarea data-slot="textarea" className={cn(fieldStyles, 'min-h-28 resize-y py-2', className)} {...props} />;
}
