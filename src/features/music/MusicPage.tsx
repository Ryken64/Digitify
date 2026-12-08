import { useEffect, useMemo, useState, type ReactNode } from "react";
import { playlistsChanged } from "../../lib/queries";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, Clock, ListMusic, ListPlus, Mic2, Music2, Pencil, Plus, Search, Trash, Heart } from "lucide-react";
import { api, errorText, type Category, type Collection, type ItemCard, type Playlist, type TileCover } from "../../lib/api";
import { AddMusicDialog } from "./AddMusic";
import { CardSizeSlider, CategoryIcon } from "../../components/common";
import { usePreferences, cardSizeOf, cardSizeChange } from "../../lib/preferences";
import { CategoryStrip } from "../../components/CategoryStrip";
import { AddMenu } from "../../components/AddMenu";
import { useArrival } from "../../lib/arrival";
import { NewPlaylistDialog, TrackList, usePlaylists } from "./Tracks";
import { duration } from "../../lib/format";
import { collectionCard } from "../../components/CollectionCard";
import { LibraryView } from "../library/LibraryView";

export const MUSIC_TABS = ["tracks", "playlists", "artists", "recent", "favorites"] as const;
export type MusicTab = (typeof MUSIC_TABS)[number];

const LABELS: Record<MusicTab, [string, ReactNode]> = {
  tracks: ["Tracks", <Music2 size={15} aria-hidden />],
  artists: ["Artists", <Mic2 size={15} aria-hidden />],
  playlists: ["Playlists", <ListMusic size={15} aria-hidden />],
  recent: ["Recently played", <Clock size={15} aria-hidden />],
  // The same star as every category's Favorites tab (D-098).
  favorites: ["Favorites", <Heart size={15} aria-hidden />],
};

/** The tabs over a music category: tracks (the library view, each track an item, D-027) and the music player's own lists. */
export function MusicTabs({ category, tab }: { category: Category; tab: MusicTab }) {
  const navigate = useNavigate();
  return (
    <div className="segmented music-tabs" role="tablist" aria-label="Music">
      {MUSIC_TABS.map((key) => (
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
          {LABELS[key][1]} {LABELS[key][0]}
        </button>
      ))}
    </div>
  );
}

/** Each tab's sorts (D-184); the first is how the list comes. */
const SORTS: Record<Exclude<MusicTab, "tracks">, [string, string][]> = {
  artists: [
    ["", "Name"],
    ["name-desc", "Name, Z to A"],
    ["tracks", "Most tracks"],
  ],
  playlists: [
    ["", "Name"],
    ["name-desc", "Name, Z to A"],
    ["tracks", "Most tracks"],
    ["duration", "Longest"],
  ],
  recent: [
    ["", "Last played"],
    ["title", "Title"],
    ["artist", "Artist"],
    ["album", "Album"],
    ["duration", "Duration"],
  ],
  favorites: [
    ["", "Title"],
    ["artist", "Artist"],
    ["album", "Album"],
    ["duration", "Duration"],
  ],
};
/** The sort chosen on each tab, kept while Digitify is open. */
const chosenSorts: Partial<Record<MusicTab, string>> = {};

/** What a music tab's tools set (D-184): words to find, and a sort. */
interface MusicTools {
  find: string;
  sort: string;
}

/**
 * Music's other tabs have the Tracks tab's tools beside the categories (D-184): Find in this view,
 * Size (the cards of Artists and Playlists, the rows of the track lists) and Sort.
 */
