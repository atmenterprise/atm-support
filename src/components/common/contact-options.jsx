import { ArrowUpRight, Mail, UsersRound } from 'lucide-react';
import { COMMUNITY_DISCORD_URL, SUPPORT_EMAIL } from '@/lib/contact';
import { cn } from '@/lib/utils';

const options = [
  {
    href: COMMUNITY_DISCORD_URL,
    external: true,
    icon: UsersRound,
    title: 'Join our community',
    text: 'Ask questions and share tips with other users and the team on Discord.',
    action: 'Join on Discord',
  },
  {
    href: `mailto:${SUPPORT_EMAIL}`,
    icon: Mail,
    title: 'Talk to us by email',
    text: 'Write to the support team directly.',
    action: SUPPORT_EMAIL,
  },
];

/*
 * Discord community and email, beside the help desk.
 * cards: a section for the home page. inline: one line for under the ATM Assist composer.
 */
export function ContactOptions({ variant = 'cards', className }) {
  if (variant === 'inline') {
    return (
      <p className={cn('flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground', className)}>
        <span>Prefer to talk to people?</span>
        {options.map(({ href, external, icon: Icon, action, title }) => (
          <a
            key={title}
            href={href}
            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
          >
            <Icon className="size-3.5" aria-hidden="true" /> {external ? action : 'Email us'}
          </a>
        ))}
      </p>
    );
  }

  return (
    <section className={className} aria-labelledby="contact-options-heading">
      <h2 id="contact-options-heading" className="mb-4 text-lg font-semibold tracking-tight">Other ways to reach us</h2>
      <ul className="grid gap-4 sm:grid-cols-2">
        {options.map(({ href, external, icon: Icon, title, text, action }) => (
          <li key={title}>
            <a
              href={href}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="group flex h-full gap-4 rounded-xl border bg-card p-5 shadow-xs outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand text-brand-foreground"><Icon className="size-5" aria-hidden="true" /></span>
              <span className="grid min-w-0 content-start gap-1">
                <span className="font-semibold">{title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
                <span className="mt-1 inline-flex items-center gap-1 truncate text-sm font-medium">
                  {action} {external && <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
