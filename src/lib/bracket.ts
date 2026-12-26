import { letter } from './groups';

export interface Seed { group: number; place: number; label: string }

/** 8'li tabloda 1-8, 4-5, 2-7, 3-6 yerleşimi */
export function seedOrder(size: number): number[] {
  let o = [1];
  while (o.length < size) o = o.flatMap((s) => [s, o.length * 2 + 1 - s]);
  return o;
}

/** İki yerin karşılaşacağı tur (0 = ilk tur). */
const meet = (a: number, b: number) => { let r = -1; while (a !== b) { a >>= 1; b >>= 1; r++; } return r; };

/**
 * Oyuncuları tabloya yerleştirir. places: [1,2] ana tablo, [3,4,5] teselli.
 * İyi dereceler üstte seribaşı olur ve gerekirse ilk turu maçsız geçer.
 * Aynı gruptan gelenler olabildiğince geç (ana tabloda ancak finalde) karşılaşır.
 */
export function placeSeeds(groupSizes: number[], places: number[]): (Seed | null)[] {
  const seeds: Seed[] = places.flatMap((place) =>
    groupSizes.flatMap((n, group) => (n >= place ? [{ group, place, label: letter(group) + place }] : [])));
  let size = 2;
  while (size < seeds.length) size *= 2;
  const order = seedOrder(size);
  const pos = seeds.map((_, i) => order.indexOf(i + 1)); // i. sıradaki yerin tablodaki konumu
  const at = seeds.map((_, i) => i);                     // yer i'de hangi oyuncu var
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
  for (let best = cost(), improved = true; improved;) {
    improved = false;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      if (seeds[at[i]].place !== seeds[at[j]].place) continue;
      [at[i], at[j]] = [at[j], at[i]];
      const c = cost();
      if (c < best - 1e-9) { best = c; improved = true; } else [at[i], at[j]] = [at[j], at[i]];
    }
  }
  const out: (Seed | null)[] = Array(size).fill(null);
  at.forEach((s, i) => { out[pos[i]] = seeds[s]; });
  return out;
}

export function roundName(playersInRound: number): string {
  return ({ 2: 'Final', 4: 'Yarı final', 8: 'Çeyrek final' } as Record<number, string>)[playersInRound] ?? `Son ${playersInRound}`;
}
