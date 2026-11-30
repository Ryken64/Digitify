import type { ReactNode } from "react";
import { Marquee } from "../../components/Marquee";
import { framedStyle } from "../../components/common";
import { artworkUrl, type CoverView } from "../../lib/api";

/** A cover on a collection's card: its picture, and how it was framed for its item (D-184). */
export interface BpCover {
  key: string;
  view?: CoverView | null;
}

/**
 * A collection as a big card in Big Picture (D-149), for Library's and Arcade's collections and
 * Music's playlists and artists alike: up to four of its covers, framed as they were set (D-185), its
 * kind on a tag at the top left as in the regular app (D-185), its name, and what it holds. A opens it.
 */
export function BpCollectionCard({ name, detail, covers, icon, tag, badge, autofocus, onOpen }: { name: string; detail: string; covers: BpCover[]; icon: ReactNode; tag?: { icon: ReactNode; label: string; tone?: string }; badge?: ReactNode; autofocus?: boolean; onOpen: () => void }) {
  const shown = covers.filter((cover, i) => covers.findIndex((other) => other.key === cover.key) === i).slice(0, 4);
  return (
    <button type="button" className="bp-collection" data-bp-focus data-bp-autofocus={autofocus || undefined} onClick={onOpen}>
      <span className={`mosaic bp-collage n${shown.length}`} aria-hidden>
        {shown.length === 0 ? (
          <span className="bp-collage-empty">{icon}</span>
        ) : (
          shown.map((cover) => (
            <span key={cover.key} className="mosaic-cell">
              <img src={artworkUrl(cover.key, "thumb")} alt="" loading="lazy" decoding="async" draggable={false} style={cover.view && cover.view.key === cover.key ? framedStyle(cover.view) : undefined} />
            </span>
          ))
        )}
        {tag && (
          <span className={`bp-collection-tag${tag.tone ? ` ${tag.tone}` : ""}`}>
            {tag.icon} {tag.label}
          </span>
        )}
      </span>
      <span className="bp-collection-name">
        <Marquee hover text={name} />
      </span>
      <span className="bp-collection-detail">
        {detail}
        {badge}
      </span>
    </button>
  );
}
