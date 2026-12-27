import { MAX_GROUP, MIN_GROUP, circleRounds, letter } from './groups';
import { placeSeeds, roundName, type Seed } from './bracket';
import { allocateTables, type Ko } from './tables';
import { standings } from './standings';
import { THIRD } from './types';
import type { Bundle, Entry, Id, Match, Player, Ranked, Row, Score, Stage, Tie } from './types';

export interface GroupView { no: number; name: string; ids: Id[]; matches: Match[]; rows: Row[]; ties: Tie[]; done: boolean }
export interface BracketView { stage: 'main' | 'consolation'; rounds: Match[][]; names: string[]; byes: boolean; third: Match | null; canThird: boolean; thirdLocked: boolean; ranking: Ranked[] | null }
export interface Model {
  seeds: Entry[]; seedOf: Map<Id, number>; player: Map<Id, Player>;
  groups: GroupView[]; rounds: Match[][]; rows: Row[]; ties: Tie[];
  main: BracketView | null; cons: BracketView | null;
  matches: Match[]; grid: (Match | null)[][];
  live: (Match | null)[];                // what each table is playing now
  total: number; played: number; allDone: boolean;
  tieRule: number;
  problem: string | null;              // if set, the tournament cannot be played like this
}

const FINISH = ['birincisi', 'ikincisi', 'üçüncüsü', 'dördüncüsü', 'beşincisi'];

export const sortSeeds = (e: Entry[], p: Map<Id, Player>) =>
  [...e].sort((a, b) => b.rating_seed - a.rating_seed || (p.get(a.player_id)?.name ?? '').localeCompare(p.get(b.player_id)?.name ?? '', 'tr'));

const pairKey = (stage: Stage, a: Id, b: Id) => `${stage}:${[a, b].sort().join(':')}`;

