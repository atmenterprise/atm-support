import { Lock, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SUPPORT_EMAIL } from '@/lib/contact';

// Shown where a ticket would be raised, to signed-in people who aren't paying customers.
export function PaidOnlyNotice({ className = '' }) {
  return (
    <div className={`grid justify-items-start gap-3 rounded-xl border bg-muted/40 p-5 text-sm ${className}`}>
      <span className="flex items-center gap-2 font-semibold"><Lock className="size-4" aria-hidden="true" /> Tickets are for paid customers</span>
      <p className="text-muted-foreground">
        Your account can read the knowledge base and follow requests you sent earlier. To raise a new ticket, ask the support team to upgrade your account.
      </p>
      <Button size="sm" variant="outline" asChild>
        <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Upgrade my support account')}`}><Mail aria-hidden="true" /> Contact the support team</a>
      </Button>
    </div>
  );
}
