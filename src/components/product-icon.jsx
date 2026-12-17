import { Package } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ProductIcon({ product, className = 'size-9' }) {
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-md border bg-background shadow-xs', className)}>
      {product?.icon
        ? <img src={product.icon} alt="" className="size-5 object-contain" />
        : <Package className="size-4 text-muted-foreground" aria-hidden="true" />}
    </span>
  );
}
