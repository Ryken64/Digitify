import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Check } from "lucide-react";
import { artworkUrl, type ItemCard } from "../../../lib/api";
import { itemPath } from "../../../lib/routes";
import { spineColors } from "../../../lib/color";
import { useCoverShape, usePreferences, cardSizeOf } from "../../../lib/preferences";
import { useSelectable } from "../../../lib/selection";
import { motionAllowed } from "../../reader/chrome";
import { Cover } from "../../../components/common";
import { caseBand } from "../../../components/MediaCard";
import { CollectionShelfItem } from "../../../components/CollectionCard";
import { FilmTag, FormatTag, SourceTag } from "../../../components/SourceTag";
import { CoverPreview } from "../../../components/CoverPreview";
import { ItemQuickMenu } from "../../../components/ItemQuick";
import type { CoverShape } from "../../../lib/api";
import { useWidth, type ViewProps, vt, useAspects, useKeptScroll } from "./shared";

/** A cover's size on a shelf `height` tall: square and round ones are a little lower, horizontal ones lower still. */
/** On a shelf, photos stand at one height, each as wide as it is (D-073). */
const PHOTO_ON_SHELF = 0.78;

function shelfBox(shape: CoverShape | "book", height: number): { height: number; width: number } {
  if (shape === "square" || shape === "disc") return { height: height * 0.78, width: height * 0.78 };
  if (shape === "landscape") return { height, width: height * (16 / 9) };
  return { height, width: height * (2 / 3) };
}

