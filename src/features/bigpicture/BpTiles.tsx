import { useEffect, useRef, useState, type ReactNode } from "react";
import { Marquee } from "../../components/Marquee";
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Heart } from "lucide-react";
import { type ItemCard } from "../../lib/api";
import { useCoverShape } from "../../lib/preferences";
import { FilmTag, FormatTag, SourceTag, sourceProps } from "../../components/SourceTag";
import { CoverPreview } from "../../components/CoverPreview";
import { Cover } from "../../components/common";
import { ProgressMark } from "../../components/MediaCard";

/**
 * A cover tile; selecting it opens the item. It's exactly as wide as its cover's shape at `height`,
 * so the art is never stretched or cropped differently from the rest of the app.
 */
export function Tile({ item, autofocus, height = 300 }: { item: ItemCard; autofocus?: boolean; height?: number }) {
  const navigate = useNavigate();
  const { shape, aspect } = useCoverShape()(item);
  const width = Math.round(height * aspect);
  return (
    <button
      type="button"
      className="bp-tile"
      style={{ width }}
      data-bp-focus
      data-bp-autofocus={autofocus || undefined}
      data-item={item.id}
      data-favorite={item.isFavorite || undefined}
      onClick={() => void navigate({ to: "/bp", search: { screen: "item", id: item.id } })}
    >
      <span className="bp-tile-art" data-shape={shape} style={{ width, height }} {...sourceProps(item.source)}>
        <Cover item={item} size="cover" />
        <CoverPreview item={item} />
        <SourceTag service={item.source} online={item.online} />
        <FilmTag item={item} />
        {!item.online && <FormatTag item={item} />}
        {item.isFavorite && <Heart className="bp-tile-fav" size={22} fill="currentColor" aria-label="Favorite" />}
        <ProgressMark item={item} className="bp-tile-progress" />
      </span>
      <span className="bp-tile-title">
        <Marquee hover text={item.title} />
      </span>
    </button>
  );
}

/**
 * A row that scrolls sideways, with arrows at its ends for the mouse and the cursor (the selection
 * scrolls it by itself). An arrow shows only while there's more that way.
 */
export function Scroller({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ left: false, right: false });
  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const update = () => setEnds({ left: row.scrollLeft > 4, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 4 });
    update();
    row.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => {
      row.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  const by = (direction: number) => ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="bp-scroller">
      <div ref={ref} className="bp-row-items">
        {children}
      </div>
      {ends.left && (
        <button type="button" className="bp-round bp-arrow left" aria-label="Scroll left" onClick={() => by(-1)}>
          <ChevronLeft size={30} />
        </button>
      )}
      {ends.right && (
        <button type="button" className="bp-round bp-arrow right" aria-label="Scroll right" onClick={() => by(1)}>
          <ChevronRight size={30} />
        </button>
      )}
    </div>
  );
}

export function Row({ title, items, first, height }: { title: ReactNode; items: ItemCard[]; first?: boolean; height?: number }) {
  if (!items.length) return null;
  return (
    <section className="bp-row">
      <h2>{title}</h2>
      <Scroller>
        {items.map((item, index) => (
          <Tile key={item.id} item={item} height={height} autofocus={first && index === 0} />
        ))}
      </Scroller>
    </section>
  );
}
