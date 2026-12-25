import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Cloud, Gamepad2, HardDrive, Server } from "lucide-react";
import { api, type ItemCard, type QueryParams, type SaidShape } from "../../../lib/api";
import { coverShapeOf, FILMS, SHAPE_ASPECT, usePreferences } from "../../../lib/preferences";
import type { CoverShape } from "../../../lib/api";

export const GAP = 22;

/** Where each Library view was left (D-338): its scroll, or the carousel's cover, by its layout and
 *  what it shows. Kept while Digitify runs, so coming back from an item finds the view as it was. */
const LEFT_AT = new Map<string, number>();
/** How long a view coming back keeps putting itself where it was left, as its rows take their sizes. */
const RETURN_FOR = 1500;

export function leftAt(key: string): number {
  return LEFT_AT.get(key) ?? 0;
}
export function leaveAt(key: string, value: number) {
  LEFT_AT.set(key, value);
}

/**
 * A view's scroll kept (D-338): it's noted as you scroll, and when the view is drawn again (back from
 * an item, a game, another page) it goes back there once its rows are tall enough, unless you scroll
 * first. A new sort, filter or find is another view, and starts at the top.
 */
export function useKeptScroll(ref: React.RefObject<HTMLElement | null>, layout: string, params: unknown) {
  const key = `${layout}|${JSON.stringify(params)}`;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const target = leftAt(key);
    let returning = target > 0;
    const began = performance.now();
    let frame = 0;
    const settle = () => {
      if (!returning) return;
      if (element.scrollHeight - element.clientHeight >= target - 1 && Math.abs(element.scrollTop - target) > 1) element.scrollTop = target;
      if (performance.now() - began > RETURN_FOR) returning = false;
      else frame = requestAnimationFrame(settle);
    };
    if (returning) settle();
    // Your own wheel, drag, touch or key ends the return at once.
    const stop = () => {
      returning = false;
      cancelAnimationFrame(frame);
    };
    const onScroll = () => {
      if (!returning) leaveAt(key, element.scrollTop);
    };
    const inputs = ["wheel", "pointerdown", "touchstart", "keydown"] as const;
    inputs.forEach((name) => element.addEventListener(name, stop, { passive: true }));
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      stop();
      inputs.forEach((name) => element.removeEventListener(name, stop));
      element.removeEventListener("scroll", onScroll);
    };
  }, [ref, key]);
}

export function useSize(ref: React.RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measured at once (not only when the observer first reports), so a new layout draws complete
    // in its first frame, which is what a view transition captures.
    const style = getComputedStyle(el);
    const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    setSize({ width: el.clientWidth - padX, height: el.clientHeight - padY });
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  return useSize(ref).width;
}

/** What a view shows, by position: a page cache, possibly led by collections. */
export interface CardSource {
  get(index: number): ItemCard | undefined;
  ensure(first: number, last: number): void;
}

/** Item aspects with the collections' (square, as playlists and artists, D-185) put in at their places. */
function withSlots(slots: number[], total: number, itemAspects: number[], leadAspect = 1): number[] {
  const out: number[] = [];
  const places = new Set(slots);
  let next = 0;
  for (let i = 0; i < total; i++) out.push(places.has(i) ? leadAspect : (itemAspects[next++] ?? itemAspects[itemAspects.length - 1] ?? 2 / 3));
  return out;
}

/** Keeps the pages for the rendered rows loaded. */
export function useEnsureRows(cache: CardSource, total: number, perRow: number, rows: { index: number }[]) {
  const first = rows.length ? rows[0].index * perRow : 0;
  const last = rows.length ? Math.min(total, (rows[rows.length - 1].index + 1) * perRow) - 1 : -1;
  useEffect(() => {
    if (last >= first) cache.ensure(first, last);
  }, [cache, first, last]);
}

export interface ViewProps {
  cache: CardSource;
  total: number;
  /** How many collections the view holds. */
  lead: number;
  /** Where they stand (D-036). */
  slots: number[];
  square: boolean;
  /** The view's usual cover shape (an item may have its own). */
  shape: CoverShape | "book";
  params: Omit<QueryParams, "offset" | "limit">;
  /** Where its cover size is kept: its media's, or its Collections tab's own (D-245). */
  sizeKey: string;
  /** Where each later part starts, below a line: the online items in Music and Videos under All
      (D-183), the copies on your network and the streaming services' in Movies & Series (D-242). */
  sections?: ViewSection[] | null;
  /** A part's line pressed: folded away or shown again (D-284). */
  onFold?: (label: string) => void;
  /** The lead cards' proportions: collections, playlists and artists square (D-185). */
  leadAspect?: number;
}

/** A part of a view below a line: where it starts, what the line says, and its symbol. */
export interface ViewSection {
  from: number;
  label: string;
  /** On this computer, on a server on your network, or online (D-242, D-247). */
  icon: SectionIcon;
  /** How many it holds, shown on its line (D-284). */
  count?: number;
  /** Folded away: its line stays, its items don't show (D-284). */
  folded?: boolean;
}

