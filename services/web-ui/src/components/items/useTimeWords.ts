import { getFreshness } from '../../colors';
import { getFreshnessState, getDaysUntilExpiry, parseLocalDate } from '../../utils/dateUtils';
import * as format from '../../utils/format';
import { useTheme } from '../../context/ThemeContext';
import type { Item } from '../../types';
import { line, span } from './cardTime';

/** English words for the shelf tag and the card's one line (Core has no translations). */
const SPAN_WORD: Record<string, [string, string]> = {
  days: ["day", "days"],
  weeks: ["week", "weeks"],
  months: ["month", "months"],
  years: ["year", "years"],
};
const LINE: Record<string, string> = {
  bestUntil: "At its best until {{day}}.",
  bestUntilAbout: "At its best until about {{day}}.",
  useBy: "Use by {{day}}.",
  useToday: "Use it today.",
  bestToday: "Best used today.",
};


/**
 * What the card says about an item's time (option E, 2026-11-29): the shelf tag ("3 days ago") and the one house-voice
 * line for near and past dates ("The date passed 3 days ago. Worth a check."). Shared by the card and the item page
 * (2026-12-08) so the two never disagree.
 */
export function useTimeWords(item: Pick<Item, 'expiry_date' | 'date_kind' | 'date_source'>) {
  const { isDark } = useTheme();
  const state = getFreshnessState(item.expiry_date);
  const tone = getFreshness(isDark)[state];
  const days = getDaysUntilExpiry(item.expiry_date);
  const expiry = item.expiry_date ? parseLocalDate(item.expiry_date) : null;
  const tag = span(days);
  const voice = line(item, days, state, expiry);

  const tagUnit = !tag ? '' : tag.unit === 'today' ? "Today"
    : tag.unit === 'ago' ? (Number(tag.num) === 1 ? `day ago` : `days ago`)
    : SPAN_WORD[tag.unit] ? (Number(tag.num) === 1 ? SPAN_WORD[tag.unit][0] : SPAN_WORD[tag.unit][1]) : '';
  const weekday = (d: Date) => format.date(d, { weekday: 'long' });
  const voiceText = !voice ? null
    : voice.key === 'passed' ? (voice.count === 1 ? `The date passed yesterday. Worth a check.` : `The date passed ${voice.count} days ago. Worth a check.`)
    : 'day' in voice ? (LINE[voice.key] ?? '').replace('{{day}}', weekday(voice.day))
    : (LINE[voice.key] ?? '');

  return {
    state, tone, tag, tagUnit, voiceText,
    flagged: state === 'urgent' || state === 'soon' || state === 'expired',
    expired: state === 'expired',
  };
}
