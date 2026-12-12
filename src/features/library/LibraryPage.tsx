import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { Plus, LibraryBig, LayoutGrid, Folder, Heart } from "lucide-react";
import { api, type Category, type ItemCard } from "../../lib/api";
import { AddMenu } from "../../components/AddMenu";
import { PasteShortcut } from "../pictures/PastePictures";
import { keys, useCategories } from "../../lib/queries";
import { collectionCard } from "../../components/CollectionCard";
import { setCard } from "../music/MusicPage";
import { usePlaylists } from "../music/Tracks";
import { CATEGORY_TABS, usePreferences, type CategoryTab } from "../../lib/preferences";
import { CategoryIcon } from "../../components/common";
import { CollectionActions } from "../organize/collections";
import { CollectionBar } from "../organize/CollectionPage";
import { LibraryView } from "./LibraryView";
import { MUSIC_TABS, MusicPage, MusicTabs, type MusicTab } from "../music/MusicPage";

/**
 * An empty category (D-263): the same Add as the header's, with every way to add to it, so there is
 * one button to learn rather than two that look different.
 */
function EmptyLibrary({ text, category = null }: { text: string; category?: Category | null }) {
  return (
    <div className="empty">
      <p>{text}</p>
      <div className="actions">
        <AddMenu align="start" category={category?.key ?? null}>
          <button type="button" className="btn btn-primary">
            <Plus size={17} strokeWidth={2.6} /> Add
          </button>
        </AddMenu>
      </div>
    </div>
  );
}

const TAB_LABELS: Record<CategoryTab, [string, ReactNode]> = {
  media: ["Media", <LayoutGrid key="i" size={15} aria-hidden />],
  collections: ["Collections", <Folder key="i" size={15} aria-hidden />],
  favorites: ["Favorites", <Heart key="i" size={15} aria-hidden />],
};

/** A category's tabs (D-094), beside the view's filter: its media, its collections, its favorites. */
function CategoryTabs({ category, tab }: { category: Category; tab: CategoryTab }) {
  const navigate = useNavigate();
  return (
    <div className="segmented music-tabs category-tabs" role="tablist" aria-label={category.name}>
      {CATEGORY_TABS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={tab === key}
          aria-pressed={tab === key}
          onClick={() => {
            void navigate({ to: "/library/$scope", params: { scope: category.key }, search: { tab: key }, replace: true });
          }}
        >
          {TAB_LABELS[key][1]} {TAB_LABELS[key][0]}
        </button>
      ))}
    </div>
  );
}

/**
 * A category (D-094): its media, its collections or its favorites, each a tab beside the filter.
 * A collection opens over it as a folder (D-090). Music has its own tabs and no collections.
 */
function CategoryView({ category, collection, tab }: { category: Category; collection: number | null; tab: CategoryTab }) {
  const music = category.handler === "audio";
  const shown: CategoryTab = music && tab === "collections" ? "media" : tab;
  const base = shown === "favorites" ? { category: category.key, favorites: true, collection: null } : { category: category.key, collection: null };
  // A collection opens as a page (D-185), as a playlist does: its items as the category's Media,
  // under a bar with Back to all the collections, its name, Add media, Rename and Delete.
  if (collection != null && !music) {
    return (
      <>
        {/* Pasted or dragged from a browser inside one of Pictures' collections: into it (D-330). */}
        {category.handler === "image" && <PasteShortcut category={category} />}
        <LibraryView
          key={`collection:${collection}`}
          viewKey={`${category.key}:collection`}
          base={{ category: category.key, collection }}
          title={category.name}
          icon={<CategoryIcon icon={category.icon} size={26} />}
          handler={category.handler}
          tabs={<CategoryTabs category={category} tab="collections" />}
          beforeItems={<CollectionBar category={category} id={collection} />}
          empty={
            <div className="empty">
              <p>This collection is empty. “Add media” puts some of {category.name} in it.</p>
            </div>
          }
        />
      </>
    );
  }
  return (
    <>
      {category.handler === "image" && <PasteShortcut category={category} />}
      <LibraryView
        key={shown}
        viewKey={shown === "media" ? category.key : `${category.key}:${shown}`}
        base={base}
        title={category.name}
        icon={<CategoryIcon icon={category.icon} size={26} />}
        square={music}
        handler={category.handler}
        mode={shown === "collections" ? "collections" : "items"}
        actions={!music && shown === "collections" ? <CollectionActions category={category} /> : undefined}
        tabs={music ? <MusicTabs category={category} tab="tracks" /> : <CategoryTabs category={category} tab={shown} />}
        collections={music ? undefined : { category: category.key, parent: null }}
        empty={
          shown === "collections" ? (
            <div className="empty">
              <p>No collections in {category.name} yet. “New collection” makes one; then select items and choose “Add to collection”, or open it and use “Add media”.</p>
            </div>
          ) : shown === "favorites" ? (
            <div className="empty">
              <p>Mark {category.name.toLowerCase()} as favorites from their page (the star), and they'll appear here.</p>
            </div>
          ) : (
            <EmptyLibrary text={`No ${category.name.toLowerCase()} in your library yet.`} category={category} />
          )
        }
      />
    </>
  );
}

