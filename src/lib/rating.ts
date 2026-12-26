import type { Id } from './types';

/** USATT puan değişim tablosu: [en büyük fark, favori kazanırsa, sürpriz olursa] */
export const CHART: [number, number, number][] = [
  [12, 8, 8], [37, 7, 10], [62, 6, 13], [87, 5, 16], [112, 4, 20], [137, 3, 25],
  [162, 2, 30], [187, 2, 35], [212, 1, 40], [237, 1, 45], [Infinity, 0, 50],
];

export function exchange(winner: number, loser: number): number {
  const row = CHART.find(([max]) => Math.abs(winner - loser) <= max)!;
  return winner >= loser ? row[1] : row[2];
}

/** Çok düşük puanlı görünen oyuncu için turnuva performansından puan (USATT "Special Adjustment"). */
export function specialRating(winsOver: number[], lossesTo: number[]): number {
  const w = [...winsOver].sort((a, b) => b - a);
  const l = [...lossesTo].sort((a, b) => a - b);
  const bestTwo = (w[0] + (w[1] ?? w[0])) / 2;
  if (!l.length || l[0] > w[0]) return Math.round(bestTwo);
  let sum = 0, n = 0;
  for (let i = 0; i < Math.min(w.length, l.length); i++) {
    const mean = (sum + w[i] + l[i]) / (n + 2);
    if (w[i] > mean && l[i] > mean) { sum += w[i]; n++; break; }
    if (w[i] < mean && l[i] < mean) { sum += l[i]; n++; break; }
    sum += w[i] + l[i]; n += 2;
  }
  return Math.round(sum / n);
}

export interface RatingChange { id: Id; before: number; after: number; matches: number; wins: number }

/** Turnuvadaki tüm maçları tek seferde, turnuva öncesi puanlarla değerlendirir. */
export function computeRatings(
  before: Map<Id, number>, results: { winner: Id; loser: Id }[],
): RatingChange[] {
  // 1. geçiş: beklenenin çok üstünde oynayanların puanı önce düzeltilir.
  const adjusted = new Map(before);
  for (const [id, own] of before) {
    const wins = results.filter((r) => r.winner === id).map((r) => before.get(r.loser)!);
    const losses = results.filter((r) => r.loser === id).map((r) => before.get(r.winner)!);
    const gains = wins.map((o) => exchange(own, o));
    const net = gains.reduce((a, b) => a + b, 0) - losses.reduce((a, o) => a + exchange(o, own), 0);
    const fifties = wins.filter((o) => exchange(own, o) === 50).map((o) => o - own).sort((a, b) => b - a);
    const special = net >= 150 || fifties.length >= 3 || (fifties.length === 2 && fifties[0] + fifties[1] >= 700);
    if (special) adjusted.set(id, Math.max(own, specialRating(wins, losses)));
    else if (net >= 60 || (net >= 40 && gains.filter((g) => g >= 20).length >= 2)) adjusted.set(id, own + net);
  }
  // 2. geçiş: tüm maçlar düzeltilmiş puanlarla tabloya göre işlenir.
  return [...before].map(([id, own]) => {
    const base = adjusted.get(id)!;
    let after = base, matches = 0, wins = 0;
    for (const r of results) {
      if (r.winner === id) { after += exchange(base, adjusted.get(r.loser)!); matches++; wins++; }
      else if (r.loser === id) {
        const lost = exchange(adjusted.get(r.winner)!, base);
        after -= base < 100 ? Math.min(3, lost) : lost; matches++;
      }
    }
    return { id, before: own, after: matches ? Math.max(0, after) : own, matches, wins };
  });
}
