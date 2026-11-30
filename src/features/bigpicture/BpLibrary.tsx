import { Fragment, useEffect, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Folder } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api } from "../../lib/api";
import { usePad } from "../../lib/gamepad";
import { usePreferences } from "../../lib/preferences";
import { keys, useCategories } from "../../lib/queries";
import { BpCollectionCard } from "./BpCollectionCard";
import { MusicSetsBP } from "./MusicSetsBP";
import { CategoryIcon } from "../../components/common";
import { Tile } from "./BpTiles";

export function LibraryScreen({ scope }: { scope: string }) {
  const categories = useCategories();
  const navigate = useNavigate();
  const [limit, setLimit] = useState(120);
  const { preferences } = usePreferences();
  // Library's collections (D-149): their own tab; "collection:<id>" is one of them open. Music's
  // playlists and artists beside them (D-185): "playlist:<id>" and "artist:<name>" one open.
  const inCollections = scope === "collections" || scope.startsWith("collection:");
  const setKind = scope === "playlists" || scope.startsWith("playlist:") ? "playlists" : scope === "artists" || scope.startsWith("artist:") ? "artists" : null;
  const openSet = scope.includes(":") && setKind ? scope.slice(scope.indexOf(":") + 1) : null;
  const grouped = inCollections || setKind != null;
  const tabKey = inCollections ? "collections" : (setKind ?? scope);
  const base = scope === "favorites" ? { favorites: true } : scope === "all" ? {} : { category: scope };
  const sort = preferences.sorts[scope] ?? "title";
  const items = useQuery({
    queryKey: ["bp-items", scope, sort, limit],
    queryFn: () => api.query({ ...base, sort, custom: sort === "custom" ? scope : null, offset: 0, limit }),
    enabled: !grouped,
  });
  // What's opened from here knows its list (D-091, D-145): a song played queues the ones after it.
  if (!grouped) photoContext.params = { ...base, sort, custom: sort === "custom" ? scope : null };
  // Library remembers its section here too (D-075); the collections, playlists and artists aren't one.
  const { update } = usePreferences();
  useEffect(() => {
    if (!grouped && scope !== "favorites" && scope !== preferences.libraryScope && (scope !== "all" || preferences.showEverything)) update({ libraryScope: scope });
  }, [scope, grouped, preferences.libraryScope, preferences.showEverything, update]);
  // Collections first, as in Arcade (D-180), with Music's playlists and artists (D-185); a line
  // between them and the categories.
  const music = categories.data?.some((c) => c.handler === "audio" && !c.isHidden);
  const tabs = [
    { key: "collections", name: "Collections", group: true },
    ...(music
      ? [
          { key: "playlists", name: "Playlists", group: true },
          { key: "artists", name: "Artists", group: true },
        ]
      : []),
    ...(preferences.showEverything ? [{ key: "all", name: "Everything", group: false }] : []),
    ...(categories.data?.filter((c) => !c.isHidden).map((c) => ({ key: c.key, name: c.name, group: false })) ?? []),
    // Every category's favorites, last, past a line of its own (D-185).
    { key: "favorites", name: "Favorites", group: false, tail: true },
  ];
  // LB and RB switch between the categories.
  usePad((action) => {
    if (action !== "lb" && action !== "rb") return;
    const at = tabs.findIndex((t) => t.key === tabKey);
    const next = tabs[(at + (action === "rb" ? 1 : -1) + tabs.length) % tabs.length];
    if (next) void navigate({ to: "/bp", search: { screen: "library", scope: next.key }, replace: true });
    return true;
  });
  return (
    <>
      <div className="bp-tabs" role="tablist">
        <span className="bp-hint-key">LB</span>
        {tabs.map((tab, index) => (
          <Fragment key={tab.key}>
            {((!tab.group && tabs[index - 1]?.group) || ("tail" in tab && tab.tail)) && <span className="bp-tab-sep" aria-hidden />}
            <button
              type="button"
              role="tab"
              aria-selected={tab.key === tabKey}
              className="bp-tab"
              data-bp-focus
              onClick={() => void navigate({ to: "/bp", search: { screen: "library", scope: tab.key }, replace: true })}
            >
              {tab.name}
            </button>
          </Fragment>
        ))}
        <span className="bp-hint-key">RB</span>
      </div>
      <div className="bp-tab-body" key={scope}>
      {inCollections ? (
        <LibraryCollectionsBP open={scope.startsWith("collection:") ? Number(scope.slice("collection:".length)) : null} />
      ) : setKind ? (
        <MusicSetsBP kind={setKind} open={openSet} />
      ) : (
        <div className="bp-grid">
          {items.data?.items.map((item, index) => <Tile key={item.id} item={item} height={270} autofocus={index === 0} />)}
        </div>
      )}
      {!grouped && items.data && items.data.total > items.data.items.length && (
        <button type="button" className="bp-button bp-more" data-bp-focus onClick={() => setLimit((n) => Math.min(500, n + 120))}>
          Show more ({(items.data.total - items.data.items.length).toLocaleString()} left)
        </button>
      )}
      {!grouped && items.data?.total === 0 && <p className="bp-empty">Nothing here yet.</p>}
      </div>
    </>
  );
}

