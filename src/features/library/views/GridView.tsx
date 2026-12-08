import { Fragment, useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { usePreferences, cardSizeOf } from "../../../lib/preferences";
import { CardSkeleton, MediaCard } from "../../../components/MediaCard";
import { CollectionCard } from "../../../components/CollectionCard";
import { GAP, useWidth, type ViewProps, SECTION_HEAD, SectionDivider, useAspects, sectionHeads } from "./shared";

/**
 * Covers in rows of the same height: vertical, square, round and horizontal covers sit side by side
 * at one height, each as wide as its shape needs (the view's kinds and shapes come from the core,
 * so every row is known before its cards load).
 */
export function GridView({ cache, total, lead, slots, shape, params, sizeKey, sections, leadAspect }: ViewProps) {
  const { preferences } = usePreferences();
  const scroll = useRef<HTMLDivElement>(null);
  const width = useWidth(scroll);
  const { aspects, onlyPhotos } = useAspects(params, slots, total, lead, shape, leadAspect);
  // One art height in every view, whatever its category, so a cover is the same size in Videos,
  // Music or Everything; each is as wide as its shape needs.
  // Each category's own size, unless Settings says one for all (D-198).
  const artHeight = Math.round(cardSizeOf(preferences, sizeKey) * 1.5);
  const heads = useMemo(() => sectionHeads(sections, total), [sections, total]);
  const layout = useMemo(() => {
    const natural = aspects.map((aspect) => Math.round(artHeight * aspect));
    const rows: number[] = [0];
    const rowWidths: number[] = [];
    let used = 0;
    natural.forEach((w, i) => {
      const need = used === 0 ? w : used + GAP + w;
      if (used > 0 && (heads.has(i) || need > Math.max(width, w))) {
        rows.push(i);
        rowWidths.push(used);
        used = w;
      } else {
        used = need;
      }
    });
    rowWidths.push(used);
    rows.push(total);
    const widths = [...natural];
    const heights = rowWidths.map(() => artHeight);
    // Photos only (D-073): every full row is stretched to the view's width, its photos growing
    // together at one height (justified rows); the last row keeps the usual height.
    const MAX = 1.45;
    if (onlyPhotos && width > 0) {
      for (let r = 0; r < rowWidths.length - 1; r++) {
        const from = rows[r];
        const to = rows[r + 1];
        const gaps = GAP * (to - from - 1);
        const scale = Math.min(MAX, (width - gaps) / Math.max(1, rowWidths[r] - gaps));
        heights[r] = Math.round(artHeight * scale);
        let sum = 0;
        for (let i = from; i < to; i++) {
          widths[i] = Math.floor(natural[i] * scale);
          sum += widths[i];
        }
        // Rounding leftovers go to the last photo, so a full row ends exactly at the edge.
        const left = scale < MAX ? Math.max(0, width - gaps - sum) : 0;
        widths[to - 1] += left;
        rowWidths[r] = sum + left + gaps;
      }
    }
    // Every row centered on its own, so rows of different widths (mixed shapes, the last row)
    // don't leave one edge further out than another (D-043).
    const offsets = rowWidths.map((w) => Math.max(0, Math.floor((width - w) / 2)));
    // Each line goes over the row its part starts on.
    const headRows = new Map([...heads].map(([from, section]) => [rows.indexOf(from), section]));
    return { widths, starts: rows, offsets, heights, headRows };
  }, [aspects, onlyPhotos, total, width, artHeight, heads]);
  const rowCount = Math.max(0, layout.starts.length - 1);
  const rowHeight = (index: number) => (layout.heights[index] ?? artHeight) + 44 + GAP + 10 + (layout.headRows.has(index) ? SECTION_HEAD : 0);
  // Light mode draws fewer rows ahead of the scroll.
  const virtualizer = useVirtualizer({ count: rowCount, getScrollElement: () => scroll.current, estimateSize: rowHeight, overscan: preferences.lightMode ? 1 : 3 });
  useEffect(() => virtualizer.measure(), [virtualizer, layout, artHeight]);
  const rows = virtualizer.getVirtualItems();
  const first = rows.length ? layout.starts[rows[0].index] : 0;
  const last = rows.length ? layout.starts[rows[rows.length - 1].index + 1] - 1 : -1;
  useEffect(() => {
    if (last >= first) cache.ensure(first, last);
  }, [cache, first, last]);

  return (
    <div ref={scroll} className="view-scroll">
      <div className="view-canvas" style={{ height: virtualizer.getTotalSize() }}>
        {width > 0 &&
          rows.map((row) => {
            const from = layout.starts[row.index];
            const to = layout.starts[row.index + 1];
            const head = layout.headRows.get(row.index);
            return (
              <Fragment key={row.key}>
              {head && <SectionDivider top={row.start} label={head.label} icon={head.icon} />}
              <div className="grid-row flow" style={{ transform: `translateY(${row.start + (head ? SECTION_HEAD : 0)}px)`, left: layout.offsets[row.index] ?? 0, columnGap: GAP, ["--row" as string]: row.index }}>
                {Array.from({ length: to - from }, (_, k) => {
                  const index = from + k;
                  const item = cache.get(index);
                  const w = layout.widths[index];
                  return item?.collection ? (
                    <CollectionCard key={`c${item.id}`} item={item} width={w} index={index} />
                  ) : item ? (
                    <MediaCard key={index} item={item} index={index} width={w} transitionId={item.id} />
                  ) : (
                    <CardSkeleton key={index} width={w} aspect={w / (layout.heights[row.index] ?? artHeight)} />
                  );
                })}
              </div>
              </Fragment>
            );
          })}
      </div>
    </div>
  );
}
