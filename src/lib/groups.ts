export const MIN_GROUP = 3, MAX_GROUP = 5;
export const letter = (i: number) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));

/** Snake order: 1-2-3-4, then 8-7-6-5... i: rating rank (from 0), k: number of groups */
export const snakeGroup = (i: number, k: number) => (Math.floor(i / k) % 2 ? k - 1 - (i % k) : i % k);

export interface GroupOption { count: number; sizes: number[]; matches: number }
export function groupOptions(n: number): GroupOption[] {
  const out: GroupOption[] = [];
  for (let k = Math.max(2, Math.ceil(n / MAX_GROUP)); k <= Math.floor(n / MIN_GROUP); k++) {
    const sizes = Array<number>(k).fill(0);
    for (let i = 0; i < n; i++) sizes[snakeGroup(i, k)]++;
    out.push({ count: k, sizes, matches: sizes.reduce((a, s) => a + (s * (s - 1)) / 2, 0) });
  }
  return out;
}

/** Circle method: rounds in which everyone meets everyone once. */
export function circleRounds<T>(items: T[]): [T, T][][] {
  const a: (T | null)[] = [...items];
  if (a.length % 2) a.push(null);
  const n = a.length, rounds: [T, T][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const round: [T, T][] = [];
    for (let i = 0; i < n / 2; i++) {
      const x = a[i], y = a[n - 1 - i];
      if (x !== null && y !== null) round.push(items.indexOf(x) < items.indexOf(y) ? [x, y] : [y, x]);
    }
    rounds.push(round);
    a.splice(1, 0, a.pop()!);
  }
  return rounds;
}
