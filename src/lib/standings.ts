import type { Id, Match, Row, Tie } from './types';

/** Herkeste aynı çıkan kura: turnuva ve oyuncu kimliğinden sabit bir sayı. */
function lot(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** ids: puan sırasına göre (1. seribaşı önce). Galibiyet 2, mağlubiyet 1 puan. */
export function standings(ids: Id[], matches: Match[], tournamentId: Id, rule = 2): { rows: Row[]; ties: Tie[] } {
  const done = matches.filter((m) => m.score && m.p1 && m.p2);
  const stats = (id: Id, among?: Set<Id>) => {
    let played = 0, won = 0, setW = 0, setL = 0;
    for (const m of done) {
      if (m.p1 !== id && m.p2 !== id) continue;
      if (among && !(among.has(m.p1!) && among.has(m.p2!))) continue;
      const [a, b] = m.p1 === id ? [m.score!.s1, m.score!.s2] : [m.score!.s2, m.score!.s1];
      played++; setW += a; setL += b; if (a > b) won++;
    }
    return { played, won, setW, setL };
  };
  const all = new Map(ids.map((id) => [id, stats(id)]));
  const points = (id: Id) => all.get(id)!.played + all.get(id)!.won;
  const complete = done.length === (ids.length * (ids.length - 1)) / 2;
  const ties: Tie[] = [];

  const split = (list: Id[], key: (id: Id) => number): Id[][] => {
    const by = new Map<number, Id[]>();
    list.forEach((id) => by.set(key(id), [...(by.get(key(id)) ?? []), id]));
    return [...by].sort((a, b) => b[0] - a[0]).map(([, v]) => v);
  };
  const last = (list: Id[], tie: Tie): Id[] =>
    split(list, (id) => all.get(id)!.setW - all.get(id)!.setL).flatMap((g) => {
      if (g.length === 1 || !complete) return g;
      tie.draw = true;
      return [...g].sort((a, b) => lot(tournamentId + a) - lot(tournamentId + b));
    });
  const resolve = (list: Id[], tie: Tie): Id[] => {
    if (list.length === 1) return list;
    if (list.length === 2) {
      const m = done.find((x) => list.includes(x.p1!) && list.includes(x.p2!));
      return m ? [m.winner!, m.loser!] : last(list, tie);
    }
    const s = new Set(list);
    // Kendi aralarındaki maçlarda kazanılan set − kaybedilen set (1. kural: yalnızca kazanılan set).
    const average = (id: Id) => { const x = stats(id, s); return x.setW - x.setL; };
    let parts = split(list, rule === 1 ? (id) => stats(id, s).setW : average);
    if (parts.length === 1 && rule === 1) parts = split(list, average);
    if (parts.length === 1) return last(list, tie);
    return parts.flatMap((p) => resolve(p, tie));
  };

  const order = split(ids, points).flatMap((g) => {
    if (g.length === 1) return g;
    const s = new Set(g);
    const tie: Tie = { ids: g, sets: Object.fromEntries(g.map((id) => [id, { won: stats(id, s).setW, lost: stats(id, s).setL }])), draw: false };
    tie.ids = resolve(g, tie);
    if (complete) ties.push(tie);
    return tie.ids;
  });
  const rows = order.map((id) => {
    const x = all.get(id)!;
    return { id, played: x.played, won: x.won, lost: x.played - x.won, setW: x.setW, setL: x.setL, points: points(id) };
  });
  return { rows, ties };
}
