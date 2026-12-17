import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fieldStyles } from './input.jsx';

// A styled native select: accessible and reliable on every platform.
export function NativeSelect({ className, children, ...props }) {
  return (
    <div className="relative">
      <select data-slot="select" className={cn(fieldStyles, 'h-9 appearance-none py-1 pr-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    </div>
  );
}
