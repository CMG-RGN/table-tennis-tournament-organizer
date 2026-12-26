import { circleRounds, letter } from './groups';
import { placeSeeds, roundName } from './bracket';
import { standings } from './standings';
import { THIRD } from './types';
import type { Bundle, Entry, Id, Match, Player, Ranked, Row, Score, Stage, Tie } from './types';

export interface GroupView { no: number; name: string; ids: Id[]; matches: Match[]; rows: Row[]; ties: Tie[]; done: boolean; table: number }
export interface BracketView { stage: 'ana' | 'teselli'; rounds: Match[][]; names: string[]; third: Match | null; ranking: Ranked[] | null }
export interface Model {
  seeds: Entry[]; seedOf: Map<Id, number>; player: Map<Id, Player>;
  groups: GroupView[]; rounds: Match[][]; rows: Row[]; ties: Tie[];
  main: BracketView | null; cons: BracketView | null;
  matches: Match[]; grid: (Match | null)[][];
  total: number; played: number; allDone: boolean; thirdLocked: boolean;
}

export const sortSeeds = (e: Entry[], p: Map<Id, Player>) =>
  [...e].sort((a, b) => b.rating_seed - a.rating_seed || (p.get(a.player_id)?.name ?? '').localeCompare(p.get(b.player_id)?.name ?? '', 'tr'));

const pairKey = (stage: Stage, a: Id, b: Id) => `${stage}:${[a, b].sort().join(':')}`;