function Tools({ tab, tools, setTools }: { tab: Exclude<MusicTab, "tracks">; tools: MusicTools; setTools: (next: MusicTools) => void }) {
  const { preferences, update } = usePreferences();
  return (
    <>
      <label className="arcade-search view-find">
        <Search size={15} aria-hidden />
        <input type="search" placeholder="Find in this view" value={tools.find} onChange={(event) => setTools({ ...tools, find: event.target.value })} aria-label="Find in this view" />
      </label>
      <label className="arcade-size">
        <span>Size</span>
        <CardSizeSlider value={cardSizeOf(preferences, "music")} onChange={(size) => update((current) => cardSizeChange(current, "music", size))} />
      </label>
      <label className="arcade-sort">
        <span>Sort</span>
        <select
          value={tools.sort}
          onChange={(event) => {
            chosenSorts[tab] = event.target.value;
            setTools({ ...tools, sort: event.target.value });
          }}
        >
          {SORTS[tab].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function Header({ category, tab, onNewPlaylist, tools }: { category: Category; tab: MusicTab; onNewPlaylist: () => void; tools: ReactNode }) {
  const titleArriving = useArrival(`title:${category.name}`);
  return (
    <>
      <CategoryStrip tools={tools} />
      <div className="page-header">
        <div className={`title-row${titleArriving ? " arriving" : ""}`}>
          <span className="title-badge">
            <CategoryIcon icon={category.icon} size={26} />
          </span>
          <div>
            <div className="title-line">
              <h1 className="display">{category.name}</h1>
            </div>
            <div className="count">{LABELS[tab][0]}</div>
          </div>
        </div>
        {/* Add where the Tracks tab has it; on Playlists, New playlist beside it (D-145). */}
        <div className="header-actions">
          {tab === "playlists" && (
            <button type="button" className="btn" onClick={onNewPlaylist}>
              <Plus size={17} /> New playlist
            </button>
          )}
          <AddMenu align="end" category={category.key}>
            <button type="button" className="btn btn-primary">
              <Plus size={17} strokeWidth={2.6} /> Add
            </button>
          </AddMenu>
        </div>
      </div>
      {/* The tabs sit where every category has its tabs (D-094). */}
      <div className="toolbar arcade-toolbar">
        <MusicTabs category={category} tab={tab} />
      </div>
    </>
  );
}

/** An artist's page (D-185): its songs, laid out as Recently played; Back goes to all the artists. */
function ArtistView({ category, artist, tools }: { category: Category; artist: string; tools: MusicTools }) {
  const navigate = useNavigate();
  return (
    <TrackList
      filter={{ artist }}
      empty="No tracks."
      find={tools.find}
      lead={
        <>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void navigate({ to: "/library/$scope", params: { scope: category.key }, search: { tab: "artists" } })}>
            <ArrowLeft size={15} /> All artists
          </button>
          <strong className="track-lead">{artist}</strong>
        </>
      }
    />
  );
}

/** A playlist's new name in the list at once, before the core has it (D-185). */
const showRenamed = (queryClient: ReturnType<typeof useQueryClient>, id: number, name: string) =>
  queryClient.setQueryData<Playlist[]>(["playlists"], (lists) => lists?.map((list) => (list.id === id && name.trim() ? { ...list, name: name.trim() } : list)));

function PlaylistView({ playlist, onBack, startAdding }: { playlist: Playlist; onBack: () => void; startAdding: boolean }) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(startAdding);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(playlist.name);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => playlistsChanged(queryClient);
  const rename = async () => {
    try {
      // Shown under its new name at once (D-185), saved after.
      showRenamed(queryClient, playlist.id, name);
      await api.playlistRename(playlist.id, name);
      setRenaming(false);
      refresh();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  // Laid out as Recently played (D-185): Back and the name first, then Play and Shuffle, then the
  // playlist's own buttons, in one bar.
  const lead = (
    <>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onBack}>
        <ArrowLeft size={15} /> All playlists
      </button>
      {renaming ? (
        <input className="input track-lead-input" autoFocus value={name} onChange={(event) => setName(event.target.value)} onBlur={() => void rename()} onKeyDown={(event) => event.key === "Enter" && void rename()} />
      ) : (
        <strong className="track-lead">{playlist.name}</strong>
      )}
    </>
  );
  const extra = (
    <>
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
          <ListPlus size={15} /> Add music
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setRenaming(true)}>
          <Pencil size={14} /> Rename
        </button>
        {confirming ? (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() =>
              void api.playlistDelete(playlist.id).then(() => {
                refresh();
                onBack();
              })
            }
          >
            Delete “{playlist.name}”
          </button>
        ) : (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirming(true)}>
            <Trash size={14} /> Delete
          </button>
        )}
    </>
  );
  return (
    <>
      {error && <div className="dialog-error">{error}</div>}
      <TrackList
        filter={{ playlist: playlist.id }}
        playlistId={playlist.id}
        empty="This playlist is empty. Use “Add music” to pick tracks from your library."
        lead={lead}
        extra={extra}
      />
      <AddMusicDialog playlist={playlist} open={adding} onOpenChange={setAdding} />
    </>
  );
}

/** A playlist's page (D-185), opened from its card by the address; Back goes to all the playlists. */
function OpenPlaylist({ category, id }: { category: Category; id: number }) {
  const navigate = useNavigate();
  const playlists = usePlaylists();
  const current = playlists.data?.find((p) => p.id === id);
  const back = () => void navigate({ to: "/library/$scope", params: { scope: category.key }, search: { tab: "playlists" } });
  if (!current) return playlists.isLoading ? null : <p className="hint">That playlist is gone.</p>;
  return <PlaylistView key={current.id} playlist={current} startAdding={false} onBack={back} />;
}

/** A playlist's or an artist's card data (D-185): one of the library's collection cards, made a set. */
export function setCard(category: string, kind: "playlist" | "artist", key: string, id: number, name: string, tracks: number, durationMs: number, covers: TileCover[]): ItemCard {
  const card = collectionCard({ id, parentId: null, name, itemCount: tracks, childCount: 0, covers } as unknown as Collection, category);
  const subtitle = `${tracks.toLocaleString()} track${tracks === 1 ? "" : "s"}${durationMs ? ` · ${duration(durationMs)}` : ""}`;
  return { ...card, subtitle, coverShape: "square", collection: { ...card.collection!, set: { kind, key } } };
}

