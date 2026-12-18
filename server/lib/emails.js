import { ADMIN_EMAIL, APP_URL } from './mailer.js';

/*
 * The messages the portal sends. Each returns { to, subject, text, html }.
 * Everything a person typed is escaped before it goes into the HTML.
 */
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
));

const roleNames = { customer: 'customer', paid: 'paid customer', agent: 'support agent', admin: 'administrator' };

// A plain layout that reads well in every mail client.
function layout({ heading, paragraphs = [], rows = [], quote, button }) {
  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#252620">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
    <p style="margin:0 0 16px;font-size:13px;color:#6b6b66">Apps That Matter Support</p>
    <h1 style="margin:0 0 16px;font-size:20px">${escape(heading)}</h1>
    ${paragraphs.map(text => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${escape(text)}</p>`).join('\n    ')}
    ${rows.length ? `<table style="margin:8px 0 16px;border-collapse:collapse;font-size:14px">${rows.map(([label, value]) =>
      `<tr><td style="padding:4px 16px 4px 0;color:#6b6b66;vertical-align:top">${escape(label)}</td><td style="padding:4px 0">${escape(value)}</td></tr>`).join('')}</table>` : ''}
    ${quote ? `<blockquote style="margin:0 0 16px;padding:12px 16px;background:#f5f5f4;border-radius:8px;font-size:14px;line-height:1.5;white-space:pre-wrap">${escape(quote)}</blockquote>` : ''}
    ${button ? `<p style="margin:20px 0 0"><a href="${escape(button.href)}" style="display:inline-block;background:#ffde59;color:#252620;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px">${escape(button.label)}</a></p>` : ''}
  </div>
</body></html>`;

  const text = [
    heading,
    '',
    ...paragraphs.flatMap(paragraph => [paragraph, '']),
    ...rows.map(([label, value]) => `${label}: ${value}`),
    ...(rows.length ? [''] : []),
    ...(quote ? [quote, ''] : []),
    ...(button ? [`${button.label}: ${button.href}`] : []),
  ].join('\n');

  return { html, text };
}

const excerpt = (text, length = 1200) => (text.length > length ? `${text.slice(0, length).trimEnd()}…` : text);

// To the admin: a new ticket.
export function ticketCreatedEmail(ticket) {
  const url = `${APP_URL}/tickets/${ticket.number}`;
  return {
    to: ADMIN_EMAIL,
    // Replying goes to the person who raised it.
    replyTo: ticket.email,
    subject: `New ticket #${ticket.number}: ${ticket.summary}`,
    ...layout({
      heading: `New ticket #${ticket.number}`,
      paragraphs: [ticket.summary],
      rows: [
        ['From', ticket.email],
        ['Product', ticket.productName + (ticket.version ? ` ${ticket.version}` : '')],
        ['Type', ticket.typeLabel],
        ['Severity', ticket.severityLabel],
        ['Source', ticket.source],
      ],
      quote: excerpt(ticket.description),
      button: { href: url, label: 'Open the ticket' },
    }),
  };
}

// To a person whose portal account was just created.
export function welcomeEmail(user) {
  const staff = user.role === 'agent' || user.role === 'admin';
  const pending = user.access === 'pending';
  return {
    to: user.email,
    subject: pending ? 'Your Apps That Matter Support account is waiting for approval' : 'Welcome to Apps That Matter Support',
    ...layout({
      heading: `Welcome${user.displayName ? `, ${user.displayName}` : ''}`,
      paragraphs: [
        pending ? 'Your Apps That Matter Support account has been created.' : 'Your Apps That Matter Support account is ready.',
        staff
          ? `You have ${roleNames[user.role]} access, so you can work tickets from the support team’s views.`
          : user.role === 'paid'
            ? 'You can now use ATM Assist, raise tickets, follow their progress and reply to the support team. Requests you sent earlier from this email address appear in your account too.'
            : 'The support team will review your account and email you once it’s approved. Until then you can sign in as a guest and follow requests you sent earlier from this email address.',
      ],
      button: { href: `${APP_URL}${staff ? '/tickets' : '/'}`, label: staff ? 'Open ticket views' : 'Go to Support' },
    }),
  };
}

// To the admin: a new account is waiting for review.
export function accessRequestEmail(user) {
  return {
    to: ADMIN_EMAIL,
    subject: `Account waiting for approval: ${user.email}`,
    ...layout({
      heading: 'A new account is waiting for approval',
      rows: [
        ['Name', user.displayName || '—'],
        ['Email', user.email],
      ],
      paragraphs: ['Approve it as a paid customer, give it another role, or deny it on the Users page.'],
      button: { href: `${APP_URL}/admin/users`, label: 'Review on the Users page' },
    }),
  };
}

// To a person whose account an admin approved as a paid customer.
export function accessApprovedEmail(user) {
  return {
    to: user.email,
    subject: 'Your Apps That Matter Support account is approved',
    ...layout({
      heading: 'Your account is approved',
      paragraphs: [
        `Your account ${user.email} now has paid customer access to Apps That Matter Support.`,
        'You can use ATM Assist to find a fix, raise tickets and follow them with the support team.',
      ],
      button: { href: `${APP_URL}/assist`, label: 'Ask ATM Assist' },
    }),
  };
}

// To a person whose account request an admin denied.
export function accessDeniedEmail(user) {
  return {
    to: user.email,
    subject: 'Your Apps That Matter Support account request',
    ...layout({
      heading: 'We couldn’t approve your account',
      paragraphs: [
        `Apps That Matter Support is for paying customers, and we couldn’t match ${user.email} to a subscription.`,
        `If you think this is a mistake, reply to this email or write to ${ADMIN_EMAIL} and we’ll take another look.`,
      ],
    }),
    replyTo: ADMIN_EMAIL,
  };
}

// To a person given a support role.
export function roleApprovedEmail(user) {
  return {
    to: user.email,
    subject: `You’re now a ${roleNames[user.role]} on Apps That Matter Support`,
    ...layout({
      heading: `You’re now a ${roleNames[user.role]}`,
      paragraphs: [
        `Your account ${user.email} has been approved as a ${roleNames[user.role]} on Apps That Matter Support.`,
        'Sign in with this email address to see every ticket, reply to customers and add internal notes. If you don’t have an account yet, create one with this address.',
      ],
      button: { href: `${APP_URL}/tickets`, label: 'Open ticket views' },
    }),
  };
}

// To the admin: a support role was granted.
export function roleApprovedAdminEmail(user, previousRole) {
  return {
    to: ADMIN_EMAIL,
    subject: `Support role approved: ${user.email} is now a ${roleNames[user.role]}`,
    ...layout({
      heading: 'A support role was approved',
      rows: [
        ['Name', user.displayName || '—'],
        ['Email', user.email],
        ['Role', `${previousRole ? `${roleNames[previousRole] ?? previousRole} → ` : ''}${roleNames[user.role]}`],
      ],
    }),
  };
}
