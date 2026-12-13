import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Marquee } from "../../../components/Marquee";
import { Link } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Check, Heart } from "lucide-react";
import { api, type Blurb, type ItemCard } from "../../../lib/api";
import { itemPath } from "../../../lib/routes";
import { formatLabel } from "../../../lib/format";
import { useCoverShape, usePreferences, cardSizeOf } from "../../../lib/preferences";
import { useSelectable } from "../../../lib/selection";
import { Cover } from "../../../components/common";
import { caseBand, DoneBadge, isFinished } from "../../../components/MediaCard";
import { CollectionDetailRow } from "../../../components/CollectionCard";
import { FilmTag, FormatTag, SourceTag } from "../../../components/SourceTag";
import { CoverPreview } from "../../../components/CoverPreview";
import { ItemQuickMenu } from "../../../components/ItemQuick";
import { useEnsureRows, type ViewProps, SECTION_HEAD, SectionDivider, vt, sectionHeads, foldedAt, useKeptScroll } from "./shared";

/** Blurbs (description, facts) for the items on screen, fetched as they scroll into view. */
function useBlurbs(ids: number[]): Map<number, Blurb> {
  const store = useRef(new Map<number, Blurb>());
  const asked = useRef(new Set<number>());
  const [, rerender] = useState(0);
  const missing = ids.filter((id) => !asked.current.has(id)).join(",");
  useEffect(() => {
    if (!missing) return;
    const timer = window.setTimeout(() => {
      const wanted = missing.split(",").map(Number);
      for (const id of wanted) asked.current.add(id);
      void api.blurbs(wanted).then(
        (list) => {
          for (const blurb of list) store.current.set(blurb.id, blurb);
          rerender((n) => n + 1);
        },
        () => wanted.forEach((id) => asked.current.delete(id)),
      );
    }, 60);
    return () => window.clearTimeout(timer);
  }, [missing]);
  return store.current;
}

function DetailedRow({ item, index, top, height, blurb }: { item: ItemCard; index: number; top: number; height: number; blurb: Blurb | undefined }) {
  const band = caseBand(item);
  const { selecting, checked, props } = useSelectable(item.id, index, item.gameMedia);
  const { shape, aspect } = useCoverShape()(item);
  const progress = item.category === "videos" ? 0 : (item.progress ?? 0);
  const done = item.category !== "videos" && isFinished(item);
  const availability = item.online ? `Online on ${item.source ?? "the web"}` : item.hasDigital ? "Digital" : null;
  return (
    <Link to={itemPath(item)} params={{ id: String(item.id) }} className="detail-row" style={{ top, height }} data-blip {...props}>
      <div className="detail-cover" data-shape={shape} style={{ height: height - 26, aspectRatio: aspect }} {...vt(item.id)}>
        <Cover item={item} />
        <CoverPreview item={item} />
        <SourceTag service={item.source} online={item.online} link={item.link} />
        <FilmTag item={item} />
        {!item.online && <FormatTag item={item} />}
        {band && <div className={`card-case ${band}`}>{band === "bluray" ? "BLU-RAY" : "DVD"}</div>}
        {done && <DoneBadge />}
        {/* Its ⋯, as on a cover in Grid (D-207); not while selecting. */}
        {!selecting && <ItemQuickMenu item={item} />}
        {selecting && (
          <span className={`card-check${checked ? " on" : ""}`} aria-hidden>
            {checked && <Check size={15} strokeWidth={3.2} />}
          </span>
        )}
      </div>
      <div className="detail-body">
        <div className="detail-title">
          <strong>{item.title}</strong>
          {item.isFavorite && <Heart size={15} fill="currentColor" className="detail-heart" aria-label="Favorite" />}
          {item.missing && <span className="chip warning">Missing</span>}
        </div>
        {(item.subtitle || item.year) && <div className="detail-sub"><Marquee text={[item.subtitle, item.year].filter(Boolean).join(" · ")} /></div>}
        <div className="detail-facts">
          <span className="chip">{item.category}</span>
          {item.formats.slice(0, 3).map((format) => (
            <span key={format} className="chip">
              {formatLabel(format)}
            </span>
          ))}
          {blurb?.facts.map((fact) => (
            <span key={fact} className="detail-fact">
              {fact}
            </span>
          ))}
          {availability && <span className="detail-fact">{availability}</span>}
        </div>
        {blurb?.description ? <p className="detail-description">{blurb.description}</p> : blurb && <p className="detail-description none">No description yet.</p>}
      </div>
      {progress > 0 && !done && (
        <div className="detail-progress" title={`${Math.round(progress * 100)}%`}>
          <span style={{ width: `${Math.min(100, progress * 100)}%` }} />
        </div>
      )}
    </Link>
  );
}

/** Rows with big artwork, the description and facts (the brief's "Detailed view"). */
export function DetailedView({ cache, total, sizeKey, sections, onFold, params }: ViewProps) {
  const { preferences } = usePreferences();
  const scroll = useRef<HTMLDivElement>(null);
  useKeptScroll(scroll, "detailed", params);
  const rowHeight = Math.round(cardSizeOf(preferences, sizeKey) * 1.05) + 26;
  const heads = useMemo(() => sectionHeads(sections, total), [sections, total]);
  const folded = useMemo(() => foldedAt(sections, total), [sections, total]);
  const virtualizer = useVirtualizer({ count: total, getScrollElement: () => scroll.current, estimateSize: (i) => (folded(i) ? 0 : rowHeight + 14) + (heads.has(i) ? SECTION_HEAD : 0), overscan: 4 });
  useEffect(() => virtualizer.measure(), [virtualizer, rowHeight, heads, folded]);
  // A folded part's items take no room and aren't drawn; its line stays (D-284).
  const rows = virtualizer.getVirtualItems().filter((row) => !folded(row.index) || heads.has(row.index));
  useEnsureRows(cache, total, 1, rows.filter((row) => !folded(row.index)));
  const blurbs = useBlurbs(rows.map((row) => cache.get(row.index)?.id).filter((id): id is number => id != null && id > 0));
  return (
    <div ref={scroll} className="view-scroll">
      <div className="view-canvas" style={{ height: virtualizer.getTotalSize() }}>
        {rows.map((row) => {
          const item = cache.get(row.index);
          const section = heads.get(row.index);
          const top = row.start + (section ? SECTION_HEAD : 0);
          const line = section && <SectionDivider top={row.start} section={section} onFold={onFold} />;
            if (folded(row.index)) return <Fragment key={row.key}>{line}</Fragment>;
          if (!item) return <Fragment key={row.key}>{line}<div className="detail-row skeleton" style={{ top, height: rowHeight }} /></Fragment>;
          if (item.collection) return <CollectionDetailRow key={`c${item.id}`} item={item} top={top} height={rowHeight} index={row.index} />;
          return (
            <Fragment key={row.key}>
              {line}
              <DetailedRow item={item} index={row.index} top={top} height={rowHeight} blurb={blurbs.get(item.id)} />
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ carousel view (Phase 5)
