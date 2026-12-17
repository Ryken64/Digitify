import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Covers laid out as one block centered in the view, every row starting at its left edge (D-258),
 * as Steam's library does: a row with room to spare, the last one say, fills from the left instead
 * of sitting in the middle on its own. The block is as wide as the widest row, or as a full row of
 * the view's most common cover would be, so a few covers start where a full row would.
 * Gives the block's left edge, measured from the view's.
 */
export function blockLeft(rowWidths: number[], cardWidths: number[], width: number, gap: number): number {
  if (width <= 0 || cardWidths.length === 0) return 0;
  let widest = 0;
  for (const w of rowWidths) widest = Math.max(widest, w);
  // The most common cover width (posters, square albums, a console's boxes).
  const counts = new Map<number, number>();
  let common = cardWidths[0];
  for (const w of cardWidths) {
    const n = (counts.get(w) ?? 0) + 1;
    counts.set(w, n);
    if (n > (counts.get(common) ?? 0)) common = w;
  }
  const perRow = Math.max(1, Math.floor((width + gap) / (common + gap)));
  const full = perRow * common + (perRow - 1) * gap;
  const block = Math.min(width, Math.max(widest, full));
  return Math.max(0, Math.floor((width - block) / 2));
}

/** How far a row's covers may grow or shrink from the chosen size to fill the width (D-259). */
const SMALLEST = 0.8;
const LARGEST = 1.25;

interface Justified {
  /** Where each row starts, then the count: row r holds `starts[r]` to `starts[r + 1] - 1`. */
  starts: number[];
  /** Each row's size against the chosen one (1 = as chosen). */
  scales: number[];
  /** Each cover's width, in whole pixels. */
  widths: number[];
  /** Each row's width, its gaps included. */
  rowWidths: number[];
}

/**
 * Rows that fill the width (D-259), as Google Photos' and Flickr's do, in the covers' order: each
 * full row is made a little bigger or smaller than the chosen size so it reaches both edges, taking
 * one cover more (smaller) or not (bigger), whichever is nearer the chosen size, never past 80 % or
 * 125 % of it. The last row of the view, or of a part of it (`breaks`: where a part starts), keeps
 * the row above's size when it fits and starts at the left. `natural`: each cover's width at the
 * chosen size.
 */
export function justifyRows(natural: number[], breaks: ReadonlySet<number>, width: number, gap: number): Justified {
  const starts = [0];
  const scales: number[] = [];
  const widths = natural.map((w) => Math.round(w));
  const rowWidths: number[] = [];
  const n = natural.length;
  if (width <= 0) return { starts: [0, n], scales: [1], widths, rowWidths: [0] };
  // The scale that makes covers `from` to `to - 1` fill the width exactly.
  const fill = (from: number, to: number) => {
    let sum = 0;
    for (let k = from; k < to; k++) sum += natural[k];
    return (width - gap * (to - from - 1)) / Math.max(1, sum);
  };
  let above = 1;
  let i = 0;
  while (i < n) {
    // As many as fit at the chosen size, never past the start of another part.
    let used = natural[i];
    let j = i + 1;
    while (j < n && !breaks.has(j) && used + gap + natural[j] <= width) {
      used += gap + natural[j];
      j++;
    }
    let scale: number;
    let full = false;
    if (j >= n || breaks.has(j)) {
      // The last row of its part: the row above's size when it fits, from the left.
      scale = Math.min(above, fill(i, j));
    } else {
      const bigger = fill(i, j);
      const smaller = fill(i, j + 1);
      if (bigger < 1) {
        // One cover wider than the view: made to fit.
        scale = bigger;
        full = true;
      } else if (smaller >= SMALLEST && 1 / smaller < bigger) {
        scale = smaller;
        j++;
        full = true;
      } else {
        scale = Math.min(bigger, LARGEST);
        full = scale === bigger;
      }
      above = scale;
    }
    let sum = 0;
    for (let k = i; k < j; k++) {
      widths[k] = Math.floor(natural[k] * scale);
      sum += widths[k];
    }
    // A full row ends exactly at the edge: rounding's leftover (under a pixel a cover) is shared a
    // pixel at a time from its last cover back, so no cover stands taller than the rest.
    if (full) {
      let left = Math.max(0, width - gap * (j - i - 1) - sum);
      for (let k = j - 1; left > 0; k = k > i ? k - 1 : j - 1, left--) widths[k] += 1;
    }
    let rowWidth = gap * (j - i - 1);
    for (let k = i; k < j; k++) rowWidth += widths[k];
    scales.push(scale);
    rowWidths.push(rowWidth);
    starts.push(j);
    i = j;
  }
  return { starts, scales, widths, rowWidths };
}

