// Ticket vocabulary shared by every page. Keep in step with server/tickets.js.
export const STATUSES = {
  new: { label: 'New', letter: 'N', className: 'bg-amber-400 text-amber-950' },
  open: { label: 'Open', letter: 'O', className: 'bg-red-600 text-white' },
  pending: { label: 'Pending', letter: 'P', className: 'bg-blue-600 text-white' },
  on_hold: { label: 'On-hold', letter: 'H', className: 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900' },
  solved: { label: 'Solved', letter: 'S', className: 'bg-neutral-400 text-white dark:bg-neutral-600' },
  closed: { label: 'Closed', letter: 'C', className: 'bg-neutral-300 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200' },
};

export const SEVERITIES = {
  critical: { label: 'Critical', hint: 'Production is down or data is at risk.', dot: 'bg-red-600' },
  high: { label: 'High', hint: 'A major feature is broken with no workaround.', dot: 'bg-orange-500' },
  medium: { label: 'Medium', hint: 'Something is impaired but there is a workaround.', dot: 'bg-amber-400' },
  low: { label: 'Low', hint: 'A question, or a minor or cosmetic issue.', dot: 'bg-neutral-400' },
};

export const TYPES = {
  problem: 'Problem',
  incident: 'Incident',
  question: 'Question',
  feature_request: 'Feature request',
};

export const isStaff = user => user?.role === 'agent' || user?.role === 'admin';
// Only paying customers and the support team raise tickets. Keep in step with server/lib/auth.js.
export const canSubmit = user => isStaff(user) || user?.role === 'paid';
const unsolved = ticket => !['solved', 'closed'].includes(ticket.status);

export function viewsFor(user) {
  if (isStaff(user)) {
    return [
      { id: 'your-unsolved', label: 'Your unsolved tickets', match: ticket => unsolved(ticket) && ticket.assignee?.id === user.id },
      { id: 'unassigned', label: 'Unassigned tickets', match: ticket => unsolved(ticket) && !ticket.assignee },
      { id: 'all-unsolved', label: 'All unsolved tickets', match: unsolved },
      { id: 'urgent', label: 'High and critical', match: ticket => unsolved(ticket) && ['high', 'critical'].includes(ticket.severity) },
      { id: 'pending', label: 'Pending tickets', match: ticket => ticket.status === 'pending' },
      { id: 'solved', label: 'Recently solved', match: ticket => !unsolved(ticket) },
      { id: 'all', label: 'All tickets', match: () => true },
    ];
  }
  return [
    { id: 'open', label: 'Open requests', match: ticket => unsolved(ticket) && ticket.status !== 'pending' },
    { id: 'awaiting-you', label: 'Awaiting your reply', match: ticket => ticket.status === 'pending' },
    { id: 'solved', label: 'Solved', match: ticket => !unsolved(ticket) },
    { id: 'all', label: 'All requests', match: () => true },
  ];
}

export function initials(name = '') {
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

export function githubLabel(url) {
  const match = /github\.com\/([^/]+)\/([^/]+)\/(issues|pull)\/(\d+)/.exec(url);
  return match ? `${match[2]}#${match[4]}` : url;
}
