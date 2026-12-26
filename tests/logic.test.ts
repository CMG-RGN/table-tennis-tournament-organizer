import { describe, expect, it } from 'vitest';
import { computeRatings, exchange, specialRating } from '../src/lib/rating';
import { groupOptions, snakeGroup } from '../src/lib/groups';
import { placeSeeds } from '../src/lib/bracket';
import { buildModel } from '../src/lib/model';
import type { Bundle, Match, Score, TType } from '../src/lib/types';

function bundle(n: number, type: TType, tables: number, k = 0, third = false): Bundle {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${String(i + 1).padStart(2, '0')}`, name: `O${i + 1}`, rating: 2000 - i * 10, matches: 0, wins: 0 }));
  return {
    tournament: { id: 't', name: 'T', type, tables, third_place: third, status: 'aktif', created_at: '', finished_at: null },
    players, scores: [],
    entries: players.map((p, i) => ({ tournament_id: 't', player_id: p.id, rating_seed: p.rating, group_no: type === 'grup' ? snakeGroup(i, k) : null, rating_before: null, rating_after: null })),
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

describe('USATT puanı', () => {
  it('tablo', () => {
    expect(exchange(1500, 1500)).toBe(8); expect(exchange(1600, 1500)).toBe(4);
    expect(exchange(1500, 1600)).toBe(20); expect(exchange(1900, 1500)).toBe(0); expect(exchange(1500, 1738)).toBe(50);
    expect([exchange(1512, 1500), exchange(1513, 1500)]).toEqual([8, 7]);
  });
  it('resmî belgedeki örnekler', () => {
    expect(specialRating([1800, 1620], [1400, 1460, 1500])).toBe(1570);
    expect(specialRating([1800, 1750, 1730], [1400, 1630, 1722])).toBe(1662);
    expect(specialRating([1800, 1610, 1438], [1400, 1410, 1420])).toBe(1528);
  });
  it('sıradan sonuçta toplam puan korunur', () => {
    const r = computeRatings(new Map([['a', 1500], ['b', 1480], ['c', 1400]]), [{ winner: 'a', loser: 'b' }, { winner: 'b', loser: 'c' }, { winner: 'c', loser: 'a' }]);
    expect(r.reduce((s, x) => s + x.after - x.before, 0)).toBe(0);
    expect(r.map((x) => x.after)).toEqual([1500 + 7 - 20, 1480 - 7 + 5, 1400 - 5 + 20]);
  });
  it('maçı olmayan etkilenmez', () => expect(computeRatings(new Map([['a', 50]]), [])[0]).toMatchObject({ before: 50, after: 50, matches: 0 }));
});

describe('gruplar', () => {
  it('resimdeki S düzeni', () => {
    const g: number[][] = [[], [], [], []];
    for (let i = 0; i < 16; i++) g[snakeGroup(i, 4)].push(i + 1);
    expect(g).toEqual([[1, 8, 9, 16], [2, 7, 10, 15], [3, 6, 11, 14], [4, 5, 12, 13]]);
  });
  it('6-100 oyuncu için gruplar hep 3-5 kişi', () => {
    for (let n = 6; n <= 100; n++) {
      const o = groupOptions(n); expect(o.length).toBeGreaterThan(0);
      o.forEach((x) => { expect(Math.min(...x.sizes)).toBeGreaterThanOrEqual(3); expect(Math.max(...x.sizes)).toBeLessThanOrEqual(5); });
    }
  });
});

describe('eleme yerleşimi', () => {
  for (let k = 2; k <= 20; k++) it(`${k} grup`, () => {
    const s = placeSeeds(Array(k).fill(4), [1, 2]), half = s.length / 2;
    for (let g = 0; g < k; g++) {
      const [a, b] = [1, 2].map((p) => s.findIndex((x) => x?.group === g && x.place === p));
      expect(a < half).not.toBe(b < half); // yalnızca finalde karşılaşabilirler
    }
    for (let i = 0; i < s.length; i += 2) expect(s[i] || s[i + 1]).toBeTruthy();
    const byes = s.filter((x, i) => x && !s[i ^ 1]);
    if (byes.length <= k) expect(byes.every((x) => x!.place === 1)).toBe(true);
    if (byes.length === 0) for (let i = 0; i < s.length; i += 2) expect([s[i]!.place, s[i + 1]!.place].sort()).toEqual([1, 2]);
  });
  it('tesellide aynı grup ilk turda karşılaşmaz', () => {
    for (let n = 9; n <= 60; n++) for (const o of groupOptions(n)) {
      if (o.count < 3) continue;
      const s = placeSeeds(o.sizes, [3, 4, 5]);
      for (let i = 0; i < s.length; i += 2) if (s[i] && s[i + 1]) expect(s[i]!.group, `${n}/${o.count}`).not.toBe(s[i + 1]!.group);
    }
  });
});

describe('herkes herkesle', () => {
  it('masalar dolu, kimse aynı anda iki masada değil', () => {
    for (let n = 2; n <= 24; n++) for (let t = 1; t <= 8; t++) {
      const m = buildModel(bundle(n, 'herkes', t)), use = Math.min(t, Math.floor(n / 2));
      expect(m.total).toBe((n * (n - 1)) / 2);
      m.grid.forEach((r) => { const ids = r.flatMap((x) => (x ? [x.p1, x.p2] : [])); expect(new Set(ids).size).toBe(ids.length); });
      expect(m.grid.length, `${n} oyuncu ${t} masa`).toBeLessThanOrEqual(Math.ceil(m.total / use) + 2);
    }
  });
  it('3 kişilik eşitlik: aralarındaki set sayısı', () => {
    const b = bundle(6, 'herkes', 2), [e, s, m, k, c, d] = b.players.map((p) => p.id);
    ([[e, s, 3, 1], [e, m, 0, 3], [e, k, 3, 1], [e, c, 3, 0], [e, d, 3, 0], [s, m, 3, 2], [s, k, 3, 2], [s, c, 3, 1], [s, d, 3, 0], [m, k, 3, 1], [m, c, 3, 2], [m, d, 3, 1], [k, c, 3, 1], [k, d, 3, 2], [c, d, 3, 0]] as [string, string, number, number][]).forEach((r) => setRes(b, ...r));
    const x = buildModel(b);
    expect(x.rows.map((r) => [r.id, r.points])).toEqual([[m, 9], [s, 9], [e, 9], [k, 7], [c, 6], [d, 5]]);
    expect(x.ties[0].sets).toEqual({ [e]: 3, [s]: 4, [m]: 5 });
    expect(x.allDone).toBe(true);
  });
  it('2 kişilik eşitlik: aralarındaki maç', () => {
    const b = bundle(4, 'herkes', 1), [a, c, d, e] = b.players.map((p) => p.id);
    ([[a, c, 2, 3], [a, d, 3, 0], [a, e, 3, 0], [c, d, 3, 2], [c, e, 0, 3], [d, e, 3, 2]] as [string, string, number, number][]).forEach((r) => setRes(b, ...r));
    expect(buildModel(b).rows.map((r) => r.id)).toEqual([c, a, d, e]); // c>a ve d>e
  });
  it('üçlü tam eşitlikte kura herkes için aynı', () => {
    const b = bundle(3, 'herkes', 1), [a, c, d] = b.players.map((p) => p.id);
    setRes(b, a, c, 3, 1); setRes(b, c, d, 3, 1); setRes(b, d, a, 3, 1);
    const x = buildModel(b); expect(x.ties[0].draw).toBe(true);
    expect(buildModel({ ...b, entries: [...b.entries].reverse() }).rows).toEqual(x.rows);
  });
});

describe('gruplu turnuva baştan sona', () => {
  for (const third of [false, true]) it(`6-40 oyuncu, 3.'lük maçı ${third}`, () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 6; n <= 40; n += 1) for (const o of groupOptions(n)) {
      const b = bundle(n, 'grup', 1 + Math.floor(rnd() * 5), o.count, third);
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
        if (br.third) expect([r[2].id, r[3].id]).toEqual([br.third.winner, br.third.loser]);
        else if (r.length >= 4) { expect(r[2].lostTo).toBe(r[0].id); expect(r[3].lostTo).toBe(r[1].id); }
      }
      expect(m.groups.every((g) => g.matches.every((x) => x.locked))).toBe(true);
      expect(m.main!.rounds.at(-1)![0].locked).toBeNull();
    }
  });
});
