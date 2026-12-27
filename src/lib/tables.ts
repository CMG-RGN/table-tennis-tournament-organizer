import type { Match } from './types';

/** What a knockout match needs to know about its place in the bracket. */
export interface Ko { match: Match; feeders: Match[]; priority: number }
export interface Plan { matches: Match[]; groups: Match[][]; ko: Ko[]; tables: number }

/**
 * Gives matches to tables as they become free, by replaying the matches in the order they ended.
 *
 * - Round robin: a free table takes the first match of the earliest round that still has matches
 *   waiting, as long as its players are not playing. A later round never starts before that.
 * - Groups: a group stays on one table. When it is done, the table takes the next group, larger groups first.
 * - Knockout: starts when all groups are done. A free table takes the next match whose players are known.
 *
 * After the replay it carries on with the matches still to come, assuming they end in the order they started.
 * Those get `planned`: the table is only a forecast.
 */
export function allocateTables({ matches, groups, ko, tables }: Plan, ended: Match[]): (Match | null)[][] {
  const now: (Match | null)[] = Array(tables).fill(null), owner: (number | null)[] = Array(tables).fill(null);
  const columns: Match[][] = Array.from({ length: tables }, () => []);
  const started = new Set<Match>(), done = new Set<Match>(), order: Match[] = [];
  const groupOrder = groups.map((_, i) => i).sort((a, b) => groups[b].length - groups[a].length || a - b);
  const groupMatches = groups.flat(), koOrder = [...ko].sort((a, b) => b.priority - a.priority);

  const pick = (table: number): Match | undefined => {
    if (!groups.length) {
      const waiting = matches.filter((m) => !started.has(m));
      const round = Math.min(...waiting.map((m) => m.round)), busy = new Set(now.flatMap((m) => (m ? [m.p1, m.p2] : [])));
      return waiting.find((m) => m.round === round && !busy.has(m.p1) && !busy.has(m.p2));
    }
    const next = (g: number) => groups[g].find((m) => !started.has(m));
    if (owner[table] === null || !next(owner[table])) owner[table] = groupOrder.find((g) => !owner.includes(g) && next(g)) ?? null;
    if (owner[table] !== null) return next(owner[table]);
    if (!groupMatches.every((m) => done.has(m))) return undefined;
    return koOrder.find((k) => !started.has(k.match) && k.feeders.every((f) => done.has(f)))?.match;
  };
  const fill = (planned: boolean) => {
    for (let t = 0; t < tables; t++) {
      if (now[t]) continue;
      const m = pick(t);
      if (!m) continue;
      now[t] = m; started.add(m); order.push(m); columns[t].push(m);
      m.planned = planned;
    }
  };
  const end = (m: Match) => {
    done.add(m);
    const t = now.indexOf(m);
    if (t >= 0) { now[t] = null; return; }
    // The score was entered before the match was called to a table: list it where its group plays, or on the shortest table.
    if (!started.has(m)) order.push(m);
    started.add(m);
    const g = groups.findIndex((x) => x.includes(m)), home = g >= 0 ? owner.indexOf(g) : -1;
    const to = home >= 0 ? home : columns.reduce((best, c, i) => (c.length < columns[best].length ? i : best), 0);
    columns[to].splice(columns[to].length - (now[to] ? 1 : 0), 0, m);
  };

  fill(false);
  for (const m of ended) { end(m); fill(false); }
  now.forEach((m) => { if (m) m.live = true; });
  for (let first = true; ; first = false) {
    const m = order.find((x) => started.has(x) && !done.has(x));
    if (!m) break;
    const before = order.length;
    end(m); fill(true);
    if (first && order[before]) order[before].next = true;
  }
  columns.forEach((c, table) => c.forEach((m, row) => { m.table = table; m.row = row; }));
  const rows = Math.max(0, ...columns.map((c) => c.length));
  return Array.from({ length: rows }, (_, r) => columns.map((c) => c[r] ?? null));
}
