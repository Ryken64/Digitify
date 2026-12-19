import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { api, type ItemCard } from "../lib/api";
import { coverShapeOf, SHAPE_ASPECT, usePreferences } from "../lib/preferences";
import { useCategories } from "../lib/queries";
import { Cover, Dialog } from "./common";

/** The kinds of media whose covers can be given to another item (D-375). */
const HANDLERS = ["audio", "video", "book", "comic"];

/**
 * Another item's cover (D-375): Music, Videos, Movies & Series or Books, found by name, each shown as
 * it's framed; the one picked is given on, artwork, framing and all. For one item in Edit details,
 * or for every selected one at once.
 */
export function CoverFromItemDialog({
  open,
  onOpenChange,
  category,
  exclude,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The category it opens on: the item's own. */
  category: string | null;
  /** The items being given the cover, not offered as its source. */
  exclude: number[];
  onPick: (item: ItemCard) => void | Promise<void>;
}) {
  const { preferences } = usePreferences();
  const categories = (useCategories().data ?? []).filter((c) => HANDLERS.includes(c.handler) && !c.isHidden);
  const [shown, setShown] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<ItemCard | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setShown(category);
    setSearch("");
    setChosen(null);
  }, [open, category]);
  const current = categories.some((c) => c.key === shown) ? shown : (categories[0]?.key ?? null);
  const text = search.trim();
  const found = useQuery({
    queryKey: ["cover-from-item", current, text],
    queryFn: async () => (await api.query({ category: current, search: text || null, sort: text ? null : "title", offset: 0, limit: 400 })).items,
    enabled: open && current != null,
  });
  const skip = new Set(exclude);
  const items = (found.data ?? []).filter((item) => item.coverKey && !skip.has(item.id) && !item.collection);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Use another item's cover"
      description="Its artwork, framed as it is there."
      wide
      className="cover-from-item"
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!chosen || busy}
            onClick={async () => {
              if (!chosen) return;
              setBusy(true);
              try {
                await onPick(chosen);
                onOpenChange(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            Use this cover
          </button>
        </>
      }
    >
      <div className="cover-from-tools">
        <div className="segmented" role="group" aria-label="Category">
          {categories.map((c) => (
            <button key={c.key} type="button" aria-pressed={current === c.key} onClick={() => setShown(c.key)}>
              {c.name}
            </button>
          ))}
        </div>
        <label className="arcade-search">
          <Search size={15} aria-hidden />
          <input type="search" placeholder="Find by name" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Find by name" autoFocus />
        </label>
      </div>
      {found.data && items.length === 0 ? (
        <p className="hint">{text ? `Nothing with a cover matches “${text}”.` : "Nothing here has a cover yet."}</p>
      ) : (
        <ul className="cover-from-grid">
          {items.map((item) => {
            const shape = coverShapeOf(item, preferences.coverShapes);
            return (
              <li key={item.id}>
                <button type="button" aria-pressed={chosen?.id === item.id} title={item.title} onClick={() => setChosen(item)}>
                  <span className="cover-from-art" data-shape={shape} style={{ aspectRatio: SHAPE_ASPECT[shape] }}>
                    <Cover item={item} />
                  </span>
                  <span className="cover-from-name">{item.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