function ShelfItem({ item, index, height }: { item: ItemCard; index: number; height: number }) {
  const band = caseBand(item);
  const { shape, aspect } = useCoverShape()(item);
  const { selecting, checked, props } = useSelectable(item.id, index, item.gameMedia);
  const check = selecting && (
    <span className={`card-check${checked ? " on" : ""}`} aria-hidden>
      {checked && <Check size={15} strokeWidth={3.2} />}
    </span>
  );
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

/** What an item is on a 3D shelf (D-385): a book, a record sleeve, a film's case or a picture's frame. */
type Kind3d = "book" | "sleeve" | "case" | "frame";

function kindOf(item: ItemCard): Kind3d {
  if (item.handler === "book" || item.handler === "comic") return "book";
  if (item.handler === "audio") return "sleeve";
  if (item.handler === "image") return "frame";
  return "case";
}

/** How long an item's press takes when opened, and a book's cover to open (D-388), before its page does. */
const PRESS = 170;
const BOOK_OPENS = 430;

/**
 * An item as a thing on a 3D shelf (D-385): its cover on the front, and sides of its own, a book's
 * spine and pages, a case's edges, a record's sleeve with the record inside. All stand in line, turned
 * alike, each seen in its own perspective so all look the same wherever they are; pointed at, one
 * comes forward and faces you (a record slides out of its sleeve, turning); opened, it's pressed, or
 * a book's cover opens (D-388), then its page comes.
 */
function Shelf3dItem({ item, index, shelf }: { item: ItemCard; index: number; shelf: number }) {
  const navigate = useNavigate();
  const { shape, aspect } = useCoverShape()(item);
  // Its size as on a shelf of covers: a song's sleeve square, a photo as wide as it is.
  const box = item.handler === "image" && item.aspect ? { width: shelf * PHOTO_ON_SHELF * aspect, height: shelf * PHOTO_ON_SHELF } : shelfBox(item.handler === "audio" ? "square" : shape, shelf);
  const width = Math.round(box.width);
  const height = Math.round(box.height);
  const band = caseBand(item);
  const kind = kindOf(item);
  const { selecting, checked, props } = useSelectable(item.id, index, item.gameMedia);
  const link = useRef<HTMLAnchorElement>(null);
  // One depth for each kind of thing, by the shelf's size and not its own, so a shelf of them is even.
  const depth = Math.max(5, Math.round(shelf * { book: 0.12, sleeve: 0.03, frame: 0.045, case: 0.07 }[kind]));
  const spine = kind === "book" ? spineColors(item.coverColor) : band === "bluray" ? { background: "#1d5fb8", color: "#fff" } : band === "dvd" ? { background: "#16181d", color: "#eee" } : null;
  const check = selecting && (
    <span className={`card-check${checked ? " on" : ""}`} aria-hidden>
      {checked && <Check size={15} strokeWidth={3.2} />}
    </span>
  );
  // Opened: its small animation first, unless motion is off, or a modifier asks for something else.
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if ("onClick" in props) props.onClick?.(event);
    if (event.defaultPrevented || selecting || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !motionAllowed()) return;
    event.preventDefault();
    const el = link.current;
    if (!el || el.classList.contains("opening")) return;
    el.classList.add("opening");
    window.setTimeout(() => {
      void navigate({ to: itemPath(item), params: { id: String(item.id) } });
      // Still here if the page didn't come: back to how it was.
      window.setTimeout(() => el.classList.remove("opening"), 600);
    }, kind === "book" ? BOOK_OPENS : PRESS);
  };
  const style = { width, height, "--w": `${width}px`, "--h": `${height}px`, "--d": `${depth}px` } as CSSProperties;
  return (
    <Link ref={link} to={itemPath(item)} params={{ id: String(item.id) }} className="shelf-item shelf3d-item" style={{ perspective: width * 8 }} title={item.title} data-blip {...props} onClick={open}>
      <span className="shadow3d" aria-hidden />
      <div className="obj3d" data-kind={kind} data-band={band ?? undefined} style={style}>
        {kind === "sleeve" && (
          <div className="vinyl" aria-hidden>
            <div className="vinyl-disc">{item.coverKey && <span className="vinyl-label" style={{ backgroundImage: `url("${artworkUrl(item.coverKey)}")` }} />}</div>
          </div>
        )}
        {/* A book's first page, or a comic's, seen as its cover opens. */}
        {kind === "book" && <div className={`face face-page${item.handler === "comic" ? " panels" : ""}`} aria-hidden />}
        <div className="face face-front" {...vt(item.id)}>
          <Cover item={item} />
          <CoverPreview item={item} />
          <SourceTag service={item.source} online={item.online} link={item.link} />
          <FilmTag item={item} />
          {!item.online && <FormatTag item={item} />}
          {band && <div className={`card-case ${band}`}>{band === "bluray" ? "BLU-RAY" : "DVD"}</div>}
          {!selecting && <ItemQuickMenu item={item} />}
        </div>
        <div className="face face-left" style={spine ?? undefined}>
          {kind === "book" && depth >= 14 && <span>{item.title}</span>}
        </div>
        <div className="face face-right" />
        <div className="face face-top" />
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
  // Things with depth on shelves seen in perspective (D-385), each with room for its sides.
  const threeD = preferences.shelfStyle === "3d";
  // The room each item is given beside it (as ever 16 for covers).
  const gap = threeD ? 28 : 16;
  const height = Math.round(cardSizeOf(preferences, sizeKey) * 1.4);
  const { aspects, hasPhotos, ready } = useAspects(params, slots, total, lead, shape, leadAspect);
  // Shelves fill with as many items as fit at their usual width (album covers are square, shown at
  // 78% of the height; books and films 2:3) and sit centered. When a shelf mixing
  // categories comes out a little wide, its items narrow slightly (see .shelf-item) rather than
  // anything being cut at the edge.
  const cover = shelfBox(square ? "square" : shape, height).width;
  const slot = Math.ceil(cover) + gap;
  const perShelf = Math.max(1, Math.floor((width - 50 + gap) / slot));
  const shelfHeight = height + 22 + 12 + 26;
  // With photos (D-073) each shelf holds as many as fit by their own widths; otherwise the same
  // number on every shelf.
  const starts = useMemo(() => {
    if (!hasPhotos || width <= 0) return null;
    const room = width - 50 + gap;
    const out = [0];
    let used = 0;
    aspects.forEach((aspect, i) => {
      const w = Math.round(height * PHOTO_ON_SHELF * aspect) + gap;
      if (used > 0 && used + w > room) {
        out.push(i);
        used = 0;
      }
      used += w;
    });
    out.push(total);
    return out;
  }, [hasPhotos, width, aspects, height, total, gap]);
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
    <div
      ref={scroll}
      className={`view-scroll shelves shelves-${preferences.shelfLook}${threeD ? " shelves-3d" : ""}`}
    >
      <div className="view-canvas" style={{ height: virtualizer.getTotalSize() + 8 }}>
        {/* Once the shapes are known, so photos' shelves never fill one way and then another (D-258). */}
        {ready && rows.map((row) => (
          <div
            key={row.key}
            className={`shelf${row.index === 0 ? " first" : ""}${row.index === shelves - 1 ? " last" : ""}`}
            data-row={row.index}
            style={{ top: row.start, height: shelfHeight, paddingTop: 22 }}
          >
            {/* The shelf's top going back, behind what stands on it (D-385). */}
            {threeD && <div className="shelf-board" style={{ top: 22 + height - 18 }} aria-hidden />}
            <div className="shelf-items" style={{ height, gap }}>
              {Array.from({ length: range(row.index)[1] - range(row.index)[0] }, (_, i) => {
                const index = range(row.index)[0] + i;
                if (index >= total) return null;
                const item = cache.get(index);
                if (item?.collection) return <CollectionShelfItem key={`c${item.id}`} item={item} height={height * 0.78} index={index} />;
                if (item && threeD) return <Shelf3dItem key={index} item={item} index={index} shelf={height} />;
                return item ? <ShelfItem key={index} item={item} index={index} height={height} /> : null;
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
