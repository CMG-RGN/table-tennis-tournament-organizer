/** USATT exchange chart: [largest difference, favourite wins, upset]. The database applies the same chart in rating_points(). */
export const CHART: [number, number, number][] = [
  [12, 8, 8], [37, 7, 10], [62, 6, 13], [87, 5, 16], [112, 4, 20], [137, 3, 25],
  [162, 2, 30], [187, 2, 35], [212, 1, 40], [237, 1, 45], [Infinity, 0, 50],
];
export const START_RATING = 1200;

/** Points the winner takes from the loser. */
export function exchange(winner: number, loser: number): number {
  const row = CHART.find(([max]) => Math.abs(winner - loser) <= max)!;
  return winner >= loser ? row[1] : row[2];
}
/** USATT rule: a player below 100 loses at most 3 points in a match. */
export const lossFor = (loser: number, points: number) => (loser < 100 ? Math.min(3, points) : points);