/**
 * The same rows for a wrapping row of covers drawn by the page (Arcade's grid): its children of
 * class `tile`, each with `--aspect` and the grid's `--card` giving its width at the chosen size
 * (1.5 × the size × its shape, as in the stylesheet), are given their widths in their rows;
 * anything else (a console's heading) starts a new part. The grid gets `--edge`, the room kept on
 * each side when no row is full. Measured before it's painted and again as the window changes
 * size, so it never shows one way first and moves after.
 */
export function useBlockRows(ref: RefObject<HTMLElement | null>, tile: string, deps: unknown[]) {
  const state = useRef<{ el: HTMLElement | null; deps: unknown[]; observer: ResizeObserver | null; children: MutationObserver | null; place: ((force: boolean) => void) | null }>({ el: null, deps: [], observer: null, children: null, place: null });
  // After every render: a new grid (Arcade's All games again after its collections, D-260) is laid
  // out at once, whatever the deps say; the same grid again when the deps change.
  useLayoutEffect(() => {
    const s = state.current;
    const el = ref.current;
    if (el !== s.el) {
      s.observer?.disconnect();
      s.children?.disconnect();
      s.observer = null;
      s.children = null;
      s.el = el;
      s.deps = deps;
      s.place = el ? rowPlacer(el, tile) : null;
      if (!el || !s.place) return;
      s.place(true);
      const place = s.place;
      // Again only when its width changes: its height follows the covers' sizes.
      s.observer = new ResizeObserver(() => place(false));
      s.observer.observe(el, { box: "border-box" });
      // And when its covers come or go at the same width: a console's or the view's heading folded
      // and unfolded again (D-351) gives back covers that would otherwise keep their own sizes.
      s.children = new MutationObserver(() => place(true));
      s.children.observe(el, { childList: true });
      return;
    }
    if (deps.length !== s.deps.length || deps.some((d, i) => !Object.is(d, s.deps[i]))) {
      s.deps = deps;
      s.place?.(true);
    }
  });
  useEffect(
    () => () => {
      state.current.observer?.disconnect();
      state.current.children?.disconnect();
    },
    [],
  );
}

/** Lays out one grid's rows (see useBlockRows); `force` lays them out even at the same width. */
function rowPlacer(el: HTMLElement, tile: string): (force: boolean) => void {
  let edge = parseFloat(el.style.getPropertyValue("--edge")) || 0;
  let measured = -1;
  return (force) => {
    const style = getComputedStyle(el);
    // The whole width in whole pixels (a fraction more would push a full row's last cover onto
    // the next line), the room already kept on the sides included.
    const width = Math.floor(el.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 2 * edge);
    if (!force && width === measured) return;
    measured = width;
    const gap = parseFloat(style.columnGap) || 0;
    const card = parseFloat(style.getPropertyValue("--card")) || 160;
    const tiles: HTMLElement[] = [];
    const natural: number[] = [];
    const breaks = new Set<number>();
    for (const child of el.children) {
      if (!(child instanceof HTMLElement)) continue;
      if (!child.classList.contains(tile)) {
        if (tiles.length > 0) breaks.add(tiles.length);
        continue;
      }
      tiles.push(child);
      natural.push(card * 1.5 * (parseFloat(child.style.getPropertyValue("--aspect")) || 0.71));
    }
    const rows = justifyRows(natural, breaks, width, gap);
    tiles.forEach((t, k) => {
      const w = `${rows.widths[k]}px`;
      if (t.style.width !== w) t.style.width = w;
    });
    const next = blockLeft(rows.rowWidths, rows.widths, width, gap);
    if (next !== edge) {
      edge = next;
      el.style.setProperty("--edge", `${next}px`);
    }
  };
}
