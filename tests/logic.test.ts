import { describe, expect, it } from 'vitest';
import { exchange, lossFor } from '../src/lib/rating';
import { circleRounds, groupOptions, snakeGroup } from '../src/lib/groups';
import { placeSeeds } from '../src/lib/bracket';
import { foldHistory, toSteps } from '../src/lib/history';
import { matches } from '../src/lib/search';
import { buildModel, type Model } from '../src/lib/model';
import type { Bundle, Match, RatingChange, Score, TType } from '../src/lib/types';

function bundle(n: number, type: TType, tables: number, k = 0, third = false, thirdCons = third): Bundle {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${String(i + 1).padStart(2, '0')}`, name: `O${i + 1}`, rating: 2000 - i * 10, matches: 0, wins: 0 }));
  return {
    tournament: { id: 't', name: 'T', type, tables, third_place: third, third_place_cons: thirdCons, tie_rule: 2, played_on: '2026-12-27', rated: true, ended_early: false, status: 'active', created_at: '', finished_at: null },
    players, scores: [], ratings: [],
    entries: players.map((p, i) => ({ tournament_id: 't', player_id: p.id, rating_seed: p.rating, group_no: type === 'groups' ? snakeGroup(i, k) : null })),
  };
}
let clock = Date.parse('2026-12-27T10:00:00Z');
const enter = (b: Bundle, m: Match, s1: number, s2: number) => {
  const s: Score = { tournament_id: 't', match_key: m.key, stage: m.stage, round: m.round, slot: m.slot, p1: m.p1!, p2: m.p2!, s1, s2, walkover: false, created_at: b.scores.find((x) => x.match_key === m.key)?.created_at ?? new Date(clock += 1000).toISOString() };
  b.scores = [...b.scores.filter((x) => x.match_key !== m.key), s];
};
const setRes = (b: Bundle, x: string, y: string, a: number, c: number) => {
  const m = buildModel(b).matches.find((q) => [q.p1, q.p2].includes(x) && [q.p1, q.p2].includes(y))!;
  m.p1 === x ? enter(b, m, a, c) : enter(b, m, c, a);
};

describe('USATT rating', () => {
  it('exchange chart', () => {
    expect(exchange(1500, 1500)).toBe(8); expect(exchange(1600, 1500)).toBe(4);
    expect(exchange(1500, 1600)).toBe(20); expect(exchange(1900, 1500)).toBe(0); expect(exchange(1500, 1738)).toBe(50);
    expect([exchange(1512, 1500), exchange(1513, 1500)]).toEqual([8, 7]);
  });
  it('very low ratings lose at most 3', () => { expect(lossFor(99, 50)).toBe(3); expect(lossFor(100, 50)).toBe(50); expect(lossFor(99, 2)).toBe(2); });
});

describe('groups', () => {
  it('snake order from the requested example', () => {
    const g: number[][] = [[], [], [], []];
    for (let i = 0; i < 16; i++) g[snakeGroup(i, 4)].push(i + 1);
    expect(g).toEqual([[1, 8, 9, 16], [2, 7, 10, 15], [3, 6, 11, 14], [4, 5, 12, 13]]);
  });
  it('groups always have 3-5 players, for 6-100 players', () => {
    for (let n = 6; n <= 100; n++) {
      const o = groupOptions(n); expect(o.length).toBeGreaterThan(0);
      o.forEach((x) => { expect(Math.min(...x.sizes)).toBeGreaterThanOrEqual(3); expect(Math.max(...x.sizes)).toBeLessThanOrEqual(5); });
    }
  });
});

describe('bracket seeding', () => {
  for (let k = 2; k <= 20; k++) it(`${k} groups`, () => {
    const s = placeSeeds(Array(k).fill(4), [1, 2]), half = s.length / 2;
    for (let g = 0; g < k; g++) {
      const [a, b] = [1, 2].map((p) => s.findIndex((x) => x?.group === g && x.place === p));
      expect(a < half).not.toBe(b < half); // can only meet in the final
    }
    for (let i = 0; i < s.length; i += 2) expect(s[i] || s[i + 1]).toBeTruthy();
    const byes = s.filter((x, i) => x && !s[i ^ 1]);
    if (byes.length <= k) expect(byes.every((x) => x!.place === 1)).toBe(true);
    if (byes.length === 0) for (let i = 0; i < s.length; i += 2) expect([s[i]!.place, s[i + 1]!.place].sort()).toEqual([1, 2]);
  });
  it('consolation: same group never meets in the first round', () => {
    for (let n = 9; n <= 60; n++) for (const o of groupOptions(n)) {
      if (o.count < 3) continue;
      const s = placeSeeds(o.sizes, [3, 4, 5]);
      for (let i = 0; i < s.length; i += 2) if (s[i] && s[i + 1]) expect(s[i]!.group, `${n}/${o.count}`).not.toBe(s[i + 1]!.group);
    }
  });
});

describe('round robin', () => {
  const checkPlan = (b: Bundle) => {
    const m = buildModel(b), T = b.tournament.tables;
    expect(m.grid.flat().filter(Boolean).length).toBe(m.total);
    const live = m.matches.filter((x) => x.live), ids = live.flatMap((x) => [x.p1, x.p2]);
    expect(new Set(ids).size).toBe(ids.length); expect(live.length).toBeLessThanOrEqual(T);
    if (!m.allDone) expect(live.length).toBeGreaterThan(0);
    live.forEach((x) => expect(m.matches.every((y) => y.round >= x.round || y.score || y.live), 'an earlier round was skipped').toBe(true));
    if (live.length < T) { // an idle table is only allowed when nothing in the earliest waiting round can start
      const waiting = m.matches.filter((x) => !x.score && !x.live), round = Math.min(...waiting.map((x) => x.round));
      waiting.filter((x) => x.round === round).forEach((x) => expect(ids.includes(x.p1) || ids.includes(x.p2)).toBe(true));
    }
    return m;
  };
  it('first plan: every match once, rounds in order', () => {
    for (let n = 2; n <= 30; n++) for (let t = 1; t <= 10; t++) { const m = checkPlan(bundle(n, 'round_robin', t)); expect(m.total).toBe((n * (n - 1)) / 2); }
  });
  it('dynamic tables: whichever table ends first takes the next match of the round', () => {
    const b = bundle(8, 'round_robin', 2); let m = buildModel(b);
    const [a, c] = m.live as Match[]; expect([a.table, c.table]).toEqual([0, 1]); expect(m.matches.find((x) => x.next)).toBeTruthy();
    const third = m.matches[2], fourth = m.matches[3];
    enter(b, c, 3, 0); m = buildModel(b); expect(m.live.map((x) => x!.key)).toEqual([a.key, third.key]); // table 2 was faster
    enter(b, third, 3, 0); m = buildModel(b); expect(m.live.map((x) => x!.key)).toEqual([a.key, fourth.key]); // and again, while table 1 is still playing
    expect(m.matches.find((x) => x.key === third.key)!.table).toBe(1);
  });
  it('a score entered before the match was called counts as played', () => {
    const b = bundle(6, 'round_robin', 1), early = buildModel(b).matches.find((x) => x.planned)!; enter(b, early, 3, 0);
    const x = buildModel(b).matches.find((q) => q.key === early.key)!; expect([x.planned, x.live, x.table]).toEqual([false, false, 0]);
  });
  it('random match lengths and random edits keep every rule', () => {
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 3; n <= 14; n++) for (let t = 1; t <= 5; t++) for (let k = 0; k < 3; k++) {
      const b = bundle(n, 'round_robin', t); let m = checkPlan(b);
      for (let guard = 0; !m.allDone; guard++) {
        expect(guard).toBeLessThan(2000);
        const live = m.matches.filter((x) => x.live), scored = m.matches.filter((x) => x.score), r = rnd();
        const before = new Map(live.map((x) => [x.key, x.table]));
        if (r < 0.05 && scored.length) b.scores = b.scores.filter((s) => s.match_key !== scored[Math.floor(rnd() * scored.length)].key);
        else if (r < 0.1) { const open = m.matches.filter((x) => !x.score); enter(b, open[Math.floor(rnd() * open.length)], 3, 1); }
        else { const x = live[Math.floor(rnd() * live.length)]; before.delete(x.key); enter(b, x, 3, Math.floor(rnd() * 3)); }
        m = checkPlan(b);
        if (r >= 0.1) before.forEach((table, key) => { const x = m.matches.find((q) => q.key === key)!; expect([x.live, x.table], 'a running match never moves').toEqual([true, table]); });
      }
    }
  });
  it('3-way tie: set difference between the tied players', () => {
    // a: 3-2, 2-3 → 5-5 = 0 | c: 2-3, 3-0 → 5-3 = +2 | d: 3-2, 0-3 → 3-5 = −2. By sets won alone, a and c would be level.
    const b = bundle(4, 'round_robin', 1), [a, c, d, e] = b.players.map((p) => p.id);
    ([[a, c, 3, 2], [c, d, 3, 0], [d, a, 3, 2], [a, e, 3, 0], [c, e, 3, 0], [d, e, 3, 0]] as [string, string, number, number][]).forEach((r) => setRes(b, ...r));
    const x = buildModel(b);
    expect(x.rows.map((r) => r.id)).toEqual([c, a, d, e]);
    expect(x.ties[0].sets).toEqual({ [a]: { won: 5, lost: 5 }, [c]: { won: 5, lost: 3 }, [d]: { won: 3, lost: 5 } });
    b.tournament.tie_rule = 1; expect(buildModel(b).rows.map((r) => r.id)).toEqual([a, c, d, e]); // old rule: level at 5, and a beat c
  });
  it('random rankings match an independent calculation', () => {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let big = 0;
    for (let k = 0; k < 600; k++) {
      const n = 3 + Math.floor(rnd() * 5), b = bundle(n, 'round_robin', 2), ids = b.players.map((p) => p.id);
      const res = new Map<string, [number, number]>();
      ids.forEach((x, i) => ids.slice(i + 1).forEach((y) => { const l = Math.floor(rnd() * 3), s: [number, number] = rnd() < 0.5 ? [3, l] : [l, 3]; res.set(x + y, s); res.set(y + x, [s[1], s[0]]); setRes(b, x, y, ...s); }));
      const x = buildModel(b), pts = (i: string) => ids.filter((j) => j !== i).reduce((a, j) => a + (res.get(i + j)![0] === 3 ? 2 : 1), 0);
      const avg = (i: string, g: string[]) => g.filter((j) => j !== i).reduce((a, j) => a + res.get(i + j)![0] - res.get(i + j)![1], 0);
      const check = (o: string[]) => { // o: in order, level on points
        if (o.length < 2) return;
        if (o.length === 2) return void expect(res.get(o[0] + o[1])![0]).toBe(3);
        const v = o.map((i) => avg(i, o));
        for (let i = 1; i < v.length; i++) expect(v[i - 1]).toBeGreaterThanOrEqual(v[i]);
        if (new Set(v).size === 1) return void o.map((i) => avg(i, ids)).reduce((p, q) => { expect(p).toBeGreaterThanOrEqual(q); return q; });
        [...new Set(v)].forEach((d) => check(o.filter((_, i) => v[i] === d)));
      };
      const o = x.rows.map((r) => r.id); x.rows.forEach((r, i) => { expect(r.points).toBe(pts(r.id)); if (i) expect(x.rows[i - 1].points).toBeGreaterThanOrEqual(r.points); });
      [...new Set(o.map(pts))].forEach((p) => { const g = o.filter((i) => pts(i) === p); if (g.length > 2) big++; check(g); });
    }
    expect(big).toBeGreaterThan(150);
  });
  it('2-way tie: their own match', () => {
    const b = bundle(4, 'round_robin', 1), [a, c, d, e] = b.players.map((p) => p.id);
    ([[a, c, 2, 3], [a, d, 3, 0], [a, e, 3, 0], [c, d, 3, 2], [c, e, 0, 3], [d, e, 3, 2]] as [string, string, number, number][]).forEach((r) => setRes(b, ...r));
    expect(buildModel(b).rows.map((r) => r.id)).toEqual([c, a, d, e]); // c beat a, d beat e
  });
  it('a full 3-way tie uses the same draw for everyone', () => {
    const b = bundle(3, 'round_robin', 1), [a, c, d] = b.players.map((p) => p.id);
    setRes(b, a, c, 3, 1); setRes(b, c, d, 3, 1); setRes(b, d, a, 3, 1);
    const x = buildModel(b); expect(x.ties[0].draw).toBe(true);
    expect(buildModel({ ...b, entries: [...b.entries].reverse() }).rows).toEqual(x.rows);
  });
});

/** Group stage: players are never on two tables, rounds stay in order, and a table is idle only if no group can fill it. */
function checkGroups(m: Model, tables: number) {
  const live = m.matches.filter((x) => x.live), busy = live.flatMap((x) => [x.p1, x.p2]);
  expect(new Set(busy).size).toBe(busy.length);
  if (m.groups.every((g) => g.done)) return;
  for (const g of m.groups) {
    const rounds = circleRounds(g.ids).map((r) => r.map(([a, c]) => g.matches.find((x) => [x.p1, x.p2].includes(a) && [x.p1, x.p2].includes(c))!));
    const open = rounds.findIndex((r) => r.some((x) => !x.score && !x.live));
    if (open < 0) continue;
    rounds.slice(open + 1).flat().forEach((x) => expect(!!x.score || x.live, 'a later round started first').toBe(false));
    if (live.length < tables) rounds[open].filter((x) => !x.score && !x.live).forEach((x) => expect(busy.includes(x.p1) || busy.includes(x.p2), 'a table is idle for no reason').toBe(true));
  }
}

describe('who skips a round', () => {
  /** Plays the groups so that `wins` lists the group winners; everyone else finishes in rating order. */
  const play = (k: number, n: number, wins: string[] = []) => {
    const b = bundle(n, 'groups', 2, k), strong = (id: string) => (wins.includes(id) ? -1 : Number(id.slice(1)));
    buildModel(b).groups.forEach((g) => g.matches.forEach((m) => (strong(m.p1!) < strong(m.p2!) ? enter(b, m, 3, 0) : enter(b, m, 0, 3)))); return b;
  };
  const skips = (m: Model, v: 'main' | 'cons' = 'main') => m[v]!.rounds[0].filter((x) => x.bye).map((x) => x.p1).sort();
  // 3 groups of 4: A = 1, 6, 7, 12 | B = 2, 5, 8, 11 | C = 3, 4, 9, 10. Two of the three group winners skip the quarter final.
  it('favourites who won their group, highest rating first', () => expect(skips(buildModel(play(3, 12)))).toEqual(['p01', 'p02']));
  it('a favourite who did not win the group loses the right', () => {
    expect(skips(buildModel(play(3, 12, ['p06'])))).toEqual(['p02', 'p03']);
    expect(skips(buildModel(play(3, 12, ['p04', 'p05'])))).toEqual(['p01', 'p04']); // one place left: the higher rated winner
    expect(skips(buildModel(play(3, 12, ['p04', 'p07'])))).toEqual(['p02', 'p04']);
  });
  it('winning as an outsider comes after a lower rated favourite who won', () => {
    const b = play(3, 12, ['p05', 'p06']); // C was won by its favourite p03, the others by outsiders
    b.entries.find((e) => e.player_id === 'p03')!.rating_seed = 1945; b.entries.filter((e) => ['p04', 'p09', 'p10'].includes(e.player_id)).forEach((e, i) => { e.rating_seed = 1700 - i; });
    expect(skips(buildModel(b))).toEqual(['p03', 'p05']);
  });
  it('equal ratings: both count as the favourite', () => {
    const b = play(3, 12, ['p06']); b.entries.find((e) => e.player_id === 'p06')!.rating_seed = 2000;
    expect(skips(buildModel(b))).toEqual(['p02', 'p06']);
  });
  it('later rating changes do not move the bracket, and the names are open until the groups end', () => {
    const b = play(3, 12), before = skips(buildModel(b)); b.players.forEach((p) => { p.rating = 1000 + Math.round(p.rating * 7) % 900; }); expect(skips(buildModel(b))).toEqual(before);
    b.scores.pop(); const x = buildModel(b).main!.rounds[0].find((q) => q.bye)!; expect([x.p1, x.l1]).toEqual([null, 'Grup birincisi']);
  });
  it('a bracket started under the old rule keeps its pairings', () => {
    const b = play(3, 12), old = placeSeeds([4, 4, 4], [1, 2]), rows = buildModel(b).groups.map((g) => g.rows), id = (i: number) => rows[old[i]!.group][old[i]!.place - 1].id;
    const wasBye = old.flatMap((s, i) => (s && !old[i ^ 1] ? [id(i)] : [])).sort(); expect(skips(buildModel(b))).not.toEqual(wasBye);
    const i = [0, 2, 4, 6].find((x) => old[x] && old[x + 1])!; b.scores.push({ tournament_id: 't', match_key: `main:0:${i / 2}`, stage: 'main', round: 0, slot: i / 2, p1: id(i), p2: id(i + 1), s1: 3, s2: 1, walkover: false, created_at: new Date(clock += 1000).toISOString() });
    const m = buildModel(b); expect(skips(m)).toEqual(wasBye); expect(m.played).toBe(b.scores.length);
    for (;;) { const x = buildModel(b).matches.find((q) => !q.score && q.p1 && q.p2); if (!x) break; enter(b, x, 3, 2); expect(skips(buildModel(b))).toEqual(wasBye); }
    expect(buildModel(b).allDone).toBe(true); expect(buildModel(b).played).toBe(b.scores.length);
  });
  it('every size: group-mates only meet in the final, nobody is left out, no first round rematch', () => {
    let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 6; n <= 32; n++) for (const o of groupOptions(n)) {
      const m = buildModel(play(o.count, n, Array.from({ length: n }, (_, i) => `p${String(i + 1).padStart(2, '0')}`).filter(() => rnd() < 0.3))), first = m.main!.rounds[0], half = first.length / 2;
      const where = new Map(first.flatMap((x, i) => [x.p1, x.p2].filter(Boolean).map((p) => [p, i < half]))); expect(where.size).toBe(2 * o.count);
      m.groups.forEach((g) => expect(where.get(g.rows[0].id)).not.toBe(where.get(g.rows[1].id)));
      const groupOf = new Map(m.groups.flatMap((g) => g.ids.map((id) => [id, g.no])));
      m.cons?.rounds[0].filter((x) => !x.bye).forEach((x) => { if (o.count > 2) expect(groupOf.get(x.p1!)).not.toBe(groupOf.get(x.p2!)); });
      const winners = m.groups.map((g) => g.rows[0].id), skip = skips(m); expect(skip.length).toBe(first.length * 2 - 2 * o.count);
      if (skip.length >= o.count) expect(winners.every((w) => skip.includes(w))).toBe(true); else expect(skip.every((p) => winners.includes(p!))).toBe(true);
    }
  });
});

describe('group tournament from start to finish', () => {
  it('groups share the tables and move forward together', () => {
    const b = bundle(12, 'groups', 2, 3); let m = buildModel(b); const calls: number[] = [], queue: string[] = [];
    while (!m.groups.every((g) => g.done)) {
      const counts = m.groups.map((g) => g.matches.filter((x) => x.score || x.live).length);
      expect(Math.max(...counts) - Math.min(...counts), 'no group runs ahead').toBeLessThanOrEqual(2);
      m.matches.filter((q) => q.live && !queue.includes(q.key)).forEach((q) => queue.push(q.key));
      const key = queue.shift(), x = m.matches.find((q) => q.key === key)!; calls.push(x.round); enter(b, x, 3, 0); m = buildModel(b);
    }
    expect(new Set(calls.slice(0, 3)).size, 'every group starts right away').toBe(3);
    const used = m.grid.flat().filter((x) => x?.stage === 'group'); expect(used).toHaveLength(18);
    expect(new Set(m.groups[0].matches.map((x) => x.table)).size, 'a group is not tied to a table').toBe(2);
    const load = [0, 1].map((t) => used.filter((x) => x!.table === t).length); expect(load[0] + load[1]).toBe(18);
  });
  it('the forecast spreads the group matches evenly over the tables', () => {
    for (const [n, k, t] of [[12, 3, 2], [16, 4, 3], [20, 5, 4], [14, 4, 3]]) {
      const m = buildModel(bundle(n, 'groups', t, k)), load = Array.from({ length: t }, (_, i) => m.matches.filter((x) => x.stage === 'group' && x.table === i).length);
      expect(Math.max(...load) - Math.min(...load), `${n} players ${load}`).toBeLessThanOrEqual(1);
    }
  });
  for (const [third, thirdCons] of [[false, false], [true, false], [false, true], [true, true]]) it(`6-32 players, 3rd place match: main ${third}, consolation ${thirdCons}`, () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const n of [6, 7, 8, 9, 10, 11, 13, 14, 16, 19, 23, 32]) for (const o of groupOptions(n)) {
      const b = bundle(n, 'groups', 1 + Math.floor(rnd() * 5), o.count, third, thirdCons);
      let m = buildModel(b);
      checkGroups(m, b.tournament.tables);
      const cells = m.matches.map((x) => `${x.row}/${x.table}`); expect(new Set(cells).size).toBe(cells.length);
      expect(m.matches.every((x) => x.table! < b.tournament.tables)).toBe(true);
      const total = m.total;
      for (let guard = 0; !m.allDone; guard++) {
        expect(guard).toBeLessThan(1000);
        const live = m.matches.filter((x) => x.live); expect(live.length).toBeGreaterThan(0);
        const pick = live[Math.floor(rnd() * live.length)], lose = Math.floor(rnd() * 3);
        rnd() < 0.5 ? enter(b, pick, 3, lose) : enter(b, pick, lose, 3);
        const others = live.filter((x) => x !== pick); m = buildModel(b); expect(m.total).toBe(total); checkGroups(m, b.tournament.tables);
        others.forEach((o) => { const x = m.matches.find((q) => q.key === o.key)!; expect([x.live, x.table]).toEqual([true, o.table]); });
        if (!m.groups.every((g) => g.done)) expect(m.matches.some((x) => x.live && x.stage !== 'group')).toBe(false);
      }
      const r1 = m.main!.ranking!, r2 = m.cons!.ranking!;
      expect(r1.length).toBe(2 * o.count); expect(r1.length + r2.length).toBe(n);
      expect(new Set([...r1, ...r2].map((x) => x.id)).size).toBe(n);
      for (const [r, br] of [[r1, m.main!], [r2, m.cons!]] as const) {
        expect(!!br.third).toBe((br === m.main ? third : thirdCons) && r.length >= 4);
        if (br.third) expect([r[2].id, r[3].id]).toEqual([br.third.winner, br.third.loser]);
        else if (r.length >= 4) { expect(r[2].lostTo).toBe(r[0].id); expect(r[3].lostTo).toBe(r[1].id); }
      }
      expect(m.groups.every((g) => g.matches.every((x) => x.locked))).toBe(true);
      expect(m.main!.rounds.at(-1)![0].locked).toBeNull();
    }
  });
  it('invalid groups cannot be played', () => {
    const b = bundle(7, 'groups', 2, 2); b.entries = b.entries.filter((e) => e.player_id !== 'p01' && e.player_id !== 'p04');
    const m = buildModel(b); expect(m.problem).toContain('3–5'); expect(m.matches.some((x) => x.live)).toBe(false);
  });
});

describe('rating history', () => {
  const row = (id: number, on_date: string, change: number, kind: 'start' | 'manual' | 'match' = 'match', tournament_id: string | null = null) => ({ id, on_date, change, kind, player_id: 'p', tournament_id, match_key: null, opponent_id: null, won: change > 0 });
  it('adds up in date order, whatever the order of entry', () => {
    // Registered on the 27th; the tournament of the 20th was entered before the one of the 10th.
    const { steps, best } = toSteps([row(1, '2026-12-27', 1200, 'start'), row(2, '2026-12-20', 8, 'match', 'b'), row(3, '2026-12-20', -20, 'match', 'b'), row(4, '2026-12-10', 30, 'match', 'a'), row(5, '2026-12-20', 50, 'manual')]);
    expect(steps.map((s) => s.rating)).toEqual([1200, 1230, 1218, 1268]); expect(steps[2].matches).toHaveLength(2); expect(best).toBe(1268);
    for (let i = 1; i < steps.length; i++) expect(steps[i].x).toBeGreaterThan(steps[i - 1].x);
  });
  it('remembers the best rating inside a tournament', () => { expect(toSteps([row(1, '2026-01-01', 1200, 'start'), row(2, '2026-01-02', 50, 'match', 'a'), row(3, '2026-01-02', -45, 'match', 'a')]).best).toBe(1250); });
  it('handles one change and none', () => { expect(toSteps([row(1, '2026-01-01', 1200, 'start')]).steps).toHaveLength(1); expect(toSteps([]).steps).toEqual([]); });
});

it('player search ignores case and Turkish letters', () => {
  expect(matches('İpek Işık', 'ipek isik')).toBe(true); expect(matches('Ayşe Çelik', 'CELIK')).toBe(true); expect(matches('Aydin', 'aydın')).toBe(true);
  expect(matches('Oğuz Kaya', 'kaya oguz')).toBe(true); expect(matches('Mert', '')).toBe(true); expect(matches('Mert', 'emre')).toBe(false);
});

describe('ending early', () => {
  const end = (b: Bundle) => { Object.assign(b.tournament, { status: 'finished', ended_early: true }); return buildModel(b); };
  it('group stage: no bracket ranking, unplayed matches are on no table', () => {
    const b = bundle(8, 'groups', 2, 2); buildModel(b).matches.filter((m) => m.live).forEach((m) => enter(b, m, 3, 0));
    const m = end(b);
    expect([m.played, m.allDone, m.main!.ranking, m.cons!.ranking]).toEqual([2, false, null, null]);
    expect(m.grid).toHaveLength(1); expect(m.grid.flat().every((x) => x?.score)).toBe(true); expect(m.live).toEqual([null, null]);
  });
  it('a missing 3rd place match does not hide the ranking of a played final', () => {
    const b = bundle(8, 'groups', 2, 2, true);
    for (;;) { const m = buildModel(b).matches.find((x) => !x.score && x.p1 && x.p2 && x.round !== 90); if (!m) break; enter(b, m, 3, 1); }
    expect(buildModel(b).main!.ranking).toBeNull();
    const m = end(b); expect(m.main!.ranking!.map((r) => r.rank)).toEqual([1, 2, 3, 4]); expect(m.main!.ranking![2].lostTo).toBe(m.main!.ranking![0].id);
  });
});

describe('deleting history', () => {
  const row = (id: number, kind: RatingChange['kind'], change: number, on_date: string, tournament_id: string | null = null): RatingChange =>
    ({ id, player_id: 'p', tournament_id, kind, change, on_date, match_key: kind === 'match' ? `k${id}` : null, opponent_id: null, won: kind === 'match' ? change > 0 : null });
  const all = [row(1, 'start', 1200, '2026-01-01'), row(2, 'match', 8, '2026-02-01', 'a'), row(3, 'match', -5, '2026-02-01', 'open'), row(4, 'manual', 100, '2026-03-01'), row(5, 'match', 20, '2026-04-01', 'b')];
  it('keeps the rating, moves the start, leaves open tournaments alone', () => {
    const r = foldHistory(all, '2026-03-02', '2026-12-27', (t) => t === 'a');
    expect(r.gone.map((x) => x.id)).toEqual([2, 4]); expect(r.kept[0]).toMatchObject({ kind: 'start', change: 1308, on_date: '2026-03-02' }); expect(r.start).toBe(1308);
    expect(toSteps(r.kept).steps.at(-1)!.rating).toBe(toSteps(all).steps.at(-1)!.rating);
  });
  it('the chosen day itself stays, and the start is never in the future', () => {
    expect(foldHistory(all, '2026-03-01', '2026-12-27', () => false).gone).toEqual([]);
    expect(foldHistory(all, '2026-12-28', '2026-12-27', () => true).kept).toEqual([{ ...all[0], change: 1323, on_date: '2026-12-27' }]);
  });
});
