import { letter } from './groups';

export interface Seed { group: number; place: number; label: string }

/** For 8 players: 1-8, 4-5, 2-7, 3-6 */
export function seedOrder(size: number): number[] {
  let o = [1];
  while (o.length < size) o = o.flatMap((s) => [s, o.length * 2 + 1 - s]);
  return o;
}

/** Round in which two positions would meet (0 = first round). */
const meet = (a: number, b: number) => { let r = -1; while (a !== b) { a >>= 1; b >>= 1; r++; } return r; };

/**
 * Places players in a bracket. places: [1,2] for the main bracket, [3,4,5] for consolation.
 * Better group finishes are seeded higher and get the byes. Players from the same group
 * meet as late as possible (in the main bracket only in the final).
 * rank (lower is better) orders players with the same group finish, so it decides who gets a bye.
 * Without it they are ordered by group letter.
 */
export function placeSeeds(groupSizes: number[], places: number[], rank?: (group: number, place: number) => number): (Seed | null)[] {
  const seeds: Seed[] = places.flatMap((place) => {
    const list = groupSizes.flatMap((n, group) => (n >= place ? [{ group, place, label: letter(group) + place }] : []));
    return rank ? list.sort((a, b) => rank(a.group, place) - rank(b.group, place)) : list;
  });
  let size = 2;
  while (size < seeds.length) size *= 2;
  const order = seedOrder(size), byes = size - seeds.length; // the first seeds get the byes
  const pos = seeds.map((_, i) => order.indexOf(i + 1)); // bracket position of seed i
  const at = seeds.map((_, i) => i);                     // which player holds seed i
  const rounds = Math.log2(size);
  const cost = () => {
    let c = 0;
    for (let i = 0; i < at.length; i++) {
      c += Math.abs(at[i] - i) * 0.001;
      for (let j = i + 1; j < at.length; j++)
        if (seeds[at[i]].group === seeds[at[j]].group) c += 10 ** (rounds - 1 - meet(pos[i], pos[j])) - 1;
    }
    return c;
  };
  const improve = (keepByes: boolean) => {
    for (let best = cost(), improved = true; improved;) {
      improved = false;
      for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
        if (seeds[at[i]].place !== seeds[at[j]].place || (keepByes && i < byes !== j < byes)) continue;
        [at[i], at[j]] = [at[j], at[i]];
        const c = cost();
        if (c < best - 1e-9) { best = c; improved = true; } else [at[i], at[j]] = [at[j], at[i]];
      }
    }
  };
  improve(!!rank);
  // In a small consolation bracket the ranking can force a group rematch in the first round. Avoiding that comes first.
  const rematch = () => at.some((s, i) => at.some((q, j) => i < j && seeds[s].group === seeds[q].group && meet(pos[i], pos[j]) === 0));
  if (rank && rematch()) improve(false);
  const out: (Seed | null)[] = Array(size).fill(null);
  at.forEach((s, i) => { out[pos[i]] = seeds[s]; });
  return out;
}

export function roundName(playersInRound: number): string {
  return ({ 2: 'Final', 4: 'Yarı final', 8: 'Çeyrek final' } as Record<number, string>)[playersInRound] ?? `Son ${playersInRound}`;
}
