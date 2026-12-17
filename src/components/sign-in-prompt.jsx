import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Link } from '@/lib/router';

export function SignInPrompt({ title, children }) {
  return (
    <Card>
      <CardContent className="grid justify-items-start gap-4 pt-6">
        <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
          <LogIn className="size-5" aria-hidden="true" />
        </span>
        <div className="grid gap-1.5">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">{children}</p>
        </div>
        <Button asChild><Link to="/login">Sign in</Link></Button>
      </CardContent>
    </Card>
  );
}
