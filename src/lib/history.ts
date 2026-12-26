import type { RatingPoint } from './types';
import { dayNumber } from './dates';

export interface Point extends RatingPoint { x: number; change: number | null }

/**
 * Prepares a rating history (in the order it happened) for a time axis.
 * A player can be registered or edited after the date of a tournament that is entered later;
 * those points move back to that tournament's date so the line never runs backwards.
 * Several changes on one day are spread over that day.
 */
export function toPoints(history: RatingPoint[]): Point[] {
  const rows = [...history].sort((a, b) => a.id - b.id);
  const day = rows.map((r) => dayNumber(r.on_date));
  for (let i = rows.length - 2; i >= 0; i--) day[i] = Math.min(day[i], day[i + 1]);
  return rows.map((r, i) => {
    const first = day.indexOf(day[i]), count = day.lastIndexOf(day[i]) - first + 1;
    return { ...r, x: day[i] + (i - first) / count, change: i ? r.rating - rows[i - 1].rating : null };
  });
}