export function buildModel({ tournament: t, entries, scores, players }: Bundle): Model {
  const player = new Map(players.map((p) => [p.id, p]));
  const seeds = sortSeeds(entries, player);
  const seedOf = new Map(seeds.map((e, i) => [e.player_id, i + 1]));
  const byKey = new Map(scores.map((s) => [s.match_key, s]));
  const finished = t.status === 'bitti' ? 'Turnuva bitirildi, skorlar kilitli.' : null;

  const make = (key: string, stage: Stage, round: number, slot: number, title: string, p1: Id | null, p2: Id | null, l1 = '', l2 = ''): Match => {
    const m: Match = { key, stage, round, slot, title, p1, p2, l1, l2, bye: false, score: null, winner: null, loser: null, locked: finished, table: null, row: null, live: false };
    applyScore(m, byKey.get(key));
    return m;
  };
  const model: Model = {
    seeds, seedOf, player, groups: [], rounds: [], rows: [], ties: [], main: null, cons: null,
    matches: [], grid: [], total: 0, played: 0, allDone: false, thirdLocked: false,
  };

  if (t.type === 'herkes') {
    const ids = seeds.map((e) => e.player_id);
    model.rounds = circleRounds(ids).map((r, i) => r.map(([a, b], j) => make(pairKey('herkes', a, b), 'herkes', i, j, `${i + 1}. tur`, a, b)));
    model.matches = model.rounds.flat();
    Object.assign(model, standings(ids, model.matches, t.id));
    planRoundRobin(model.matches, t.tables);
  } else {
    const count = Math.max(0, ...entries.map((e) => (e.group_no ?? -1) + 1));
    for (let no = 0; no < count; no++) {
      const ids = seeds.filter((e) => e.group_no === no).map((e) => e.player_id);
      const name = `${letter(no)} grubu`;
      const matches = circleRounds(ids).flat().map(([a, b], i) => make(pairKey('grup', a, b), 'grup', no, i, name, a, b));
      model.groups.push({ no, name, ids, matches, ...standings(ids, matches, t.id), done: matches.every((m) => m.score), table: 0 });
    }
    const groupMatches = model.groups.flatMap((g) => g.matches);
    const groupsDone = groupMatches.length > 0 && groupMatches.every((m) => m.score);
    const sizes = model.groups.map((g) => g.ids.length);
    const build = (stage: 'ana' | 'teselli', places: number[]): BracketView | null => {
      const slots = placeSeeds(sizes, places);
      if (slots.filter(Boolean).length < 2) return null;
      const who = (i: number): [Id | null, string] => {
        const s = slots[i];
        return s ? [groupsDone ? model.groups[s.group].rows[s.place - 1].id : null, s.label] : [null, ''];
      };
      const label = stage === 'ana' ? 'Ana tablo' : 'Teselli';
      const rounds: Match[][] = [], names: string[] = [];
      for (let size = slots.length, r = 0; size >= 2; size /= 2, r++) {
        const name = roundName(size); names.push(name);
        rounds.push(Array.from({ length: size / 2 }, (_, i) => {
          let a: [Id | null, string], b: [Id | null, string];
          if (r === 0) { a = who(2 * i); b = who(2 * i + 1); }
          else [a, b] = [rounds[r - 1][2 * i], rounds[r - 1][2 * i + 1]].map((c): [Id | null, string] =>
            [c.winner, c.bye ? c.l1 : `${c.title.split(', ')[1]} galibi`]) as [[Id | null, string], [Id | null, string]];
          const n = size === 2 ? '' : `${i + 1}. `;
          const title = `${label}, ${n}${name.toLocaleLowerCase('tr')}`;
          const bye = r === 0 && (!slots[2 * i] || !slots[2 * i + 1]);
          if (bye && !slots[2 * i]) [a, b] = [b, a];
          const m = make(`${stage}:${r}:${i}`, stage, r, i, title, a[0], b[0], a[1], b[1]);
          if (bye) { m.bye = true; m.winner = m.p1; m.score = null; }
          return m;
        }));
      }
      let third: Match | null = null;
      const semis = rounds.length >= 2 ? rounds[rounds.length - 2] : [];
      if (t.third_place && semis.length === 2 && semis.every((m) => !m.bye))
        third = make(`${stage}:${THIRD}:0`, stage, THIRD, 0, `${label}, 3.’lük maçı`, semis[0].loser, semis[1].loser, '1. yarı final mağlubu', '2. yarı final mağlubu');
      rounds.forEach((ms, r) => ms.forEach((m, i) => {
        const next = rounds[r + 1]?.[Math.floor(i / 2)];
        if (next?.score || (third?.score && r === rounds.length - 2)) m.locked ??= 'Bu skor değiştirilemez. Bu maçın sonucuna bağlı sonraki maç oynandı.';
      }));
      return { stage, rounds, names, third, ranking: rankBracket(rounds, names, third) };
    };
    model.main = build('ana', [1, 2]);
    model.cons = build('teselli', [3, 4, 5]);
    const brackets = [model.main, model.cons].filter((b) => b !== null);
    const ko = brackets.flatMap((b) => [...b.rounds.flat(), ...(b.third ? [b.third] : [])]).filter((m) => !m.bye);
    if (scores.some((s) => s.stage === 'ana' || s.stage === 'teselli'))
      groupMatches.forEach((m) => { m.locked ??= 'Bu skor değiştirilemez. Eleme maçları başladı.'; });
    model.thirdLocked = !!finished || scores.some((s) => s.round === THIRD && s.stage !== 'grup' && s.stage !== 'herkes');
    model.matches = [...groupMatches, ...ko];
    planGroups(model.groups, t.tables);
    planKnockout(brackets, t.tables, Math.max(0, ...groupMatches.map((m) => m.row! + 1)));
  }

  model.total = model.matches.length;
  model.played = model.matches.filter((m) => m.score).length;
  model.allDone = model.total > 0 && model.played === model.total;
  const rows = Math.max(0, ...model.matches.map((m) => m.row! + 1));
  model.grid = Array.from({ length: rows }, () => Array(t.tables).fill(null));
  model.matches.forEach((m) => { model.grid[m.row!][m.table!] = m; });
  if (t.status === 'aktif') markLive(model.grid, t.tables);
  return model;
}

function applyScore(m: Match, s?: Score) {
  if (!s || !m.p1 || !m.p2) return;
  const same = s.p1 === m.p1 && s.p2 === m.p2, swapped = s.p1 === m.p2 && s.p2 === m.p1;
  if (!same && !swapped) return;
  const [a, b] = same ? [s.s1, s.s2] : [s.s2, s.s1];
  m.score = { s1: a, s2: b, walkover: s.walkover };
  [m.winner, m.loser] = a > b ? [m.p1, m.p2] : [m.p2, m.p1];
}

