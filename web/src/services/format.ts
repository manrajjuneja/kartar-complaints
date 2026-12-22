import type { ComplaintStatus, Role } from '../types';

const TIME_ZONE = 'Asia/Kolkata';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: TIME_ZONE,
});

const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: TIME_ZONE,
});

/** Today in IST as YYYY-MM-DD, for date input minimums and comparisons. */
export function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
}

export function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`).getTime();
  const to = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.round((to - from) / 86_400_000);
}

/** A plain calendar date (2026-03-15) as "15 Mar 2026". */
export function formatDate(value?: string | null): string {
  if (!value) return '\u2014';
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '\u2014';
  return dateFormatter.format(date);
}

/** A UTC timestamp shown in IST. */
export function formatDateTime(value?: string | null): string {
  if (!value) return '\u2014';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '\u2014';
  return dateTimeFormatter.format(date);
}

export function formatTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return timeFormatter.format(date);
}

/** "Just now", "20 minutes ago", "Yesterday", then a real date. */
export function timeAgo(value?: string | null): string {
  if (!value) return '';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';

  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 60) return 'Just now';

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;

  return formatDate(new Date(then).toISOString().slice(0, 10));
}

/** Short, human phrasing for a deadline: the thing people actually scan for. */
export function dueLabel(dateIso?: string | null): string {
  if (!dateIso) return 'No date set';
  const diff = daysBetween(todayIso(), dateIso.slice(0, 10));
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  if (diff === -1) return '1 day late';
  if (diff < 0) return `${Math.abs(diff)} days late`;
  if (diff <= 7) return `Due in ${diff} days`;
  return `Due ${formatDate(dateIso)}`;
}

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  AWAITING_MATERIAL: 'Awaiting material',
  MATERIAL_RECEIVED: 'Material received',
  AWAITING_OBSERVATIONS: 'Awaiting observations',
  OBSERVATIONS: 'Awaiting solution',
  SOLUTION: 'Solution recorded',
  AWAITING_BO_RSH_CONFIRM: 'Needs confirmation',
  AWAITING_CLOSURE: 'Awaiting closure',
  CLOSED: 'Closed',
};

export const STATUS_TONES: Record<ComplaintStatus, string> = {
  AWAITING_MATERIAL: 'amber',
  MATERIAL_RECEIVED: 'blue',
  AWAITING_OBSERVATIONS: 'blue',
  OBSERVATIONS: 'violet',
  SOLUTION: 'violet',
  AWAITING_BO_RSH_CONFIRM: 'amber',
  AWAITING_CLOSURE: 'violet',
  CLOSED: 'green',
};

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super admin',
  MANAGEMENT: 'Management',
  QC: 'QC / RD',
  BACK_OFFICE: 'Back Office',
  RSH: 'RSH',
  SM: 'Sales Manager',
};

export function rupees(value?: number | null): string {
  if (value === null || value === undefined) return '—';
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function initials(fullName?: string | null): string {
  if (!fullName) return '?';
  const parts = fullName.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}

export function firstName(fullName?: string | null): string {
  if (!fullName) return '';
  // Skip leading tags like "[demo]" so the greeting keeps a real name.
  const parts = fullName.trim().split(/\s+/).filter((part) => !/^\[[^\]]+]$/.test(part));
  return parts[0] || fullName.trim().split(/\s+/)[0] || '';
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function pluralise(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural || `${singular}s`}`;
}
