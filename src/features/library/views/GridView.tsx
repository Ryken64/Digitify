import { Fragment, useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { usePreferences, cardSizeOf } from "../../../lib/preferences";
import { CardSkeleton, MediaCard } from "../../../components/MediaCard";
import { CollectionCard } from "../../../components/CollectionCard";
import { blockLeft, justifyRows } from "../../../lib/gridBlock";
import { GAP, useWidth, type ViewProps, SECTION_HEAD, SectionDivider, useAspects, sectionHeads, foldedAt, useKeptScroll } from "./shared";

/**
 * Covers in rows of the same height: vertical, square, round and horizontal covers sit side by side
 * at one height, each as wide as its shape needs (the view's kinds and shapes come from the core,
 * so every row is known before its cards load).
 */
export function GridView({ cache, total, lead, slots, shape, params, sizeKey, sections, onFold, leadAspect }: ViewProps) {
  const { preferences } = usePreferences();
  const scroll = useRef<HTMLDivElement>(null);
  const width = useWidth(scroll);
  useKeptScroll(scroll, "grid", params);
  const { aspects, ready } = useAspects(params, slots, total, lead, shape, leadAspect);
  // One art height in every view, whatever its category, so a cover is the same size in Videos,
  // Music or Everything; each is as wide as its shape needs.
  // Each category's own size, unless Settings says one for all (D-198).
  const artHeight = Math.round(cardSizeOf(preferences, sizeKey) * 1.5);
  const heads = useMemo(() => sectionHeads(sections, total), [sections, total]);
  const folded = useMemo(() => foldedAt(sections, total), [sections, total]);
  const layout = useMemo(() => {
    const natural = aspects.map((aspect) => artHeight * aspect);
    // Rows that fill the width (D-259): each full row a little bigger or smaller than the chosen
    // size, taking one cover more or not, whichever is nearer it; the last row of each part keeps
    // the size above and starts at the left. Photos' rows did this alone before (D-073), and every
    // row was centered on its own until D-258.
    const { starts, scales, widths, rowWidths } = justifyRows(natural, new Set(heads.keys()), Math.floor(width), GAP);
    const heights = scales.map((scale) => Math.round(artHeight * scale));
    // Centered as one block when no row is full (a few covers start where a full row would).
    const left = blockLeft(rowWidths, widths, width, GAP);
    const offsets = rowWidths.map(() => left);
    // Each line goes over the row its part starts on.
    const headRows = new Map([...heads].map(([from, section]) => [starts.indexOf(from), section]));
    return { widths, starts, offsets, heights, headRows };
  }, [aspects, width, artHeight, heads]);
  const rowCount = Math.max(0, layout.starts.length - 1);
  // A folded part's rows take no room; its line keeps its own (D-284).
  const rowFolded = (index: number) => folded(layout.starts[index]);
  const rowHeight = (index: number) => (rowFolded(index) ? 0 : (layout.heights[index] ?? artHeight) + 44 + GAP + 10) + (layout.headRows.has(index) ? SECTION_HEAD : 0);
  // Light mode draws fewer rows ahead of the scroll.
  const virtualizer = useVirtualizer({ count: rowCount, getScrollElement: () => scroll.current, estimateSize: rowHeight, overscan: preferences.lightMode ? 1 : 3 });
  useEffect(() => virtualizer.measure(), [virtualizer, layout, artHeight, folded]);
  const rows = virtualizer.getVirtualItems().filter((row) => !rowFolded(row.index) || layout.headRows.has(row.index));
  const loading = rows.filter((row) => !rowFolded(row.index));
  const first = loading.length ? layout.starts[loading[0].index] : 0;
  const last = loading.length ? layout.starts[loading[loading.length - 1].index + 1] - 1 : -1;
  useEffect(() => {
    if (last >= first) cache.ensure(first, last);
  }, [cache, first, last]);

  return (
    <div ref={scroll} className="view-scroll">
      <div className="view-canvas" style={{ height: virtualizer.getTotalSize() }}>
        {/* Drawn once the covers' shapes are known, so they never show in the category's usual
            shape first and move a frame later (D-258). */}
        {width > 0 &&
          ready &&
          rows.map((row) => {
            const from = layout.starts[row.index];
            const to = layout.starts[row.index + 1];
            const head = layout.headRows.get(row.index);
            return (
              <Fragment key={row.key}>
              {head && <SectionDivider top={row.start} section={head} onFold={onFold} />}
              {!rowFolded(row.index) && <div className="grid-row flow" style={{ transform: `translateY(${row.start + (head ? SECTION_HEAD : 0)}px)`, left: layout.offsets[row.index] ?? 0, columnGap: GAP, ["--row" as string]: row.index }}>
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
              </div>}
              </Fragment>
            );
          })}
      </div>
    </div>
  );
}
