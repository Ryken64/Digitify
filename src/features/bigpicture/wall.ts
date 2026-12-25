/** What a thing takes of its row: its width for each unit of its height, and what it always takes besides. */
export type Span = [number, number];

/**
 * A wall of things of different shapes: how high each is, so that every row is exactly `room` wide and all
 * of a row are as high, as near `height` as they can be. The last row, when it isn't full, is as high as the
 * one over it. `starts` says where a row begins anyway (a console's games).
 */
export function wall(spans: Span[], room: number, gap: number, height: number, starts?: (index: number) => boolean): number[] {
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
