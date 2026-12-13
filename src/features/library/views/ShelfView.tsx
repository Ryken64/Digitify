import { useEffect, useMemo, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Check } from "lucide-react";
import { type ItemCard } from "../../../lib/api";
import { itemPath } from "../../../lib/routes";
import { spineColors } from "../../../lib/color";
import { useCoverShape, usePreferences, cardSizeOf } from "../../../lib/preferences";
import { useSelectable } from "../../../lib/selection";
import { Cover } from "../../../components/common";
import { caseBand } from "../../../components/MediaCard";
import { CollectionShelfItem } from "../../../components/CollectionCard";
import { FilmTag, FormatTag, SourceTag } from "../../../components/SourceTag";
import { CoverPreview } from "../../../components/CoverPreview";
import { ItemQuickMenu } from "../../../components/ItemQuick";
import type { CoverShape } from "../../../lib/api";
import { useWidth, type ViewProps, vt, useAspects, useKeptScroll } from "./shared";

/** Stable pseudo-random number in [0, 1) per item, for spine widths and heights. */
function jitter(id: number, salt: number): number {
  const x = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** A cover's size on a shelf `height` tall: square and round ones are a little lower, horizontal ones lower still. */
/** On a shelf, photos stand at one height, each as wide as it is (D-073). */
const PHOTO_ON_SHELF = 0.78;

function shelfBox(shape: CoverShape | "book", height: number): { height: number; width: number } {
  if (shape === "square" || shape === "disc") return { height: height * 0.78, width: height * 0.78 };
  if (shape === "landscape") return { height, width: height * (16 / 9) };
  return { height, width: height * (2 / 3) };
}

function ShelfItem({ item, index, height, spines }: { item: ItemCard; index: number; height: number; spines: boolean }) {
  const band = caseBand(item);
  const { shape, aspect } = useCoverShape()(item);
  const { selecting, checked, props } = useSelectable(item.id, index, item.gameMedia);
  const check = selecting && (
    <span className={`card-check${checked ? " on" : ""}`} aria-hidden>
      {checked && <Check size={15} strokeWidth={3.2} />}
    </span>
  );
  if (spines && item.handler !== "audio") {
    const colors = spineColors(item.coverColor);
    const width = Math.round(height * (0.14 + jitter(item.id, 1) * 0.1));
    const spineHeight = Math.round(height * (0.86 + jitter(item.id, 2) * 0.14));
    return (
      <Link to={itemPath(item)} params={{ id: String(item.id) }} className="shelf-item" title={item.title} data-blip {...props}>
        <div className="spine" style={{ width, height: spineHeight, ...colors }} {...vt(item.id)}>
          <span>{item.title}</span>
        </div>
        {/* Its ⋯, as on a cover in Grid (D-207), at the top of its spine; not while selecting. */}
        {!selecting && <ItemQuickMenu item={item} />}
        {check}
      </Link>
    );
  }
  return (
    <Link to={itemPath(item)} params={{ id: String(item.id) }} className="shelf-item" title={item.title} data-blip {...props}>
      {/* Sized by width: if a full shelf narrows its covers, they shrink whole and keep their shape. */}
      <div className="shelf-cover" data-shape={shape} style={{ width: item.handler === "image" && item.aspect ? Math.round(height * PHOTO_ON_SHELF * aspect) : shelfBox(shape, height).width, aspectRatio: aspect, position: "relative" }} {...vt(item.id)}>
        <Cover item={item} />
        <CoverPreview item={item} />
        <SourceTag service={item.source} online={item.online} link={item.link} />
        <FilmTag item={item} />
        {!item.online && <FormatTag item={item} />}
        {band && <div className={`card-case ${band}`}>{band === "bluray" ? "BLU-RAY" : "DVD"}</div>}
        {!selecting && <ItemQuickMenu item={item} />}
      </div>
      {check}
    </Link>
  );
}

export function ShelfView({ cache, total, lead, slots, square, shape, params, sizeKey, leadAspect }: ViewProps) {
  const { preferences } = usePreferences();
  const scroll = useRef<HTMLDivElement>(null);
  useKeptScroll(scroll, "shelf", params);
  const width = useWidth(scroll);
  const spines = preferences.shelfStyle === "spines";
  const height = Math.round(cardSizeOf(preferences, sizeKey) * 1.4);
  const { aspects, hasPhotos, ready } = useAspects(params, slots, total, lead, shape, leadAspect);
  // Shelves fill with as many items as fit at their usual width (album covers are square, shown at
  // 78% of the height; books and films 2:3; spines vary) and sit centered. When a shelf mixing
  // categories comes out a little wide, its items narrow slightly (see .shelf-item) rather than
  // anything being cut at the edge.
  const cover = shelfBox(square ? "square" : shape, height).width;
  const slot = (spines && !square ? Math.round(height * 0.2) + 4 : Math.ceil(cover)) + (spines && !square ? 0 : 16);
  const perShelf = Math.max(1, Math.floor((width - 50 + 16) / slot));
  const shelfHeight = height + 22 + 12 + 26;
  // With photos (D-073) each shelf holds as many as fit by their own widths; otherwise the same
  // number on every shelf.
  const starts = useMemo(() => {
    if (!hasPhotos || spines || width <= 0) return null;
    const room = width - 50 + 16;
    const out = [0];
    let used = 0;
    aspects.forEach((aspect, i) => {
      const w = Math.round(height * PHOTO_ON_SHELF * aspect) + 16;
      if (used > 0 && used + w > room) {
        out.push(i);
        used = 0;
      }
      used += w;
    });
    out.push(total);
    return out;
  }, [hasPhotos, spines, width, aspects, height, total]);
  const shelves = starts ? starts.length - 1 : Math.ceil(total / perShelf);
  const range = (shelf: number) => (starts ? [starts[shelf], starts[shelf + 1]] : [shelf * perShelf, Math.min(total, (shelf + 1) * perShelf)]);
  const virtualizer = useVirtualizer({ count: shelves, getScrollElement: () => scroll.current, estimateSize: () => shelfHeight, overscan: 2 });
  useEffect(() => virtualizer.measure(), [virtualizer, shelfHeight, starts]);
  const rows = virtualizer.getVirtualItems();
  const firstShown = rows.length ? range(rows[0].index)[0] : 0;
  const lastShown = rows.length ? range(rows[rows.length - 1].index)[1] - 1 : -1;
  useEffect(() => {
    if (lastShown >= firstShown) cache.ensure(firstShown, lastShown);
  }, [cache, firstShown, lastShown]);

  return (
    <div ref={scroll} className={`view-scroll shelves shelves-${preferences.shelfLook}`}>
      <div className="view-canvas" style={{ height: virtualizer.getTotalSize() + 8 }}>
        {/* Once the shapes are known, so photos' shelves never fill one way and then another (D-258). */}
        {ready && rows.map((row) => (
          <div
            key={row.key}
            className={`shelf${row.index === 0 ? " first" : ""}${row.index === shelves - 1 ? " last" : ""}`}
            data-row={row.index}
            style={{ top: row.start, height: shelfHeight, paddingTop: 22 }}
          >
            <div className="shelf-items" style={{ height, gap: spines ? 4 : 16 }}>
              {Array.from({ length: range(row.index)[1] - range(row.index)[0] }, (_, i) => {
                const index = range(row.index)[0] + i;
                if (index >= total) return null;
                const item = cache.get(index);
                if (item?.collection) return <CollectionShelfItem key={`c${item.id}`} item={item} height={height * 0.78} index={index} />;
                return item ? <ShelfItem key={index} item={item} index={index} height={height} spines={spines} /> : null;
              })}
            </div>
            <div className="shelf-plank" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ detailed view (Phase 5)