type SectionIcon = "digital" | "server" | "online" | "game";
const SECTION_ICONS = { digital: HardDrive, server: Server, online: Cloud, game: Gamepad2 };

/** The height of a section's line (Digital, Server or Online) above its first item. */
export const SECTION_HEAD = 46;

/** The lines a view draws, by the item they stand above. */
export function sectionHeads(sections: ViewSection[] | null | undefined, total: number): Map<number, ViewSection> {
  return new Map((sections ?? []).filter((s) => s.from >= 0 && s.from < total).map((s) => [s.from, s]));
}

/** Whether an item stands in a folded part (D-284), by its place in the view. */
export function foldedAt(sections: ViewSection[] | null | undefined, total: number): (index: number) => boolean {
  const ranges = (sections ?? []).map((section, i, all) => ({ from: section.from, to: all[i + 1]?.from ?? total, folded: !!section.folded })).filter((r) => r.folded);
  return (index) => ranges.some((r) => index >= r.from && index < r.to);
}

/**
 * A section's line: its symbol, its name, how many, and a rule across the view (D-183, D-242,
 * D-247). Pressed, it folds its part away and shows it again (D-284), as Arcade's list does.
 */
export function SectionDivider({ top, section, onFold }: { top: number; section: ViewSection; onFold?: (label: string) => void }) {
  const Icon = SECTION_ICONS[section.icon];
  return (
    <div className="section-divider" style={{ transform: `translateY(${top}px)` }} role="heading" aria-level={2}>
      <button
        type="button"
        className="section-fold"
        aria-expanded={!section.folded}
        title={section.folded ? `Show ${section.label}` : `Fold ${section.label}`}
        onClick={() => onFold?.(section.label)}
        disabled={!onFold}
      >
        <ChevronRight size={15} strokeWidth={2.6} className="section-chevron" aria-hidden />
        <Icon size={16} strokeWidth={2.4} aria-hidden />
        <span>{section.label}</span>
        {section.count != null && <span className="count">{section.count.toLocaleString()}</span>}
      </button>
    </div>
  );
}

/** Marks a cover with its item, so a layout change can move it from its old place to its new one. */
export const vt = (id: number) => ({ "data-vt": id });

const SHAPE_CODES: Record<string, SaidShape> = { s: "square", d: "disc", p: "poster", l: "landscape", t: "tall" };
const HANDLER_CODES: Record<string, string> = { b: "book", c: "comic", v: "video", m: "video", a: "audio", g: "generic", i: "image" };

/** The aspect of each item in a view, in view order, from the core's two-letter codes (`m` is Movies & Series). */
function aspectsOf(codes: string, total: number, fallback: number, defaults: Parameters<typeof coverShapeOf>[1]): number[] {
  const aspects: number[] = [];
  for (let i = 0; i < total; i++) {
    const code = codes[i * 2];
    const handler = HANDLER_CODES[code];
    aspects.push(
      handler ? SHAPE_ASPECT[coverShapeOf({ handler, category: code === "m" ? FILMS : null, coverShape: SHAPE_CODES[codes[i * 2 + 1]] ?? null }, defaults)] : fallback,
    );
  }
  return aspects;
}

/**
 * Every card's proportions in view order (collections at their places): its kind's cover shape, or
 * a photo's own width / height (D-073). `onlyPhotos` when the view holds photos and nothing else,
 * so they can be laid out in justified rows.
 */
export function useAspects(params: ViewProps["params"], slots: number[], total: number, lead: number, shape: ViewProps["shape"], leadAspect?: number) {
  const { preferences } = usePreferences();
  const shapes = useQuery({ queryKey: ["shapes", params], queryFn: () => api.queryShapes(params), staleTime: 30_000 });
  const photos = useQuery({ queryKey: ["aspects", params], queryFn: () => api.queryAspects(params), staleTime: 30_000 });
  return useMemo(() => {
    const count = total - lead;
    // Shapes and photos' own sizes read for the items as they were (one just added, say) would give
    // every item after it the one before's: until they're read again for these, none is used (D-233).
    const codes = shapes.data?.length === count * 2 ? shapes.data : "";
    const base = aspectsOf(codes, count, SHAPE_ASPECT[shape], preferences.coverShapes);
    const own = photos.data?.length === count ? photos.data : [];
    const merged = base.map((a, i) => (own[i] > 0 ? own[i] : a));
    let onlyPhotos = count > 0 && codes.length >= count * 2;
    let hasPhotos = false;
    for (let i = 0; i < count; i++) {
      if (codes[i * 2] === "i") hasPhotos = true;
      else onlyPhotos = false;
    }
    // Ready once both have answered (or failed) at least once (D-258): until then the covers would
    // be laid out in the category's usual shape, and move as soon as the real ones came.
    const ready = !shapes.isPending && !photos.isPending;
    return { aspects: withSlots(slots, total, merged, leadAspect), onlyPhotos, hasPhotos, ready };
  }, [shapes.data, photos.data, shapes.isPending, photos.isPending, total, lead, slots, shape, preferences.coverShapes, leadAspect]);
}
