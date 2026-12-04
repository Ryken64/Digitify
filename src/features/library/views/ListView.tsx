import { Fragment, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Check } from "lucide-react";
import { type ItemCard } from "../../../lib/api";
import { itemPath } from "../../../lib/routes";
import { formatLabel } from "../../../lib/format";
import { useCoverShape } from "../../../lib/preferences";
import { useSelectable } from "../../../lib/selection";
import { Cover } from "../../../components/common";
import { CollectionRowItem } from "../../../components/CollectionCard";
import { sourceProps } from "../../../components/SourceTag";
import { ItemQuickMenu } from "../../../components/ItemQuick";
import { useEnsureRows, type ViewProps, ONLINE_HEAD, OnlineDivider, vt, onlineLabel } from "./shared";

export function ListView({ cache, total, params, onlineFrom }: ViewProps) {
  const scroll = useRef<HTMLDivElement>(null);
  const head = onlineFrom != null && onlineFrom > 0 && onlineFrom < total ? onlineFrom : -1;
  const virtualizer = useVirtualizer({ count: total, getScrollElement: () => scroll.current, estimateSize: (i) => 58 + (i === head ? ONLINE_HEAD : 0), overscan: 10 });
  useEffect(() => virtualizer.measure(), [virtualizer, head]);
  const rows = virtualizer.getVirtualItems();
  useEnsureRows(cache, total, 1, rows);
  return (
    <>
      <div className="list-head eyebrow" aria-hidden>
        <span />
        <span>Title</span>
        <span>Creator</span>
        <span>Year</span>
        <span>Copies</span>
        <span>Category</span>
        <span />
      </div>
      <div ref={scroll} className="view-scroll">
        <div className="view-canvas" style={{ height: virtualizer.getTotalSize() }}>
          {rows.map((row) => {
            const item = cache.get(row.index);
            const top = row.start + (row.index === head ? ONLINE_HEAD : 0);
            const line = row.index === head && <OnlineDivider top={row.start} label={onlineLabel(params.category)} />;
            if (!item) return <Fragment key={row.key}>{line}<div className="list-row" style={{ top, height: 54 }} /></Fragment>;
            if (item.collection) return <CollectionRowItem key={`c${item.id}`} item={item} top={top} index={row.index} />;
            return (
              <Fragment key={row.key}>
                {line}
                <ListRow item={item} index={row.index} top={top} />
              </Fragment>
            );
          })}
        </div>
      </div>
    </>
  );
}

export function ListRow({ item, index, top }: { item: ItemCard; index: number; top: number }) {
  const { selecting, checked, props } = useSelectable(item.id, index);
  const shapeOf = useCoverShape();
  return (
              <Link
                to={itemPath(item)}
                params={{ id: String(item.id) }}
                className="list-row"
                style={{ top, height: 54 }}
                {...props}
              >
                <span className="thumb" data-shape={shapeOf(item).shape} {...vt(item.id)} {...sourceProps(item.source)}>
                  {selecting ? (
                    <span className={`row-check${checked ? " on" : ""}`} aria-hidden>
                      {checked && <Check size={16} strokeWidth={3.2} />}
                    </span>
                  ) : (
                    <Cover item={item} />
                  )}
                </span>
                <span className="title">
                  {item.title}
                  {item.missing && (
                    <span className="chip warning" style={{ marginLeft: 8 }}>
                      Missing
                    </span>
                  )}
                </span>
                <span className="cell">{item.subtitle}</span>
                <span className="cell">{item.year ?? ""}</span>
                <span className="cell">{item.formats.map(formatLabel).join(", ")}</span>
                <span className="cell" style={{ textTransform: "capitalize" }}>
                  {item.category}
                </span>
                {/* Its ⋯, as on a cover in Grid (D-207); not while selecting. */}
                <span className="row-quick">{!selecting && <ItemQuickMenu item={item} />}</span>
              </Link>
  );
}
