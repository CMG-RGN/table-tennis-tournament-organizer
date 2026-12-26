import { circleRounds } from './groups';

export interface Slot { row: number; table: number }
const cache = new Map<string, Slot[][]>();

/**
 * Table plan for a round robin. Rounds are strictly in order: no match of the next round
 * is planned until every match of the current round has a table. When the last matches of
 * a round do not fill all tables, a free table takes a match from the next round whose
 * players are not playing at that moment. Result: [round][match] -> row and table.
 */
export function planTours(n: number, tables: number): Slot[][] {
  const id = `${n}/${tables}`, hit = cache.get(id);
  if (hit) return hit;
  const rounds = circleRounds(Array.from({ length: n }, (_, i) => i));
  const total = (n * (n - 1)) / 2;
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let best: Slot[][] = [], bestCost = Infinity;
  // Shuffles matches within rounds to find the plan with the fewest idle tables and back-to-back matches.
  const tries = tables >= Math.floor(n / 2) ? 1 : Math.min(200, Math.floor(60000 / total) + 1);
  for (let k = 0; k < tries; k++) {
    const todo = rounds.map((r) => {
      const o = r.map((_, i) => i);
      if (k) for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
      return o;
    });
    const plan: Slot[][] = rounds.map(() => []);
    let tour = 0, row = 0, repeats = 0, before = new Set<number>();
    while (tour < rounds.length) {
      const busy = new Set<number>();
      for (let table = 0; table < tables && tour < rounds.length;) {
        const at = todo[tour].findIndex((i) => rounds[tour][i].every((p) => !busy.has(p)));
        if (at < 0) break;
        const [i] = todo[tour].splice(at, 1);
        rounds[tour][i].forEach((p) => { busy.add(p); if (before.has(p)) repeats++; });
        plan[tour][i] = { row, table: table++ };
        if (!todo[tour].length) tour++;
      }
      before = busy; row++;
    }
    const cost = row * 10000 + repeats;
    if (cost < bestCost) { bestCost = cost; best = plan; }
  }
  cache.set(id, best);
  return best;
}