/** 3. şampiyona, 4. ikinciye yenilendir; 3.'lük maçı varsa o maç belirler. Diğer turlar da aynı mantıkla dizilir. */
function rankBracket(rounds: Match[][], names: string[], third: Match | null): Ranked[] | null {
  const final = rounds[rounds.length - 1][0];
  if (!final.score || (third && !third.score)) return null;
  const out: Omit<Ranked, 'rank'>[] = [
    { id: final.winner!, reached: 'Şampiyon', lostTo: null }, { id: final.loser!, reached: 'Final', lostTo: final.winner }];
  for (let r = rounds.length - 2; r >= 0; r--) {
    const pos = (id: Id | null) => out.findIndex((x) => x.id === id);
    let ms = rounds[r].filter((m) => m.score).sort((a, b) => pos(a.winner) - pos(b.winner));
    if (r === rounds.length - 2 && third?.winner) ms = [...ms].sort((a) => (a.loser === third.winner ? -1 : 1));
    ms.forEach((m) => out.push({ id: m.loser!, reached: names[r], lostTo: m.winner }));
  }
  return out.map((x, i) => ({ rank: i + 1, ...x }));
}

/** Aynı anda bir oyuncu iki masada olmayacak şekilde masaları doldurur. */
function planRoundRobin(matches: Match[], tables: number) {
  const left = [...matches], lastRow = new Map<Id, number>();
  for (let row = 0; left.length; row++) {
    const remaining = new Map<Id, number>();
    left.forEach((m) => [m.p1!, m.p2!].forEach((p) => remaining.set(p, (remaining.get(p) ?? 0) + 1)));
    const value = (m: Match) => [m.p1!, m.p2!].reduce((a, p) => a + remaining.get(p)! * 10 + Math.min(3, row - (lastRow.get(p) ?? -1)), 0);
    const order = [...left].sort((a, b) => value(b) - value(a) || a.round - b.round || a.slot - b.slot);
    const busy = new Set<Id>();
    let table = 0;
    for (const m of order) {
      if (table >= tables) break;
      if (busy.has(m.p1!) || busy.has(m.p2!)) continue;
      busy.add(m.p1!); busy.add(m.p2!);
      lastRow.set(m.p1!, row); lastRow.set(m.p2!, row);
      m.table = table++; m.row = row;
      left.splice(left.indexOf(m), 1);
    }
  }
}

/** Her grup tek masada oynar. Büyük gruplar önce; sıradaki grup en az maçı olan masaya yazılır. */
export function planGroups(groups: { no: number; matches: Match[]; table: number }[], tables: number) {
  const load = Array<number>(tables).fill(0);
  [...groups].sort((a, b) => b.matches.length - a.matches.length || a.no - b.no).forEach((g) => {
    const t = load.indexOf(Math.min(...load));
    g.table = t;
    g.matches.forEach((m) => { m.table = t; m.row = load[t]++; });
  });
}

/** Ana ve teselli tabloları gruplar bitince aynı masalarda birlikte ilerler. */
function planKnockout(brackets: BracketView[], tables: number, start: number) {
  const list = brackets.flatMap((b) => b.rounds.flatMap((ms, r) => ms.filter((m) => !m.bye).map((m) => ({
    m, left: b.rounds.length - r, deps: r ? [0, 1].map((k) => b.rounds[r - 1][2 * m.slot + k]).filter((c) => !c.bye) : [] }))));
  const used = new Map<number, number>();
  const put = (m: Match, row: number) => { const n = used.get(row) ?? 0; m.row = row; m.table = n; used.set(row, n + 1); };
  for (let row = start; list.some((x) => x.m.row === null); row++) {
    const ready = list.filter((x) => x.m.row === null && x.deps.every((d) => d.row !== null && d.row < row))
      .sort((a, b) => b.left - a.left || (a.m.stage === b.m.stage ? a.m.slot - b.m.slot : a.m.stage === 'ana' ? -1 : 1));
    ready.slice(0, tables).forEach((x) => put(x.m, row));
  }
  brackets.forEach((b) => {
    if (!b.third) return;
    let row = Math.max(...b.rounds[b.rounds.length - 2].map((m) => m.row!)) + 1;
    while ((used.get(row) ?? 0) >= tables) row++;
    put(b.third, row);
  });
}

/** Her masada sıradaki oynanabilir maç "Oynanıyor" görünür. */
function markLive(grid: (Match | null)[][], tables: number) {
  const busy = new Set<Id>();
  const next = Array.from({ length: tables }, (_, t) => grid.map((r) => r[t]).find((m) => m && !m.score) ?? null)
    .sort((a, b) => (a?.row ?? 0) - (b?.row ?? 0));
  for (const m of next) {
    if (!m?.p1 || !m.p2 || busy.has(m.p1) || busy.has(m.p2)) continue;
    m.live = true; busy.add(m.p1); busy.add(m.p2);
  }
}
