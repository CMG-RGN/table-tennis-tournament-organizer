import { describe, expect, it } from 'vitest';
import { computeRatings, exchange, specialRating } from '../src/lib/rating';
import { groupOptions, snakeGroup } from '../src/lib/groups';
import { placeSeeds } from '../src/lib/bracket';
import { planTours } from '../src/lib/schedule';
import { toPoints } from '../src/lib/history';
import { matches } from '../src/lib/search';
import { buildModel } from '../src/lib/model';
import type { Bundle, Match, Score, TType } from '../src/lib/types';

function bundle(n: number, type: TType, tables: number, k = 0, third = false, thirdCons = third): Bundle {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${String(i + 1).padStart(2, '0')}`, name: `O${i + 1}`, rating: 2000 - i * 10, matches: 0, wins: 0 }));
  return {
    tournament: { id: 't', name: 'T', type, tables, third_place: third, third_place_cons: thirdCons, tie_rule: 2, played_on: '2026-12-27', status: 'active', created_at: '', finished_at: null },
    players, scores: [],
    entries: players.map((p, i) => ({ tournament_id: 't', player_id: p.id, rating_seed: p.rating, group_no: type === 'groups' ? snakeGroup(i, k) : null, rating_before: null, rating_after: null })),
  };
}
const enter = (b: Bundle, m: Match, s1: number, s2: number) => {
  const s: Score = { tournament_id: 't', match_key: m.key, stage: m.stage, round: m.round, slot: m.slot, p1: m.p1!, p2: m.p2!, s1, s2, walkover: false };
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
  it('examples from the official document', () => {
    expect(specialRating([1800, 1620], [1400, 1460, 1500])).toBe(1570);
    expect(specialRating([1800, 1750, 1730], [1400, 1630, 1722])).toBe(1662);
    expect(specialRating([1800, 1610, 1438], [1400, 1410, 1420])).toBe(1528);
  });
  it('ordinary results keep the total rating', () => {
    const r = computeRatings(new Map([['a', 1500], ['b', 1480], ['c', 1400]]), [{ winner: 'a', loser: 'b' }, { winner: 'b', loser: 'c' }, { winner: 'c', loser: 'a' }]);
    expect(r.reduce((s, x) => s + x.after - x.before, 0)).toBe(0);
    expect(r.map((x) => x.after)).toEqual([1500 + 7 - 20, 1480 - 7 + 5, 1400 - 5 + 20]);
  });
  it('a player without matches is unchanged', () => expect(computeRatings(new Map([['a', 50]]), [])[0]).toMatchObject({ before: 50, after: 50, matches: 0 }));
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
  it('rounds in order, nobody on two tables at once', () => {
    for (let n = 2; n <= 30; n++) for (let t = 1; t <= 10; t++) {
      const m = buildModel(bundle(n, 'round_robin', t)), use = Math.min(t, Math.floor(n / 2));
      expect(m.total).toBe((n * (n - 1)) / 2);
      let reached = 0;
      m.grid.forEach((r) => {
        const ms = r.filter((x) => x !== null), ids = ms.flatMap((x) => [x.p1, x.p2]);
        expect(new Set(ids).size).toBe(ids.length);
        ms.forEach((x) => { expect(x.round).toBeGreaterThanOrEqual(reached); expect(x.round).toBeLessThanOrEqual(reached + ms.length); });
        reached = Math.max(...ms.map((x) => x.round));
      });
      const last = m.rounds.map((r) => Math.max(...r.map((x) => x.row!))), first = m.rounds.map((r) => Math.min(...r.map((x) => x.row!)));
      for (let i = 1; i < last.length; i++) expect(first[i]).toBeGreaterThanOrEqual(last[i - 1]);
      expect(m.grid.length, `${n} players ${t} tables`).toBeLessThanOrEqual(Math.ceil(m.total / use) + Math.ceil(m.rounds.length / 3) + 1);
    }
  });
  it('6, 7 and 9 players on 2 tables: no idle table', () => {
    for (const n of [6, 7, 9]) { const m = buildModel(bundle(n, 'round_robin', 2)); expect(m.grid.length).toBe(Math.ceil(m.total / 2)); }
  });
  it('no round goes live before the previous one has started, whatever the match lengths', () => {
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 3; n <= 14; n++) for (let t = 1; t <= 5; t++) for (let k = 0; k < 4; k++) {
      const b = bundle(n, 'round_robin', t); let m = buildModel(b);
      while (!m.allDone) {
        const live = m.matches.filter((x) => x.live); expect(live.length).toBeGreaterThan(0);
        live.forEach((x) => expect(m.matches.every((y) => y.round >= x.round || y.score || y.live)).toBe(true));
        const ids = live.flatMap((x) => [x.p1, x.p2]); expect(new Set(ids).size).toBe(ids.length);
        enter(b, live[Math.floor(rnd() * live.length)], 3, Math.floor(rnd() * 3)); m = buildModel(b);
      }
    }
  });
  it('the plan is stable', () => expect(planTours(9, 2)).toEqual(planTours(9, 2)));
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

describe('group tournament from start to finish', () => {
  for (const [third, thirdCons] of [[false, false], [true, false], [false, true], [true, true]]) it(`6-40 players, 3rd place match: main ${third}, consolation ${thirdCons}`, () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 6; n <= 40; n += 1) for (const o of groupOptions(n)) {
      const b = bundle(n, 'groups', 1 + Math.floor(rnd() * 5), o.count, third, thirdCons);
      let m = buildModel(b);
      m.groups.forEach((g) => expect(new Set(g.matches.map((x) => x.table)).size).toBe(1));
      const cells = m.matches.map((x) => `${x.row}/${x.table}`); expect(new Set(cells).size).toBe(cells.length);
      expect(m.matches.every((x) => x.table! < b.tournament.tables)).toBe(true);
      const total = m.total;
      for (let guard = 0; !m.allDone; guard++) {
        expect(guard).toBeLessThan(1000);
        const live = m.matches.filter((x) => x.live); expect(live.length).toBeGreaterThan(0);
        const pick = live[Math.floor(rnd() * live.length)], lose = Math.floor(rnd() * 3);
        rnd() < 0.5 ? enter(b, pick, 3, lose) : enter(b, pick, lose, 3);
        m = buildModel(b); expect(m.total).toBe(total);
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
  const row = (id: number, on_date: string, rating: number, kind: 'start' | 'manual' | 'tournament' = 'tournament') => ({ id, on_date, rating, kind, player_id: 'p', tournament_id: null });
  it('keeps the order of events and never runs backwards', () => {
    // Registered on the 27th, then two older tournaments were entered.
    const p = toPoints([row(1, '2026-12-27', 1200, 'start'), row(2, '2026-12-10', 1230), row(3, '2026-12-20', 1210), row(4, '2026-12-20', 1250, 'manual')]);
    expect(p.map((x) => x.rating)).toEqual([1200, 1230, 1210, 1250]);
    expect(p.map((x) => x.change)).toEqual([null, 30, -20, 40]);
    for (let i = 1; i < p.length; i++) expect(p[i].x).toBeGreaterThan(p[i - 1].x);
    expect(Math.floor(p[2].x) - Math.floor(p[0].x)).toBe(10);
  });
  it('handles one point and none', () => { expect(toPoints([row(1, '2026-01-01', 1200, 'start')])).toHaveLength(1); expect(toPoints([])).toEqual([]); });
});

it('player search ignores case and Turkish letters', () => {
  expect(matches('İpek Işık', 'ipek isik')).toBe(true); expect(matches('Ayşe Çelik', 'CELIK')).toBe(true); expect(matches('Aydin', 'aydın')).toBe(true);
  expect(matches('Oğuz Kaya', 'kaya oguz')).toBe(true); expect(matches('Mert', '')).toBe(true); expect(matches('Mert', 'emre')).toBe(false);
});
