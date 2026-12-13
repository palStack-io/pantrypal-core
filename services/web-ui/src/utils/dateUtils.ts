import type { ExpiryStatus } from '../types';
import * as format from './format';
import type { FreshnessState } from '../colors';

/**
 * Parse a YYYY-MM-DD date string from the server as LOCAL midnight.
 * `new Date("2026-06-23")` parses as UTC midnight, which shifts to the
 * previous calendar day in any negative-UTC-offset timezone — causing
 * off-by-one expiry countdowns, displayed dates, and edit-form drift.
 * Splitting the components and passing them to the Date constructor
 * keeps the date in the user's local timezone.
 */
export function parseLocalDate(dateString: string): Date {
  const [year, month, day] = dateString.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * The inverse of parseLocalDate: a Date -> YYYY-MM-DD in the LOCAL calendar.
 * `toISOString().slice(0, 10)` is the tempting one-liner and is wrong -- it is
 * UTC, so an evening in a negative-offset zone lands on tomorrow's date.
 */
export function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return "No expiry";
  return format.date(parseLocalDate(dateString), { year: 'numeric', month: 'short', day: 'numeric' });
}

/** A date short enough for a phone table: "Dec 3" this year, "Jan 5, 2027" otherwise (polish 2026-11-30). */
export function formatShortDate(dateString: string | null | undefined): string {
  if (!dateString) return formatDate(dateString);
  const d = parseLocalDate(dateString);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return format.date(d, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
}

export function getDaysUntilExpiry(expiryDate: string | null | undefined): number | null {
  if (!expiryDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = parseLocalDate(expiryDate);
  expiry.setHours(0, 0, 0, 0);
  const diffTime = expiry.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

export function getExpiryStatus(expiryDate: string | null | undefined): ExpiryStatus {
  if (!expiryDate) return 'none';
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) return 'none';
  if (days < 0) return 'expired';
  if (days <= 3) return 'critical';
  if (days <= 7) return 'warning';
  return 'good';
}

export function getExpiryBadgeText(expiryDate: string | null | undefined): string {
  if (!expiryDate) return "No expiry";
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) return "No expiry";
  if (days < 0) return (Math.abs(days) === 1 ? `Date passed ${Math.abs(days)} day ago` : `Date passed ${Math.abs(days)} days ago`);
  if (days === 0) return "Best used today";
  if (days === 1) return "Best used by tomorrow";
  if (days <= 30) return (days === 1 ? `${days} day left` : `${days} days left`);
  return (Math.floor(days / 30) === 1 ? `${Math.floor(days / 30)}+ month` : `${Math.floor(days / 30)}+ months`);
}

const EXPIRY_STATUS_LABEL: Record<ExpiryStatus, string> = {
  "none": "No expiry",
  "good": "Fresh",
  "warning": "Soon",
  "critical": "Urgent",
  "expired": "Expired",
};

/** Human label for an ExpiryStatus bucket ("Urgent", "Expired"...). */
export function getExpiryStatusLabel(status: ExpiryStatus): string {
  return EXPIRY_STATUS_LABEL[status];
}

/**
 * Bridge the long-standing `ExpiryStatus` vocabulary onto the `FreshnessState`
 * ramp in colors.ts. Two names for the same five buckets is one more than
 * ideal, but `ExpiryStatus` is load-bearing across filters and the API, so this
 * maps rather than renames.
 */
const FRESHNESS_BY_STATUS: Record<ExpiryStatus, FreshnessState> = {
  expired: 'expired',
  critical: 'urgent',
  warning: 'soon',
  good: 'fresh',
  none: 'none',
};

export function getFreshnessState(expiryDate: string | null | undefined): FreshnessState {
  return FRESHNESS_BY_STATUS[getExpiryStatus(expiryDate)];
}

/**
 * Kept for callers that want a bare colour. Prefer `getFreshnessState` plus
 * `getFreshness(isDark)` — this variant cannot know the theme, so it returns the
 * light-mode ink.
 */
export function getExpiryColor(expiryDate: string | null | undefined): string {
  // *** MUST TRACK THE LIGHT RAMP IN `getFreshness` (colors.ts). *** Core moved these to the AA-clearing values;
  // hosted's copy still had the older ones (#a8690b is 4.48:1).
  const colorMap: Record<ExpiryStatus, string> = {
    none: '#756c66',
    good: '#336845',
    warning: '#9c6109',
    critical: '#b4451f',
    expired: '#8f2d2d',
  };
  return colorMap[getExpiryStatus(expiryDate)];
}

export function formatDateForInput(dateString: string | null | undefined): string {
  if (!dateString) return '';
  const date = parseLocalDate(dateString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDate(dateString: string | null | undefined): boolean {
  if (!dateString) return false;
  const date = new Date(dateString);
  return date instanceof Date && !isNaN(date.getTime());
}

export function getRelativeTime(dateString: string | null | undefined): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return (diffMins === 1 ? `${diffMins} minute ago` : `${diffMins} minutes ago`);
  if (diffHours < 24) return (diffHours === 1 ? `${diffHours} hour ago` : `${diffHours} hours ago`);
  if (diffDays < 7) return (diffDays === 1 ? `${diffDays} day ago` : `${diffDays} days ago`);
  if (diffDays < 30) return (Math.floor(diffDays / 7) === 1 ? `${Math.floor(diffDays / 7)} week ago` : `${Math.floor(diffDays / 7)} weeks ago`);
  return formatDate(dateString);
}

interface WithExpiryDate {
  expiry_date?: string | null;
}

export function sortByExpiry<T extends WithExpiryDate>(items: T[], ascending = true): T[] {
  return [...items].sort((a, b) => {
    if (!a.expiry_date && !b.expiry_date) return 0;
    if (!a.expiry_date) return 1;
    if (!b.expiry_date) return -1;
    const dateA = parseLocalDate(a.expiry_date).getTime();
    const dateB = parseLocalDate(b.expiry_date).getTime();
    return ascending ? dateA - dateB : dateB - dateA;
  });
}

export function filterByExpiryStatus<T extends WithExpiryDate>(items: T[], status: ExpiryStatus | 'all'): T[] {
  if (status === 'all') return items;
  return items.filter(item => getExpiryStatus(item.expiry_date) === status);
}

export function getExpiringWithinDays<T extends WithExpiryDate>(items: T[], days: number): T[] {
  return items.filter(item => {
    if (!item.expiry_date) return false;
    const daysUntil = getDaysUntilExpiry(item.expiry_date);
    return daysUntil !== null && daysUntil >= 0 && daysUntil <= days;
  });
}

export default {
  formatDate,
  getDaysUntilExpiry,
  getExpiryStatus,
  getExpiryBadgeText,
  getExpiryColor,
  formatDateForInput,
  isValidDate,
  getRelativeTime,
  sortByExpiry,
  filterByExpiryStatus,
  getExpiringWithinDays,
};
