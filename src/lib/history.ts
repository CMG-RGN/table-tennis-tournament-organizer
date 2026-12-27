import type { Id, RatingChange } from './types';
import { dayNumber } from './dates';

/** One point on the rating chart: a tournament, a manual correction or the first registration. */
export interface Step { id: number; kind: RatingChange['kind']; tournament: Id | null; day: number; x: number; change: number; rating: number; matches: RatingChange[] }

/**
 * Turns rating changes into chart points in date order. Changes simply add up, so tournaments
 * may be entered in any order. All matches of one tournament become one point.
 */
export function toSteps(changes: RatingChange[]): { steps: Step[]; best: number } {
  const rows = [...changes].sort((a, b) => Number(b.kind === 'start') - Number(a.kind === 'start') || a.on_date.localeCompare(b.on_date) || a.id - b.id);
  const steps: Step[] = [];
  for (const r of rows) {
    const day = dayNumber(r.on_date), same = r.tournament_id && steps.find((s) => s.tournament === r.tournament_id);
    if (same) { same.change += r.change; same.matches.push(r); }
    else steps.push({ id: r.id, kind: r.kind, tournament: r.tournament_id, day, x: day, change: r.change, rating: 0, matches: r.kind === 'match' ? [r] : [] });
  }
  // A player can be registered after the date of a tournament that is entered later.
  if (steps.length > 1) steps[0].day = Math.min(steps[0].day, steps[1].day);
  let rating = 0, best = -Infinity;
  for (const s of steps) {
    let running = rating;
    for (const m of s.matches) best = Math.max(best, running += m.change);
    rating += s.change; s.rating = rating; best = Math.max(best, rating);
    const day = steps.filter((o) => o.day === s.day);
    s.x = s.day + day.indexOf(s) / day.length;
  }
  return { steps, best };
}