/**
 * Library's collections in Big Picture (D-149): every category's (Music has playlists instead) as
 * big cards; one opens its items, Back returns to the cards.
 */
export function LibraryCollectionsBP({ open }: { open: number | null }) {
  const navigate = useNavigate();
  const categories = useCategories();
  const { preferences } = usePreferences();
  const shown = (categories.data ?? []).filter((c) => !c.isHidden && c.handler !== "audio");
  const levels = useQueries({ queries: shown.map((c) => ({ queryKey: keys.collections(c.key, null), queryFn: () => api.collections(c.key, null) })) });
  const all = shown.flatMap((category, index) => (levels[index]?.data?.children ?? []).map((collection) => ({ collection, category })));
  const current = open != null ? all.find((c) => c.collection.id === open) : undefined;
  const sort = (current && preferences.sorts[current.category.key]) ?? "title";
  const items = useQuery({
    queryKey: ["bp-collection", open, sort],
    queryFn: () => api.query({ category: current!.category.key, collection: open, sort, offset: 0, limit: 500 }),
    enabled: open != null && !!current,
  });
  if (open != null) {
    if (current) photoContext.params = { category: current.category.key, collection: open, sort };
    return (
      <>
        <div className="bp-collection-head">
          <h2>{current?.collection.name ?? "Collection"}</h2>
          {current && <span>{`${current.category.name} · ${current.collection.itemCount.toLocaleString()} ${current.collection.itemCount === 1 ? "item" : "items"}`}</span>}
        </div>
        <div className="bp-grid">
          {items.data?.items.map((item, index) => <Tile key={item.id} item={item} height={270} autofocus={index === 0} />)}
        </div>
        {items.data?.total === 0 && <p className="bp-empty">This collection is empty.</p>}
      </>
    );
  }
  return all.length === 0 && levels.every((l) => l.isSuccess) ? (
    <p className="bp-empty">No collections yet. Make them in the regular app: in a category, Collections › New collection.</p>
  ) : (
    <div className="bp-grid bp-collections">
      {all.map(({ collection, category }, index) => (
        <BpCollectionCard
          key={collection.id}
          name={collection.name}
          detail={`${category.name} · ${collection.itemCount.toLocaleString()} ${collection.itemCount === 1 ? "item" : "items"}`}
          covers={collection.covers}
          icon={<CategoryIcon icon={category.icon} size={40} />}
          tag={{ icon: <Folder size={16} strokeWidth={2.6} />, label: "Collection" }}
          autofocus={index === 0}
          onOpen={() => void navigate({ to: "/bp", search: { screen: "library", scope: `collection:${collection.id}` } })}
        />
      ))}
    </div>
  );
}
