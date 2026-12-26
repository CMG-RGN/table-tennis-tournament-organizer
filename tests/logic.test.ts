import { describe, expect, it } from 'vitest';
import { computeRatings, exchange, specialRating } from '../src/lib/rating';
import { groupOptions, snakeGroup } from '../src/lib/groups';
import { placeSeeds } from '../src/lib/bracket';
import { planTours } from '../src/lib/schedule';
import { buildModel } from '../src/lib/model';
import type { Bundle, Match, Score, TType } from '../src/lib/types';

function bundle(n: number, type: TType, tables: number, k = 0, third = false, thirdCons = third): Bundle {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${String(i + 1).padStart(2, '0')}`, name: `O${i + 1}`, rating: 2000 - i * 10, matches: 0, wins: 0 }));
  return {
    tournament: { id: 't', name: 'T', type, tables, third_place: third, third_place_cons: thirdCons, tie_rule: 2, status: 'aktif', created_at: '', finished_at: null },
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
  it('turlar sırayla: önceki tur bitmeden sonraki tur yazılmaz, kimse iki masada olmaz', () => {
    for (let n = 2; n <= 30; n++) for (let t = 1; t <= 10; t++) {
      const m = buildModel(bundle(n, 'herkes', t)), use = Math.min(t, Math.floor(n / 2));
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
      expect(m.grid.length, `${n} oyuncu ${t} masa`).toBeLessThanOrEqual(Math.ceil(m.total / use) + Math.ceil(m.rounds.length / 3) + 1);
    }
  });
  it('ekran görüntüsündeki durum: 6-7-9 oyuncu, 2 masa, boş masa yok', () => {
    for (const n of [6, 7, 9]) { const m = buildModel(bundle(n, 'herkes', 2)); expect(m.grid.length).toBe(Math.ceil(m.total / 2)); }
  });
  it('maçlar farklı sürede bitse de önceki tur başlamadan yeni tur "Oynanıyor" olmaz', () => {
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 3; n <= 14; n++) for (let t = 1; t <= 5; t++) for (let k = 0; k < 4; k++) {
      const b = bundle(n, 'herkes', t); let m = buildModel(b);
      while (!m.allDone) {
        const live = m.matches.filter((x) => x.live); expect(live.length).toBeGreaterThan(0);
        live.forEach((x) => expect(m.matches.every((y) => y.round >= x.round || y.score || y.live)).toBe(true));
        const ids = live.flatMap((x) => [x.p1, x.p2]); expect(new Set(ids).size).toBe(ids.length);
        enter(b, live[Math.floor(rnd() * live.length)], 3, Math.floor(rnd() * 3)); m = buildModel(b);
      }
    }
  });
  it('plan hep aynı', () => expect(planTours(9, 2)).toEqual(planTours(9, 2)));
  it('3 kişilik eşitlik: aralarındaki set averajı (kazanılan − kaybedilen)', () => {
    // a: 3-2, 2-3 → 5-5 = 0 | c: 2-3, 3-0 → 5-3 = +2 | d: 3-2, 0-3 → 3-5 = −2. Yalnızca kazanılan sete bakılsa a ile c eşit olurdu.
    const b = bundle(4, 'herkes', 1), [a, c, d, e] = b.players.map((p) => p.id);
    ([[a, c, 3, 2], [c, d, 3, 0], [d, a, 3, 2], [a, e, 3, 0], [c, e, 3, 0], [d, e, 3, 0]] as [string, string, number, number][]).forEach((r) => setRes(b, ...r));
    const x = buildModel(b);
    expect(x.rows.map((r) => r.id)).toEqual([c, a, d, e]);
    expect(x.ties[0].sets).toEqual({ [a]: { won: 5, lost: 5 }, [c]: { won: 5, lost: 3 }, [d]: { won: 3, lost: 5 } });
    b.tournament.tie_rule = 1; expect(buildModel(b).rows.map((r) => r.id)).toEqual([a, c, d, e]); // eski kural: 5-5 eşit, a c'yi yendi
  });
  it('rastgele turnuvalarda sıralama bağımsız hesapla aynı', () => {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let big = 0;
    for (let k = 0; k < 600; k++) {
      const n = 3 + Math.floor(rnd() * 5), b = bundle(n, 'herkes', 2), ids = b.players.map((p) => p.id);
      const res = new Map<string, [number, number]>();
      ids.forEach((x, i) => ids.slice(i + 1).forEach((y) => { const l = Math.floor(rnd() * 3), s: [number, number] = rnd() < 0.5 ? [3, l] : [l, 3]; res.set(x + y, s); res.set(y + x, [s[1], s[0]]); setRes(b, x, y, ...s); }));
      const x = buildModel(b), pts = (i: string) => ids.filter((j) => j !== i).reduce((a, j) => a + (res.get(i + j)![0] === 3 ? 2 : 1), 0);
      const avg = (i: string, g: string[]) => g.filter((j) => j !== i).reduce((a, j) => a + res.get(i + j)![0] - res.get(i + j)![1], 0);
      const check = (o: string[]) => { // o: sıralı, puanları eşit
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
  for (const [third, thirdCons] of [[false, false], [true, false], [false, true], [true, true]]) it(`6-40 oyuncu, 3.'lük maçı ana ${third} teselli ${thirdCons}`, () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 6; n <= 40; n += 1) for (const o of groupOptions(n)) {
      const b = bundle(n, 'grup', 1 + Math.floor(rnd() * 5), o.count, third, thirdCons);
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
  it('geçersiz gruplarda oyun başlamaz', () => {
    const b = bundle(7, 'grup', 2, 2); b.entries = b.entries.filter((e) => e.player_id !== 'p01' && e.player_id !== 'p04');
    const m = buildModel(b); expect(m.problem).toContain('3–5'); expect(m.matches.some((x) => x.live)).toBe(false);
  });
});
