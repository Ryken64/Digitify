/** What a thing takes of its row: its width for each unit of its height, and what it always takes besides. */
export type Span = [number, number];

/** How much lower than asked for a row with its whole count may be. */
const LOW = 0.84;

/**
 * A wall of things of different shapes: how high each is, so that every row is exactly `room` wide and all
 * of a row are as high, as near `height` as they can be. The last row, when it isn't full, is as high as the
 * one over it. `starts` says where a row begins anyway (a console's games). `across` is how many a row has
 * instead (D-412); fewer, no lower than `height`, where that many wide boxes would be much lower.
 */
export function wall(spans: Span[], room: number, gap: number, height: number, starts?: (index: number) => boolean, across?: number): number[] {
  const heights: number[] = [];
  let last = 0;
  while (heights.length < spans.length) {
    const from = heights.length;
    let end = from + 1;
    while (end < spans.length && !starts?.(end)) end++;
    if (from > 0 && starts?.(from)) last = 0;
    // How high they'd be with `n` in the row.
    const filled = (n: number) => {
      let each = 0;
      let taken = (n - 1) * gap;
      for (let i = from; i < from + n; i++) {
        each += spans[i][0];
        taken += spans[i][1];
      }
      return (room - taken) / each;
    };
    let n = 1;
    if (across) {
      // A short row is as high as a whole one of its shapes: the ones it has, over again.
      const own = spans.slice(from, Math.min(end, from + across));
      const each = own.reduce((sum, [wide]) => sum + wide, 0) / own.length;
      const beside = own.reduce((sum, [, more]) => sum + more, 0) / own.length;
      const whole = (n: number) => (room - (n - 1) * gap - n * beside) / (n * each);
      let most = across;
      if (whole(across) < height * LOW) while (most > 1 && whole(most) < height) most--;
      n = Math.min(most, own.length);
      const high = Math.min(n < most ? last || whole(most) : filled(n), n < most ? whole(most) : Infinity, height * 1.7);
      for (let i = 0; i < n; i++) heights.push(high);
      last = high;
      continue;
    }
    while (from + n < end && filled(n + 1) >= height) n++;
    let high = filled(n);
    if (from + n < end) {
      // One more makes them smaller, one less larger: whichever is nearer.
      const smaller = filled(n + 1);
      if (smaller > 0 && height / smaller < high / height) {
        n++;
        high = smaller;
      }
    } else high = Math.min(high, last || height);
    // One alone, wider than the page is high, stays within reason.
    high = Math.min(high, height * 1.35);
    for (let i = 0; i < n; i++) heights.push(high);
    last = high;
  }
  return heights;
}