/** Everything's tabs (D-185): all the media, every category's collections with Music's playlists, all the favorites. */
function EverythingTabs({ tab }: { tab: CategoryTab }) {
  const navigate = useNavigate();
  const label = (key: CategoryTab) => (key === "collections" ? "Collections & Playlists" : TAB_LABELS[key][0]);
  return (
    <div className="segmented music-tabs category-tabs" role="tablist" aria-label="Everything">
      {CATEGORY_TABS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={tab === key}
          aria-pressed={tab === key}
          onClick={() => void navigate({ to: "/library/$scope", params: { scope: "all" }, search: { tab: key }, replace: true })}
        >
          {TAB_LABELS[key][1]} {label(key)}
        </button>
      ))}
    </div>
  );
}

const SET_SORTS = [
  { value: "", label: "Name" },
  { value: "name-desc", label: "Name, Z to A" },
  { value: "count", label: "Most items" },
  { value: "kind", label: "By category" },
];
/** Playlists' card ids sit apart from collections' (both are negative cards). */
const PLAYLIST_ID = 1_000_000;

/**
 * Everything's Collections & Playlists (D-185): every category's collections and Music's playlists
 * together, each card with its kind (*Collection*, *Playlist*) and its category, opening where it
 * lives. Nothing to select or add here: that happens in each category.
 */
