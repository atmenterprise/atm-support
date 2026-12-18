import { Clock, Lock, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SUPPORT_EMAIL } from '@/lib/contact';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

const copy = {
  pending: {
    icon: Clock,
    title: 'Your account is waiting for approval',
    text: 'The support team reviews every new account. We’ll email you when yours is approved; then you can use ATM Assist and raise tickets.',
  },
  denied: {
    icon: Lock,
    title: 'Your account wasn’t approved',
    text: 'ATM Assist and tickets are for paying customers. If you think this is a mistake, contact the support team.',
  },
  guest: {
    icon: Lock,
    title: 'ATM Assist and tickets are for paid customers',
    text: 'Your guest account can follow requests you sent earlier. To use ATM Assist and raise tickets, ask the support team to upgrade it.',
  },
};

// Shown where ATM Assist or a ticket form would be, to signed-in guests.
export function PaidOnlyNotice({ className }) {
  const { user } = useSession();
  const { icon: Icon, title, text } = copy[user?.access] ?? copy.guest;
  return (
    <div role="status" className={cn('grid justify-items-start gap-3 rounded-xl border bg-card p-5 text-sm', className)}>
      <span className="flex items-center gap-2 font-semibold"><Icon className="size-4" aria-hidden="true" /> {title}</span>
      <p className="text-muted-foreground">{text}</p>
      {user?.access !== 'pending' && (
        <Button size="sm" variant="outline" asChild>
          <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Upgrade my support account')}`}><Mail aria-hidden="true" /> Contact the support team</a>
        </Button>
      )}
    </div>
  );
}
