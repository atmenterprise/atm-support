import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Link, usePath } from '@/lib/router';

export function SignInPrompt({ title, children }) {
  // Come back to this page after signing in.
  const next = encodeURIComponent(usePath());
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
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link to={`/login?next=${next}`}>Sign in</Link></Button>
          <Button asChild variant="outline"><Link to={`/signup?next=${next}`}>Create an account</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}
