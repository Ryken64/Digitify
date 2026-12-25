import { useEffect, useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { photoContext } from "../../lib/routes";
import { api, type Category, type Collection } from "../../lib/api";
import { usePreferences } from "../../lib/preferences";
import { keys, useCategories } from "../../lib/queries";
import { Discs } from "./DiscsSection";
import { useMore } from "./left";
import type { Print } from "./gl/textures";
import { gameOnSet, ItemWall, keepWhileMore, LongWall, MOST, SetTile, SetWall, useCoverPrints } from "./library";
import { Empty, Page, Tabs, useGo, useSection, type Tab } from "./kit";

const count = (n: number, one: string) => `${n.toLocaleString()} ${n === 1 ? one : `${one}s`}`;

/**
 * Big Picture's Library (D-390): its collections, everything, each category, the favorites and the disc drives
 * (D-406), a tab each.
 * Music has a side of the cube of its own.
 */
export function LibrarySection({ scope }: { scope?: string }) {
  useSection("library");
  const go = useGo();
  const categories = useCategories();
  const { preferences, update } = usePreferences();
  const [limit, more] = useMore(120, MOST);
  const shown = useMemo(() => categories.data?.filter((c) => !c.isHidden && c.handler !== "audio") ?? [], [categories.data]);
  const tabs: Tab[] = [
    { key: "collections", name: "Collections" },
    ...(preferences.showEverything ? [{ key: "all", name: "Everything", apart: true }] : []),
    ...shown.map((c, i) => ({ key: c.key, name: c.name, apart: i === 0 && !preferences.showEverything })),
    { key: "favorites", name: "Favorites", apart: true },
    { key: "discs", name: "Discs", apart: true },
  ];
  // Where it was left (D-075), when that's here: Music's own sections are in Music.
  const wanted = scope ?? preferences.libraryScope ?? "";
  const inCollections = wanted === "collections" || wanted.startsWith("collection:");
  const inDiscs = wanted === "discs" || wanted.startsWith("discs:");
  const at = inDiscs ? "discs" : inCollections ? "collections" : tabs.some((tab) => tab.key === wanted) ? wanted : (tabs[1]?.key ?? "collections");
  const base = at === "favorites" ? { favorites: true } : at === "all" ? {} : { category: at };
  const sort = preferences.sorts[at] ?? "title";
  const listKey = ["bp-items", at, sort, limit];
  const items = useQuery({
    queryKey: listKey,
    placeholderData: keepWhileMore(listKey),
    queryFn: () => api.query({ ...base, sort, custom: sort === "custom" ? at : null, offset: 0, limit }),
    enabled: !inCollections && !inDiscs && categories.isSuccess,
  });
  // What's opened from here knows its list (D-091, D-145).
  if (!inCollections && !inDiscs) photoContext.params = { ...base, sort, custom: sort === "custom" ? at : null };
  useEffect(() => {
    // With one that isn't here remembered (Music's), it stays so until another is chosen.
    if (wanted !== at && wanted) return;
    if (!inCollections && !inDiscs && categories.isSuccess && at !== "favorites" && at !== preferences.libraryScope && (at !== "all" || preferences.showEverything)) update({ libraryScope: at });
  }, [at, wanted, inCollections, inDiscs, categories.isSuccess, preferences.libraryScope, preferences.showEverything, update]);
  const open = wanted.startsWith("collection:") ? Number(wanted.slice("collection:".length)) : null;
  return (
    <>
      <Tabs tabs={tabs} current={at} onChoose={(key, how) => go({ screen: "library", scope: key }, how, true)} />
      <Page key={inCollections || inDiscs ? wanted : at}>
        {inDiscs ? (
          <Discs folder={wanted.slice("discs:".length)} />
        ) : inCollections ? (
          <Collections screen="library" categories={shown} open={open} />
        ) : (
          <>
            <LongWall list={items.data} more={more} />
            {items.data?.total === 0 && <Empty>{at === "favorites" ? "No favorites yet. Point at something and press View to mark it." : "Nothing here yet. Add it from the regular app and it shows up here."}</Empty>}
          </>
        )}
      </Page>
    </>
  );
}

/** These categories' collections (D-149), each a cube with its covers on its sides; one opens its items. */
export function Collections({ categories, open, screen }: { categories: Category[]; open: number | null; screen: "library" | "music" }) {
  const go = useGo();
  const { preferences } = usePreferences();
  const levels = useQueries({ queries: categories.map((c) => ({ queryKey: keys.collections(c.key, null), queryFn: () => api.collections(c.key, null) })) });
  const all = categories.flatMap((category, index) => (levels[index]?.data?.children ?? []).map((collection) => ({ collection, category })));
  const prints = useCoverPrints();
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames, staleTime: 60_000, enabled: all.some((one) => one.collection.game != null) });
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
        <header className="bp-heading">
          <h2>{current?.collection.name ?? "Collection"}</h2>
          {current && <span>{`${current.category.name} · ${count(current.collection.itemCount, "item")}`}</span>}
        </header>
        <ItemWall items={items.data?.items ?? []} />
        {items.data?.total === 0 && <Empty>This collection is empty.</Empty>}
      </>
    );
  }
  // A game's own collection of clips or screenshots has its game's box on it, filled by its cover, as in the regular app (D-275, D-398).
  const coversOf = ({ game: id, covers }: Collection): Print[] => {
    const game = id == null ? undefined : games.data?.find((g) => g.id === id);
    return game && covers.length ? [{ ...gameOnSet(game), key: covers[0].key, whole: false }] : prints(covers);
  };
  if (all.length === 0 && levels.every((l) => l.isSuccess)) return <Empty>No collections yet. Make them in the regular app: in a category, Collections › New collection.</Empty>;
  return (
    <SetWall of={all} kind="cube">
      {({ collection, category }, index, height) => (
        <SetTile
          key={collection.id}
          id={`collection:${collection.id}`}
          kind="cube"
          name={collection.name}
          detail={count(collection.itemCount, "item")}
          sort={`${category.name} ${collection.game != null ? "of a game" : "collection"}`}
          covers={coversOf(collection)}
          icon="library"
          height={height}
          autofocus={index === 0}
          onOpen={() => go({ screen, scope: `collection:${collection.id}` })}
        />
      )}
    </SetWall>
  );
}
