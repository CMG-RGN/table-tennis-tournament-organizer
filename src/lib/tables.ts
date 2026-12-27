import type { Match } from './types';

/** What a knockout match needs to know about its place in the bracket. */
export interface Ko { match: Match; feeders: Match[]; priority: number }
/** groups: the rounds of each group. */
export interface Plan { matches: Match[]; groups: Match[][][]; ko: Ko[]; tables: number }

/**
 * Gives matches to tables as they become free, by replaying the matches in the order they ended.
 *
 * - Round robin: a free table takes the first match of the earliest round that still has matches
 *   waiting, as long as its players are not playing. A later round never starts before that.
 * - Groups: all groups share all tables and move forward together. A free table takes a match of the group
 *   that is furthest behind (larger groups first when level). Inside a group, rounds are played in order.
 * - Knockout: starts when all groups are done. A free table takes the next match whose players are known.
 *
 * After the replay it carries on with the matches still to come, assuming they end in the order they started.
 * Those get `planned`: the table is only a forecast.
 */
export function allocateTables({ matches, groups, ko, tables }: Plan, ended: Match[]): (Match | null)[][] {
  const now: (Match | null)[] = Array(tables).fill(null);
  const columns: Match[][] = Array.from({ length: tables }, () => []);
  const started = new Set<Match>(), done = new Set<Match>(), order: Match[] = [];
  const groupMatches = groups.flat(2), koOrder = [...ko].sort((a, b) => b.priority - a.priority);

  const pick = (): Match | undefined => {
    const busy = new Set(now.flatMap((m) => (m ? [m.p1, m.p2] : [])));
    const free = (m: Match) => !started.has(m) && !busy.has(m.p1) && !busy.has(m.p2);
    if (!groups.length) {
      const round = Math.min(...matches.filter((m) => !started.has(m)).map((m) => m.round));
      return matches.find((m) => m.round === round && free(m));
    }
    const behind = groups.map((rounds) => ({ rounds, size: rounds.flat().length, share: rounds.flat().filter((m) => started.has(m)).length / rounds.flat().length }))
      .sort((a, b) => a.share - b.share || b.size - a.size);
    for (const { rounds } of behind) {
      const m = rounds.find((r) => r.some((x) => !started.has(x)))?.find(free);
      if (m) return m;
    }
    if (!groupMatches.every((m) => done.has(m))) return undefined;
    return koOrder.find((k) => !started.has(k.match) && k.feeders.every((f) => done.has(f)))?.match;
  };
  const fill = (planned: boolean) => {
    for (let t = 0; t < tables; t++) {
      if (now[t]) continue;
      const m = pick();
      if (!m) continue;
      now[t] = m; started.add(m); order.push(m); columns[t].push(m);
      m.planned = planned;
    }
  };
  const end = (m: Match) => {
    done.add(m);
    const t = now.indexOf(m);
    if (t >= 0) { now[t] = null; return; }
    // The score was entered before the match was called to a table: list it on the shortest table.
    order.push(m);
    started.add(m);
    m.planned = false;
    const to = columns.reduce((best, c, i) => (c.length < columns[best].length ? i : best), 0);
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
