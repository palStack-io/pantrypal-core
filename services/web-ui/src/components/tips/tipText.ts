import type { Tip } from '../../api';
import { rangeText } from '../items/dateEstimateText';

/** A tip's words (Core is English only). */
export function tipText(tip: Tip): { title: string; body: string } {
  return { title: tip.title.en, body: tip.body.en };
}

/** "2 months", "3 days": the freezer line's time, in FoodKeeper's own units. */
export const daysText = (days: number): string => rangeText([days, days]);