function EverythingSets() {
  const categories = useCategories();
  const shown = (categories.data ?? []).filter((c) => !c.isHidden && c.handler !== "audio");
  const music = (categories.data ?? []).find((c) => !c.isHidden && c.handler === "audio");
  const levels = useQueries({ queries: shown.map((c) => ({ queryKey: keys.collections(c.key, null), queryFn: () => api.collections(c.key, null) })) });
  const playlists = usePlaylists();
  const [sort, setSort] = useState("");
  const loading = levels.some((l) => l.isLoading) || (!!music && playlists.isLoading);
  const cards = useMemo(() => {
    const all: { card: ItemCard; name: string; count: number; kind: string }[] = [];
    shown.forEach((category, i) => {
      for (const c of levels[i]?.data?.children ?? []) {
        const card = collectionCard(c, category.key);
        all.push({ card: { ...card, subtitle: `${category.name} · ${card.subtitle}` }, name: c.name, count: c.itemCount, kind: category.name });
      }
    });
    if (music) {
      for (const p of playlists.data ?? []) {
        const card = setCard(music.key, "playlist", String(p.id), PLAYLIST_ID + p.id, p.name, p.tracks, p.durationMs, p.covers);
        all.push({ card: { ...card, subtitle: `${music.name} · ${card.subtitle}` }, name: p.name, count: p.tracks, kind: music.name });
      }
    }
    const byName = (a: (typeof all)[number], b: (typeof all)[number]) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    if (sort === "name-desc") all.sort((a, b) => byName(b, a));
    else if (sort === "count") all.sort((a, b) => b.count - a.count || byName(a, b));
    else if (sort === "kind") all.sort((a, b) => a.kind.localeCompare(b.kind) || byName(a, b));
    else all.sort(byName);
    return all.map((x) => x.card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels.map((l) => l.dataUpdatedAt).join(), playlists.data, sort, categories.data]);
  return (
    <LibraryView
      key="all:collections"
      viewKey="all:collections"
      base={{}}
      title="Everything"
      icon={<LibraryBig size={26} strokeWidth={2.2} aria-hidden />}
      mode="collections"
      tabs={<EverythingTabs tab="collections" />}
      sets={{ cards, loading, noun: ["collection or playlist", "collections and playlists"], sorts: SET_SORTS, sort, onSort: setSort }}
      empty={
        <div className="empty">
          <p>No collections or playlists yet. Make them in a category's Collections, or in Music's Playlists.</p>
        </div>
      }
    />
  );
}

/** Everything (D-185): its media, its collections and playlists, or its favorites, as a category's tabs. */
function EverythingView({ tab }: { tab: CategoryTab }) {
  if (tab === "collections") return <EverythingSets />;
  const favorites = tab === "favorites";
  return (
    <LibraryView
      key={favorites ? "all:favorites" : "all"}
      viewKey={favorites ? "all:favorites" : "all"}
      base={favorites ? { favorites: true } : {}}
      title="Everything"
      icon={<LibraryBig size={26} strokeWidth={2.2} aria-hidden />}
      tabs={<EverythingTabs tab={tab} />}
      empty={favorites ? <div className="empty"><p>Mark items as favorites from their page or their ⋯, and they'll appear here.</p></div> : <EmptyLibrary text="Nothing here yet." />}
    />
  );
}

export function LibraryPage() {
  const { scope } = useParams({ from: "/library/$scope" });
  const { collection, tab } = useSearch({ from: "/library/$scope" });
  const categories = useCategories();
  const { preferences, update } = usePreferences();
  const go = useNavigate();
  // Comics and Manga are kinds in Books now (D-183): an old address opens Books, showing that kind.
  useEffect(() => {
    if (scope !== "comics" && scope !== "manga") return;
    update({ booksKind: scope === "comics" ? "comic" : "manga" });
    void go({ to: "/library/$scope", params: { scope: "books" }, replace: true });
  }, [scope, update, go]);
  // The section opened last is where the Library button goes next time (D-075).
  useEffect(() => {
    const remembered = (scope === "all" && preferences.showEverything) || !!categories.data?.some((c) => c.key === scope);
    if (remembered && preferences.libraryScope !== scope) update({ libraryScope: scope });
  }, [scope, categories.data, preferences.showEverything, preferences.libraryScope, update]);

  if (scope === "all") return <EverythingView tab={CATEGORY_TABS.find((key) => key === tab) ?? "media"} />;
  if (scope === "favorites") {
    return (
      <LibraryView
        key="favorites"
        viewKey="favorites"
        base={{ favorites: true }}
        title="Favorites"
        icon={<Heart size={26} strokeWidth={2.2} aria-hidden />}
        empty={<div className="empty"><p>Mark items as favorites from their detail page, and they'll appear here.</p></div>}
      />
    );
  }
  const category = categories.data?.find((c) => c.key === scope);
  if (!category) return null;
  // A category opens on its media (Tracks for music) unless a tab is asked for (D-104).
  const musicTab = MUSIC_TABS.find((key) => key === tab) as MusicTab | undefined;
  if (category.handler === "audio" && musicTab && musicTab !== "tracks") return <MusicPage category={category} tab={musicTab} />;
  const categoryTab: CategoryTab = CATEGORY_TABS.find((key) => key === tab) ?? (collection != null ? "collections" : "media");
  return <CategoryView key={scope} category={category} collection={collection ?? null} tab={categoryTab} />;
}
