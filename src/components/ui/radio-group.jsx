import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function RadioGroup({ className, ...props }) {
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn('grid gap-3', className)} {...props} />;
}

export function RadioGroupItem({ className, ...props }) {
  return <RadioGroupPrimitive.Item data-slot="radio-group-item" className={cn('outline-none', className)} {...props} />;
}

export const RadioGroupIndicator = RadioGroupPrimitive.Indicator;
