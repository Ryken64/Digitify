import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Marquee } from "../../../components/Marquee";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { type ItemCard } from "../../../lib/api";
import { itemPath } from "../../../lib/routes";
import { useCoverShape, usePreferences } from "../../../lib/preferences";
import { actionFor, isTyping } from "../../../lib/shortcuts";
import { useSelectable } from "../../../lib/selection";
import { Cover } from "../../../components/common";
import { caseBand } from "../../../components/MediaCard";
import { CollectionCarouselItem } from "../../../components/CollectionCard";
import { FilmTag, FormatTag, SourceTag } from "../../../components/SourceTag";
import { CoverPreview } from "../../../components/CoverPreview";
import { ItemQuickMenu } from "../../../components/ItemQuick";
import { useSize, type ViewProps, vt, useAspects, leftAt, leaveAt } from "./shared";

/** Covers in a 3D row: the one in front is big, its neighbours turn away. Arrow keys, the wheel,
 * dragging, clicking a cover or the slider move along; Enter or a click on the front cover opens it.
 * Every cover's shape is known before its card loads (from the core), so posters, squares, CDs and
 * horizontal frames keep their places and sizes as they come in. */
export function CarouselView({ cache, total, lead, slots, shape, params, leadAspect }: ViewProps) {
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const shapeOf = useCoverShape();
  const stage = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(stage);
  // The cover it was left on (D-338): back from an item, it's still there.
  const viewKey = JSON.stringify(params);
  const keptKey = `carousel|${viewKey}`;
  const [index, setIndex] = useState(() => leftAt(keptKey));
  // A new sort or filter starts where that view was left, at the beginning if it's new.
  const shownKey = useRef(keptKey);
  useEffect(() => {
    if (shownKey.current !== keptKey) {
      shownKey.current = keptKey;
      setIndex(leftAt(keptKey));
    } else leaveAt(keptKey, index);
  }, [keptKey, index]);
  const last = Math.max(0, total - 1);
  const clamp = useCallback((value: number) => Math.max(0, Math.min(last, Math.round(value))), [last]);
  const go = useCallback((next: number) => setIndex(clamp(next)), [clamp]);
  // Relative moves build on the latest index, so quick presses never get lost.
  const step = useCallback((by: number) => setIndex((current) => clamp(current + by)), [clamp]);
  const current = cache.get(index);
  const latest = useRef(current);
  latest.current = current;
  const { aspects } = useAspects(params, slots, total, lead, shape, leadAspect);

  // A shorter list keeps the index in range.
  useEffect(() => {
    if (index > last) setIndex(last);
    if (total > 0) cache.ensure(Math.max(0, index - 14), Math.min(last, index + 14));
  }, [cache, index, last, total]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event) || (event.target as HTMLElement | null)?.closest?.("[role=dialog], .menu")) return;
      const action = actionFor(event, "library");
      const front = latest.current;
      if (action === "library.carouselPrevious") step(-1);
      else if (action === "library.carouselNext") step(1);
      else if (action === "library.carouselOpen" && front?.collection) void navigate({ to: "/library/$scope", params: { scope: front.category }, search: { collection: front.collection.id } });
      else if (action === "library.carouselOpen" && front) void navigate({ to: itemPath(front), params: { id: String(front.id) } });
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, navigate]);

  // The wheel moves one cover per notch (a trackpad's stream of small deltas adds up to one), and
  // no faster than the covers can turn.
  const wheel = useRef({ sum: 0, at: 0 });
  const onWheel = (event: React.WheelEvent) => {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const w = wheel.current;
    if (Math.sign(delta) !== Math.sign(w.sum)) w.sum = 0;
    w.sum += event.deltaMode === 1 ? delta * 40 : delta;
    const now = performance.now();
    if (Math.abs(w.sum) >= 60 && now - w.at > 110) {
      step(Math.sign(w.sum));
      w.sum = 0;
      w.at = now;
    }
  };
  const coverHeight = Math.max(150, Math.min(460, Math.round(height * 0.68)));
  const spacing = coverHeight * 0.3;
  const widthAt = (i: number) => {
    const item = cache.get(i);
    return coverHeight * (aspects[i] ?? (item ? shapeOf(item).aspect : 2 / 3));
  };
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const onPointerDown = (event: React.PointerEvent) => {
    // The arrows and the slider are buttons of their own, never the start of a drag.
    if (event.button !== 0 || (event.target as HTMLElement).closest("button, input")) return;
    drag.current = { x: event.clientX, from: index, moved: false };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !(event.buttons & 1)) return;
    const dx = event.clientX - d.x;
    if (Math.abs(dx) > 6) d.moved = true;
    // One cover per half a front cover dragged, whatever its shape.
    if (d.moved) go(d.from - dx / Math.max(spacing, widthAt(d.from) * 0.5));
  };
  const onClickCapture = (event: React.MouseEvent) => {
    if (drag.current?.moved && !(event.target as HTMLElement).closest("button, input")) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const reach = Math.min(preferences.lightMode ? 5 : 9, Math.ceil(width / 2 / spacing) + 1);
  const shown: number[] = [];
  for (let i = Math.max(0, index - reach); i <= Math.min(last, index + reach); i++) shown.push(i);
  // Covers keep one height; each sits clear of the one before it by both their turned widths, so a
  // horizontal frame next to a poster or a CD is neither squeezed nor far off.
  const turned = (i: number) => (widthAt(i) * 0.53) / 2;
  const offsets = new Map<number, number>([[index, 0]]);
  for (const side of [-1, 1]) {
    let x = widthAt(index) / 2;
    for (let far = 1; far <= reach; far++) {
      const i = index + side * far;
      if (i < 0 || i > last) break;
      x += far === 1 ? turned(i) + coverHeight * 0.06 : Math.max(spacing, (turned(i - side) + turned(i)) * 0.55);
      offsets.set(i, side * x);
    }
  }
  return (
    <div className="carousel">
      <div
        ref={stage}
        className="carousel-stage"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => {
          // After a drag, the click that follows is swallowed (onClickCapture), then the drag ends.
          if (drag.current?.moved) window.setTimeout(() => (drag.current = null), 0);
          else drag.current = null;
        }}
        onPointerCancel={() => (drag.current = null)}
        onClickCapture={onClickCapture}
      >
        {height > 0 &&
          shown.map((i) => {
            const item = cache.get(i);
            const look = item ? shapeOf(item) : { shape: "book" as const, aspect: aspects[i] ?? 2 / 3 };
            const d = i - index;
            const side = Math.sign(d);
            const far = Math.abs(d);
            const x = offsets.get(i) ?? side * (coverHeight * 0.5 + (far - 1) * spacing);
            const style = {
              "--x": `${x}px`,
              "--z": `${d === 0 ? 90 : -60 - far * 14}px`,
              "--turn": `${d === 0 ? 0 : -side * 58}deg`,
              zIndex: 100 - far,
              opacity: far > reach - 1 ? 0 : 1,
              height: coverHeight,
              width: Math.round(widthAt(i)),
              bottom: Math.max(40, (height - coverHeight) / 2 + 10),
            } as CSSProperties;
            return item?.collection ? (
              <CollectionCarouselItem key={`c${item.id}`} item={item} front={d === 0} style={style} onPick={() => go(i)} />
            ) : item ? (
              <CarouselCover key={i} item={item} index={i} front={d === 0} shape={look.shape} style={style} onPick={() => go(i)} />
            ) : (
              <div key={i} className="carousel-item skeleton" style={style} />
            );
          })}
        <button type="button" className="round-btn carousel-arrow left" aria-label="Previous" disabled={index <= 0} onClick={() => step(-1)}>
          <ChevronLeft size={20} />
        </button>
        <button type="button" className="round-btn carousel-arrow right" aria-label="Next" disabled={index >= last} onClick={() => step(1)}>
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="carousel-info">
        <strong className="carousel-title">{current?.title ?? " "}</strong>
        <span className="carousel-sub"><Marquee text={current ? [current.subtitle, current.year].filter(Boolean).join(" · ") || " " : " "} /></span>
        <div className="carousel-scrub">
          <input
            type="range"
            aria-label="Position in the carousel"
            min={0}
            max={last}
            value={index}
            style={{ "--fill": `${total > 1 ? (index / last) * 100 : 0}%` } as CSSProperties}
            onChange={(event) => go(Number(event.target.value))}
          />
          <span className="carousel-count">
            {(index + 1).toLocaleString()} of {total.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}

function CarouselCover({ item, index, front, shape, style, onPick }: { item: ItemCard; index: number; front: boolean; shape: string; style: CSSProperties; onPick: () => void }) {
  const band = caseBand(item);
  const { selecting, checked, props } = useSelectable(item.id, index, item.gameMedia);
  return (
    <Link
      to={itemPath(item)}
      params={{ id: String(item.id) }}
      className={`carousel-item${front ? " front" : ""}`}
      data-shape={shape}
      style={style}
      {...vt(item.id)}
      title={item.title}
      draggable={false}
      tabIndex={front ? 0 : -1}
      {...props}
      onClick={(event) => {
        // A cover at the side comes to the front first; the front one opens (or is selected).
        if (!front && !selecting) {
          event.preventDefault();
          onPick();
          return;
        }
        (props as { onClick?: (event: React.MouseEvent) => void }).onClick?.(event);
      }}
    >
      <Cover item={item} />
      <CoverPreview item={item} />
      <SourceTag service={item.source} online={item.online} link={item.link} />
      <FilmTag item={item} />
      {!item.online && <FormatTag item={item} />}
      {band && <div className={`card-case ${band}`}>{band === "bluray" ? "BLU-RAY" : "DVD"}</div>}
      {/* The front cover's ⋯, as on a cover in Grid (D-207); not while selecting. */}
      {front && !selecting && <ItemQuickMenu item={item} />}
      {selecting && (
        <span className={`card-check${checked ? " on" : ""}`} aria-hidden>
          {checked && <Check size={15} strokeWidth={3.2} />}
        </span>
      )}
    </Link>
  );
}