export function buildModel({ tournament: t, entries, scores, players, ratings }: Bundle): Model {
  const player = new Map(players.map((p) => [p.id, p]));
  const seeds = sortSeeds(entries, player);
  const seedOf = new Map(seeds.map((e, i) => [e.player_id, i + 1]));
  const changes = new Map(ratings.map((r) => [`${r.match_key}${r.player_id}`, r.change]));
  const byKey = new Map(scores.map((s) => [s.match_key, s]));
  const finished = t.status === 'finished' ? 'Turnuva bitirildi, skorlar kilitli.' : null;

  const make = (key: string, stage: Stage, round: number, slot: number, title: string, p1: Id | null, p2: Id | null, l1 = '', l2 = ''): Match => {
    const m: Match = { key, stage, round, slot, title, p1, p2, l1, l2, bye: false, score: null, winner: null, loser: null, locked: finished, table: null, row: null, planned: true, live: false, next: false, change1: null, change2: null };
    applyScore(m, byKey.get(key));
    if (m.score) { m.change1 = changes.get(key + p1) ?? null; m.change2 = changes.get(key + p2) ?? null; }
    return m;
  };
  const model: Model = {
    seeds, seedOf, player, groups: [], rounds: [], rows: [], ties: [], main: null, cons: null,
    matches: [], grid: [], live: [], total: 0, played: 0, allDone: false, tieRule: t.tie_rule ?? 2, problem: null,
  };

  let knockout: Ko[] = [];
  const groupRounds: Match[][][] = [];
  if (t.type === 'round_robin') {
    const ids = seeds.map((e) => e.player_id);
    model.rounds = circleRounds(ids).map((r, i) => r.map(([a, b], j) => make(pairKey('round_robin', a, b), 'round_robin', i, j, `${i + 1}. tur`, a, b)));
    model.matches = model.rounds.flat();
    Object.assign(model, standings(ids, model.matches, t.id, t.tie_rule));
    if (ids.length < 2) model.problem = 'Turnuva için en az 2 oyuncu gerekir.';
  } else {
    const count = Math.max(0, ...entries.map((e) => (e.group_no ?? -1) + 1));
    for (let no = 0; no < count; no++) {
      const ids = seeds.filter((e) => e.group_no === no).map((e) => e.player_id);
      const name = `${letter(no)} grubu`;
      let i = 0;
      const rounds = circleRounds(ids).map((r) => r.map(([a, b]) => make(pairKey('group', a, b), 'group', no, i++, name, a, b))), matches = rounds.flat();
      groupRounds.push(rounds);
      model.groups.push({ no, name, ids, matches, ...standings(ids, matches, t.id, t.tie_rule), done: matches.length > 0 && matches.every((m) => m.score) });
    }
    if (count < 2) model.problem = 'En az 2 grup olmalı.';
    else if (model.groups.some((g) => g.ids.length < MIN_GROUP || g.ids.length > MAX_GROUP)) model.problem = `Her grupta ${MIN_GROUP}–${MAX_GROUP} oyuncu olmalı.`;
    const groupMatches = model.groups.flatMap((g) => g.matches);
    const groupsDone = groupMatches.length > 0 && groupMatches.every((m) => m.score);
    const sizes = model.groups.map((g) => g.ids.length);
    // Who skips a round: better group finish first. Among group winners, those who also had the highest rating
    // of their group come first, then the higher rating. Ratings are those at the start, so the bracket cannot change later.
    const rating = (id: Id) => seeds[seedOf.get(id)! - 1].rating_seed;
    const rank = (g: number, place: number) => {
      const { ids, rows } = model.groups[g], id = rows[place - 1].id;
      const upset = place === 1 && ids.some((x) => rating(x) > rating(id)); // the group winner was not its favourite
      return seedOf.get(id)! + (upset ? seeds.length : 0);
    };
    const build = (stage: 'main' | 'consolation', places: number[]): BracketView | null => {
      const byLetter = placeSeeds(sizes, places), byes = byLetter.includes(null);
      if (byLetter.filter(Boolean).length < 2) return null;
      if (!byes) return lay(stage, byLetter, false);
      // Until the groups are done nobody knows who skips a round, so only the group finish is shown.
      if (!groupsDone) return lay(stage, byLetter.map((s) => s && { ...s, label: `Grup ${FINISH[s.place - 1]}` }), true);
      const ranked = lay(stage, placeSeeds(sizes, places, rank), true);
      // Brackets started before this rule existed keep their pairings: use whichever fits the scores already entered.
      const fits = (b: BracketView) => b.rounds.flat().filter((m) => m.score).length;
      if (fits(ranked) === scores.filter((s) => s.stage === stage && s.round !== THIRD).length) return ranked;
      const old = lay(stage, byLetter, true);
      return fits(old) > fits(ranked) ? old : ranked;
    };
    const lay = (stage: 'main' | 'consolation', slots: (Seed | null)[], byes: boolean): BracketView => {
      const who = (i: number): [Id | null, string] => {
        const s = slots[i];
        return s ? [groupsDone ? model.groups[s.group].rows[s.place - 1].id : null, s.label] : [null, ''];
      };
      const label = stage === 'main' ? 'Ana tablo' : 'Teselli';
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
      const canThird = semis.length === 2 && semis.every((m) => !m.bye);
      if (canThird && (stage === 'main' ? t.third_place : t.third_place_cons ?? t.third_place))
        third = make(`${stage}:${THIRD}:0`, stage, THIRD, 0, `${label}, 3.’lük maçı`, semis[0].loser, semis[1].loser, '1. yarı final mağlubu', '2. yarı final mağlubu');
      rounds.forEach((ms, r) => ms.forEach((m, i) => {
        const next = rounds[r + 1]?.[Math.floor(i / 2)];
        if (next?.score || (third?.score && r === rounds.length - 2)) m.locked ??= 'Bu skor değiştirilemez. Bu maçın sonucuna bağlı sonraki maç oynandı.';
      }));
      return { stage, rounds, names, byes, third, canThird, thirdLocked: !!finished || byKey.has(`${stage}:${THIRD}:0`), ranking: rankBracket(rounds, names, finished && !third?.score ? null : third) };
    };
    model.main = build('main', [1, 2]);
    model.cons = build('consolation', [3, 4, 5]);
    const brackets = [model.main, model.cons].filter((b) => b !== null);
    const ko = brackets.flatMap((b) => [...b.rounds.flat(), ...(b.third ? [b.third] : [])]).filter((m) => !m.bye);
    if (scores.some((s) => s.stage === 'main' || s.stage === 'consolation'))
      groupMatches.forEach((m) => { m.locked ??= 'Bu skor değiştirilemez. Eleme maçları başladı.'; });
    model.matches = [...groupMatches, ...ko];
    knockout = brackets.flatMap((b) => [
      ...b.rounds.flatMap((ms, r) => ms.filter((m) => !m.bye).map((match) => ({
        match, priority: priority(b.rounds.length - r, match), feeders: r ? [0, 1].map((k) => b.rounds[r - 1][2 * match.slot + k]).filter((m) => !m.bye) : [] }))),
      ...(b.third ? [{ match: b.third, priority: priority(1.5, b.third), feeders: b.rounds[b.rounds.length - 2] }] : [])]);
  }

  model.total = model.matches.length;
  model.played = model.matches.filter((m) => m.score).length;
  model.allDone = model.total > 0 && model.played === model.total;
  const ended = (m: Match) => byKey.get(m.key)?.created_at ?? '';
  model.grid = allocateTables({ matches: model.matches, groups: groupRounds, ko: knockout, tables: t.tables },
    model.matches.filter((m) => m.score).sort((a, b) => Date.parse(ended(a)) - Date.parse(ended(b)) || ended(a).localeCompare(ended(b))));
  // Matches that were never played do not belong to a table once the tournament is over.
  if (finished) model.grid = model.grid.map((r) => r.map((m) => (m?.score ? m : null))).filter((r) => r.some(Boolean));
  if (t.status !== 'active' || model.problem) model.matches.forEach((m) => { m.live = false; m.next = false; });
  model.live = Array.from({ length: t.tables }, (_, table) => model.matches.find((m) => m.live && m.table === table) ?? null);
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

/** 3rd lost to the champion, 4th to the runner-up, unless a 3rd place match decides. Earlier rounds follow the same logic. */
function rankBracket(rounds: Match[][], names: string[], third: Match | null): Ranked[] | null {
  const final = rounds[rounds.length - 1][0];
  if (!final.score || (third && !third.score)) return null;
  const out: Omit<Ranked, 'rank'>[] = [
    { id: final.winner!, reached: 'Şampiyon', lostTo: null }, { id: final.loser!, reached: 'Final', lostTo: final.winner }];
  for (let r = rounds.length - 2; r >= 0; r--) {
    const pos = (id: Id | null) => out.findIndex((x) => x.id === id);
    let ms = rounds[r].filter((m) => m.score).sort((a, b) => pos(a.winner) - pos(b.winner));
    if (r === rounds.length - 2 && third?.winner) ms = [...ms].sort((a, b) => Number(b.loser === third.winner) - Number(a.loser === third.winner));
    ms.forEach((m) => out.push({ id: m.loser!, reached: names[r], lostTo: m.winner }));
  }
  return out.map((x, i) => ({ rank: i + 1, ...x }));
}

/** Earlier rounds first. The main bracket goes first, except that its final is saved for last. */
const priority = (roundsLeft: number, m: Match) => roundsLeft * 10 + ((m.stage === 'main') === (roundsLeft > 1.5) ? 1 : 0) - m.slot / 1000;
