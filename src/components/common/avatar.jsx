import { initials } from '@/lib/tickets';
import { cn } from '@/lib/utils';

const tones = ['bg-sky-600', 'bg-violet-600', 'bg-emerald-600', 'bg-rose-600', 'bg-teal-600', 'bg-indigo-600'];
const toneFor = name => tones[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length];

export function Avatar({ name = '', role, className }) {
  if (role === 'bot') {
    return <img src="/atm-support-agent.svg" alt="" className={cn('size-8 shrink-0 rounded-full', className)} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn('grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white', toneFor(name), className)}
    >
      {initials(name)}
    </span>
  );
}