/**
 * Playlists and Artists (D-185) laid out as Tracks is: the library's own view, with Grid, Shelf,
 * List, Detailed and Carousel, its header and tools, each playlist or artist one of its collection
 * cards (square, a few of its songs' covers, its badge). Sorted by their own sorts.
 */
function MusicSets({ category, tab }: { category: Category; tab: "artists" | "playlists" }) {
  const artists = useQuery({ queryKey: ["artists"], queryFn: api.musicArtists, enabled: tab === "artists" });
  const playlists = usePlaylists();
  const [creating, setCreating] = useState(false);
  const [sort, setSort] = useState(chosenSorts[tab] ?? "");
  const cards = useMemo(() => {
    if (tab === "artists") {
      const list = (artists.data ?? []).map((a, i) => ({ a, id: i + 1 }));
      if (sort === "name-desc") list.reverse();
      if (sort === "tracks") list.sort((x, y) => y.a.tracks - x.a.tracks);
      return list.map(({ a, id }) => setCard(category.key, "artist", a.name, id, a.name, a.tracks, 0, a.covers));
    }
    const list = [...(playlists.data ?? [])];
    if (sort === "name-desc") list.reverse();
    if (sort === "tracks") list.sort((x, y) => y.tracks - x.tracks);
    if (sort === "duration") list.sort((x, y) => (y.durationMs ?? 0) - (x.durationMs ?? 0));
    return list.map((p) => setCard(category.key, "playlist", String(p.id), p.id, p.name, p.tracks, p.durationMs, p.covers));
  }, [tab, artists.data, playlists.data, sort, category.key]);
  const loading = tab === "artists" ? artists.isLoading : playlists.isLoading;
  return (
    <>
      <LibraryView
        key={tab}
        viewKey={`${category.key}:${tab}`}
        base={{ category: category.key, collection: null }}
        title={category.name}
        icon={<CategoryIcon icon={category.icon} size={26} />}
        square
        handler="audio"
        mode="collections"
        sizeApart={tab === "playlists"}
        tabs={<MusicTabs category={category} tab={tab} />}
        actions={
          tab === "playlists" ? (
            <button type="button" className="btn" onClick={() => setCreating(true)}>
              <Plus size={17} /> New playlist
            </button>
          ) : undefined
        }
        sets={{
          cards,
          loading,
          noun: tab === "artists" ? ["artist", "artists"] : ["playlist", "playlists"],
          sorts: SORTS[tab].map(([value, label]) => ({ value, label })),
          sort,
          onSort: (next) => {
            chosenSorts[tab] = next;
            setSort(next);
          },
        }}
        empty={
          <div className="empty">
            <p>{tab === "artists" ? "No artists yet. Import some music." : "No playlists yet. “New playlist” makes one."}</p>
          </div>
        }
      />
      <NewPlaylistDialog tracks={[]} open={creating} onOpenChange={setCreating} />
    </>
  );
}

/** A music category's lists beyond its tracks: artists, playlists, recently played, favorites. */
export function MusicPage({ category, tab }: { category: Category; tab: Exclude<MusicTab, "tracks"> }) {
  const open = useSearch({ from: "/library/$scope" });
  const [creating, setCreating] = useState(false);
  // Find, Size and Sort work here as on the Tracks tab (D-184); each tab starts with nothing to find.
  const [tools, setTools] = useState<MusicTools>({ find: "", sort: chosenSorts[tab] ?? "" });
  useEffect(() => setTools({ find: "", sort: chosenSorts[tab] ?? "" }), [tab]);
  const [finding, setFinding] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setFinding(tools.find), 200);
    return () => window.clearTimeout(timer);
  }, [tools.find]);
  const shown = { find: finding, sort: tools.sort };
  // Playlists and Artists as the library's view (D-185); one of them opened, its page here.
  if ((tab === "artists" && !open.artist) || (tab === "playlists" && !open.playlist)) return <MusicSets category={category} tab={tab} />;
  return (
    <div className="library-view">
      <div className="music-page">
      <Header category={category} tab={tab} onNewPlaylist={() => setCreating(true)} tools={<Tools tab={tab} tools={tools} setTools={setTools} />} />
      <div className="view-stage music-stage" key={`${tab}:${tools.sort}`}>
        {tab === "artists" && open.artist && <ArtistView category={category} artist={open.artist} tools={shown} />}
        {tab === "playlists" && open.playlist && <OpenPlaylist category={category} id={open.playlist} />}
        <NewPlaylistDialog tracks={[]} open={creating} onOpenChange={setCreating} />
        {tab === "recent" && <TrackList filter={{ recent: true }} empty="Nothing played yet." find={shown.find} sort={shown.sort} />}
        {tab === "favorites" && <TrackList filter={{ favorites: true }} empty="No favorite tracks yet. Use the heart next to a track." find={shown.find} sort={shown.sort} />}
      </div>
      </div>
    </div>
  );
}
