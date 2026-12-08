import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { api, type Handler } from "../../lib/api";
import { Cover } from "../../components/common";
import { DoneBadge } from "../../components/MediaCard";
import { useCoverShape } from "../../lib/preferences";

/** The row's one height, whatever the Library's cover size (D-256). */
const HEIGHT = 138;

/**
 * The other volumes of the item's series, in reading order (D-019). All one height, small; each
 * cover in its own shape as the Library shows it (a disc, a poster, a wide video, a photo's
 * proportions) and framed as it was set (D-256).
 */
export function SeriesPanel({ itemId, handler, category }: { itemId: number; handler: Handler; category: string }) {
  const series = useQuery({ queryKey: ["series", itemId], queryFn: () => api.seriesGet(itemId) });
  const shapeOf = useCoverShape();
  if (!series.data) return null;
  const { name, entries, index } = series.data;
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>In this series</h2>
        <span className="muted">
          {name} · {index + 1} of {entries.length}
        </span>
      </div>
      <div className="series-strip">
        {entries.map((entry, position) => {
          const own = entry.handler ?? handler;
          const { shape, aspect } = shapeOf({ handler: own, category: entry.category ?? category, coverShape: entry.coverShape, aspect: entry.aspect });
          const width = Math.round(HEIGHT * aspect);
          return (
            <Link
              key={entry.id}
              to="/item/$id"
              params={{ id: String(entry.id) }}
              className="series-entry"
              style={{ flexBasis: width, width }}
              aria-current={position === index ? "page" : undefined}
              title={entry.title}
            >
              <div className="series-cover" data-shape={shape} style={{ aspectRatio: String(aspect), width, height: HEIGHT }}>
                <Cover item={{ title: entry.title, coverKey: entry.coverKey, coverView: entry.coverView, handler: own, id: entry.id, formats: entry.format ? [entry.format] : undefined }} />
                {entry.completed ? (
                  <DoneBadge size={11} />
                ) : (
                  entry.progress != null &&
                  entry.progress > 0 && <span className="series-progress" style={{ "--fill": `${entry.progress * 100}%` } as CSSProperties} />
                )}
              </div>
              <span>{entry.label ?? entry.title}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** A page-based book's chapters, each opening the reader where it starts. */
export function ChaptersPanel({ itemId }: { itemId: number }) {
  const chapters = useQuery({ queryKey: ["chapters", itemId], queryFn: () => api.chaptersGet(itemId) });
  if (!chapters.data?.length) return null;
  return (
    <section className="panel">
      <h2>Chapters</h2>
      <ol className="tracks">
        {chapters.data.map((chapter, index) => (
          <li key={`${chapter.page}:${index}`} style={{ paddingLeft: chapter.depth * 16 }}>
            <span className="no">{index + 1}</span>
            <Link to="/read/$id" params={{ id: String(itemId) }} search={{ page: chapter.page }} className="chapter-link">
              {chapter.title || "Untitled"}
            </Link>
            <span className="muted">p. {chapter.page + 1}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
