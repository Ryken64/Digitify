import { useEffect, useLayoutEffect, useRef, useState, useMemo, type ReactNode } from "react";
import { playlistsChanged } from "../../lib/queries";
import { Marquee } from "../../components/Marquee";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { DropdownMenu } from "radix-ui";
import { AudioLines, Check, ChevronDown, ChevronUp, Disc3, GripVertical, ListEnd, ListMusic, ListPlus, MoreHorizontal, Pencil, Play, Plus, Shuffle, X, Heart } from "lucide-react";
import { api, errorText, type Track, type TrackFilter } from "../../lib/api";
import { duration } from "../../lib/format";
import { usePreferences, cardSizeOf } from "../../lib/preferences";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePlayAndShow } from "./playAndShow";
import { Cover, Dialog, Field, FieldGroup } from "../../components/common";
import { arrayMove, useVirtualReorder } from "../../lib/reorder";
import { LyricsEditor } from "./LyricsEditor";

const BASE_ROW = 46;

export function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function useTracks(filter: TrackFilter) {
  return useQuery({ queryKey: ["tracks", filter], queryFn: () => api.musicTracks(filter) });
}

export function usePlaylists() {
  return useQuery({ queryKey: ["playlists"], queryFn: api.playlistsList });
}

/** Names a new playlist, created with these tracks. */
export function NewPlaylistDialog({ tracks, open, onOpenChange }: { tracks: number[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName("");
      setError(null);
    }
  }, [open]);
  const create = async () => {
    try {
      await api.playlistCreate(name, tracks);
      playlistsChanged(queryClient);
      onOpenChange(false);
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New playlist"
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={() => void create()}>
            Create{tracks.length ? ` with ${tracks.length} track${tracks.length === 1 ? "" : "s"}` : ""}
          </button>
        </>
      }
    >
      <Field label="Name">
        <input className="input" autoFocus value={name} maxLength={120} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === "Enter" && name.trim() && void create()} />
      </Field>
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

/** A track's own details, kept in the catalog only; the file isn't changed (D-009). */
function EditTrackDialog({ track, open, onOpenChange }: { track: Track; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const music = useMusic();
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist ?? "");
  const [number, setNumber] = useState(track.number != null ? String(track.number) : "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setTitle(track.title);
      setArtist(track.artist ?? "");
      setNumber(track.number != null ? String(track.number) : "");
      setError(null);
    }
  }, [open, track]);
  const save = async () => {
    const parsed = number.trim() ? Number(number) : null;
    if (parsed !== null && !Number.isFinite(parsed)) {
      setError("The track number should be a number.");
      return;
    }
    try {
      await api.trackUpdate(track.id, { title, artist: artist.trim() || null, number: parsed });
      music.updateTrack({ ...track, title: title.trim(), artist: artist.trim() || null, number: parsed });
      void queryClient.invalidateQueries({ queryKey: ["tracks"] });
      onOpenChange(false);
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit track"
      description="Changes are kept in your Digitify library; the music file itself isn't modified."
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!title.trim()} onClick={() => void save()}>
            Save
          </button>
        </>
      }
    >
      <Field label="Title">
        <input className="input" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <div className="field-row">
        <Field label="Artist" hint="Leave empty to use the album's artist.">
          <input className="input" value={artist} onChange={(event) => setArtist(event.target.value)} />
        </Field>
        <Field label="Track number">
          <input className="input" inputMode="decimal" value={number} onChange={(event) => setNumber(event.target.value)} />
        </Field>
      </div>
      {/* Its lyrics, from a .lrc added here, beside it, or its tags (D-292). */}
      {!track.online && (
        <FieldGroup label="Lyrics">
          <LyricsEditor tracks={[{ id: track.id, number: track.number, title: track.title }]} />
        </FieldGroup>
      )}
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

/** Play next, add to the queue or a playlist, edit, and (in a playlist) move or remove. */
function TrackMenu({ track, onEdit, onNewPlaylist, playlist }: {
  track: Track;
  onEdit: () => void;
  onNewPlaylist: () => void;
  playlist?: { move: (step: number) => void; remove: () => void; first: boolean; last: boolean };
}) {
  const music = useMusic();
  const queryClient = useQueryClient();
  const playlists = usePlaylists();
  const [open, setOpen] = useState(false);
  // Which playlists already have this track, for the checkmarks.
  const member = useQuery({ queryKey: ["track-playlists", track.id], queryFn: () => api.trackPlaylists(track.id), enabled: open });
  const inList = new Set(member.data ?? []);
  return (
    <DropdownMenu.Root onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="icon-btn" aria-label={`More for ${track.title}`} data-quick-more>
          <MoreHorizontal size={17} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" sideOffset={6}>
          <DropdownMenu.Item className="menu-item" onSelect={() => void music.enqueue([track.id], true)}>
            <ListPlus size={17} /> Play next
          </DropdownMenu.Item>
          <DropdownMenu.Item className="menu-item" onSelect={() => void music.enqueue([track.id], false)}>
            <ListEnd size={17} /> Add to queue
          </DropdownMenu.Item>
          {!track.online && (
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger className="menu-item">
              <ListMusic size={17} /> Add to playlist
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal>
              <DropdownMenu.SubContent className="menu" sideOffset={6}>
                {playlists.data?.map((list) => (
                  <DropdownMenu.Item
                    key={list.id}
                    className="menu-item"
                    onSelect={() =>
                      // Ticked, it comes out of that playlist; unticked, it goes in (D-185), as an item's collection.
                      void (inList.has(list.id) ? api.playlistRemove(list.id, track.id) : api.playlistAdd(list.id, [track.id])).then(() => playlistsChanged(queryClient))
                    }
                  >
                    <span className="menu-check">{inList.has(list.id) && <Check size={15} strokeWidth={3} aria-label="In this playlist" />}</span>
                    {list.name}
                  </DropdownMenu.Item>
                ))}
                {playlists.data?.length ? <DropdownMenu.Separator className="menu-separator" /> : null}
                <DropdownMenu.Item className="menu-item" onSelect={onNewPlaylist}>
                  <Plus size={17} /> New playlist…
                </DropdownMenu.Item>
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>
          )}
          <DropdownMenu.Item className="menu-item" onSelect={onEdit}>
            <Pencil size={17} /> Edit details…
          </DropdownMenu.Item>
          <DropdownMenu.Item className="menu-item" asChild>
            <Link to="/item/$id" params={{ id: String(track.itemId) }}>
              <Disc3 size={17} /> Go to album
            </Link>
          </DropdownMenu.Item>
          {playlist && (
            <>
              <DropdownMenu.Separator className="menu-separator" />
              <DropdownMenu.Item className="menu-item" disabled={playlist.first} onSelect={() => playlist.move(-1)}>
                <ChevronUp size={17} /> Move up
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu-item" disabled={playlist.last} onSelect={() => playlist.move(1)}>
                <ChevronDown size={17} /> Move down
              </DropdownMenu.Item>
              <DropdownMenu.Item className="menu-item danger" onSelect={playlist.remove}>
                <X size={17} /> Remove from playlist
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * A list of tracks to play: "Play" and "Shuffle" for all of them, and per track play, favorite and
 * a menu. Long lists are virtualized. In a playlist, tracks can be moved and removed.
 */
export function TrackList({ filter, empty, playlistId, showAlbum = true, compact = false, find = "", sort = "", lead, extra, head, tail, folded = false }: {
  filter: TrackFilter;
  /** Above the songs and below them, scrolling with them (D-376): Music's Tracks view puts its
   *  Digital line above and its online items below. */
  head?: ReactNode;
  tail?: ReactNode;
  /** The songs folded away under their line (D-284). */
  folded?: boolean;
  /** An artist's or a playlist's Back and name, first in the bar (D-185), as Recently played has its Play first. */
  lead?: ReactNode;
  /** A playlist's own buttons, after Play and Shuffle. */
  extra?: ReactNode;
  empty: string;
  playlistId?: number;
  showAlbum?: boolean;
  /** Inside an item page: no own scrolling. */
  compact?: boolean;
  /** Music's tabs (D-184): words to find in a title, artist, album or genre, and a sort. */
  find?: string;
  sort?: string;
}) {
  const music = useMusic();
  const playAndShow = usePlayAndShow();
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();
  // Rows as big as the Size slider says (D-184), from 38 to 66 px; a playlist's too (D-185), as
  // Recently played and Favorites.
  const ROW = compact ? BASE_ROW : Math.round(38 + ((cardSizeOf(preferences, "music") - 110) / 150) * 28);
  const fetched = useTracks(filter);
  const tracks = useMemo(() => {
    if (!fetched.data || playlistId != null) return fetched;
    const w = find.trim().toLowerCase();
    let list = w ? fetched.data.filter((t) => [t.title, t.artist, t.album, t.genre].some((x) => x?.toLowerCase().includes(w))) : [...fetched.data];
    const text = (a: string | null, b: string | null) => (a ?? "\uffff").localeCompare(b ?? "\uffff", undefined, { numeric: true, sensitivity: "base" });
    if (sort === "title") list = list.sort((a, b) => text(a.title, b.title));
    if (sort === "artist") list = list.sort((a, b) => text(a.artist, b.artist) || text(a.title, b.title));
    if (sort === "album") list = list.sort((a, b) => text(a.album, b.album) || (a.number ?? 0) - (b.number ?? 0));
    if (sort === "duration") list = list.sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0));
    return { ...fetched, data: list };
  }, [fetched, find, sort, playlistId]);
  const [editing, setEditing] = useState<Track | null>(null);
  const [creating, setCreating] = useState<number[] | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // What stands above the songs in the scroller: the rows are placed below it.
  const above = useRef<HTMLDivElement>(null);
  const [aboveHeight, setAboveHeight] = useState(0);
  const hasHead = !!head;
  useLayoutEffect(() => {
    const element = above.current;
    if (!element) {
      setAboveHeight(0);
      return;
    }
    setAboveHeight(element.offsetHeight);
    const observer = new ResizeObserver(() => setAboveHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasHead]);
  const list = tracks.data ?? [];
  const ids = list.map((t) => t.id);
  // In a playlist, tracks are dragged into a new order by their handle.
  const reorder = useVirtualReorder(ROW, scroller, (from, to) => void setPlaylist(arrayMove(ids, from, to)));
  const virtual = useVirtualizer({
    count: compact || folded ? 0 : list.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    scrollMargin: aboveHeight,
    overscan: 8,
    rangeExtractor: (range) => {
      const indexes = defaultRangeExtractor(range);
      const dragged = reorder.dragging;
      return dragged != null && !indexes.includes(dragged) ? [...indexes, dragged].sort((a, b) => a - b) : indexes;
    },
  });

  // A new size from the slider: the rows are measured again (D-184).
  useEffect(() => virtual.measure(), [ROW, virtual]);
  const favorite = async (track: Track) => {
    await api.musicSetFavorite(track.id, !track.favorite);
    music.updateTrack({ ...track, favorite: !track.favorite });
    void queryClient.invalidateQueries({ queryKey: ["tracks"] });
  };
  const setPlaylist = async (next: number[]) => {
    if (playlistId == null) return;
    // Shown in the new order at once.
    const byId = new Map(list.map((t) => [t.id, t]));
    queryClient.setQueryData(["tracks", filter], next.map((id) => byId.get(id)).filter(Boolean));
    await api.playlistSet(playlistId, next);
    playlistsChanged(queryClient);
  };

  const row = (track: Track, index: number, style?: React.CSSProperties) => {
    const playing = music.current?.id === track.id;
    return (
      <div
        key={`${track.id}:${index}`}
        className={`track-row${playing ? " playing" : ""}${playlistId != null ? " reorderable" : ""}`}
        style={playlistId != null ? ({ ...style, ...reorder.style(index), "--row": `${ROW}px` } as React.CSSProperties) : ({ ...style, "--row": `${ROW}px` } as React.CSSProperties)}
        onDoubleClick={() => void playAndShow(ids, index)}
      >
        {playlistId != null && !compact && (
          <span {...reorder.handle(index, list.length)} aria-label={`Drag ${track.title}`}>
            <GripVertical size={16} />
          </span>
        )}
        <button type="button" className="track-play" aria-label={`Play ${track.title}`} onClick={() => void playAndShow(ids, index)}>
          <span className="track-no">{playing ? <AudioLines size={15} /> : (track.number ?? index + 1)}</span>
          <Play size={15} className="track-play-icon" />
        </button>
        {/* The song's cover between its number and its title (D-185), framed as it was set. */}
        <span className="track-cover" aria-hidden>
          <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} iconOnly />
        </span>
        <div className="track-title">
          <strong>{track.title}</strong>
          <span>
            <Marquee hover text={[track.artist, showAlbum ? track.album : null].filter(Boolean).join(" · ")} />
          </span>
        </div>
        <span className="track-genre">{track.genre ?? ""}</span>
        <span className="track-time">{duration(track.durationMs)}</span>
        {track.online ? (
          // Online songs are never favorites (D-185); the cell stays, so the rows line up.
          <span aria-hidden />
        ) : (
          <button type="button" className="icon-btn" aria-pressed={track.favorite} aria-label={track.favorite ? "Remove from favorites" : "Add to favorites"} onClick={() => void favorite(track)}>
            {/* A heart, as favorites are everywhere in the library (D-185). */}
            <Heart size={16} fill={track.favorite ? "currentColor" : "none"} />
          </button>
        )}
        <TrackMenu
          track={track}
          onEdit={() => setEditing(track)}
          onNewPlaylist={() => setCreating([track.id])}
          playlist={
            playlistId != null
              ? {
                  first: index === 0,
                  last: index === list.length - 1,
                  move: (step) => {
                    const next = [...ids];
                    [next[index], next[index + step]] = [next[index + step], next[index]];
                    void setPlaylist(next);
                  },
                  remove: () => void setPlaylist(ids.filter((_, i) => i !== index)),
                }
              : undefined
          }
        />
      </div>
    );
  };

  return (
    <div className="track-list">
      <div className="track-actions">
        {lead}
        <button type="button" className="btn btn-primary btn-sm" disabled={list.length === 0} onClick={() => void playAndShow(ids, 0)}>
          <Play size={15} /> Play
        </button>
        <button type="button" className="btn btn-sm" disabled={list.length < 2} onClick={() => void playAndShow(shuffled(ids), 0)}>
          <Shuffle size={15} /> Shuffle
        </button>
        {list.some((t) => !t.online) && playlistId == null && (
          <button type="button" className="btn btn-sm" onClick={() => setCreating(list.filter((t) => !t.online).map((t) => t.id))}>
            <ListMusic size={15} /> Save as playlist
          </button>
        )}
        {extra}
        <span className="hint">{tracks.isLoading ? "" : `${list.length} track${list.length === 1 ? "" : "s"}`}</span>
      </div>
      {music.error && <div className="dialog-error">{music.error}</div>}
      {!tracks.isLoading && list.length === 0 && !tail ? (
        <p className="hint">{find.trim() && fetched.data?.length ? `No track matches “${find.trim()}”.` : empty}</p>
      ) : compact ? (
        <div className="track-rows">{list.map((track, index) => row(track, index))}</div>
      ) : (
        <div ref={scroller} className="track-rows scroll">
          {head && <div ref={above}>{head}</div>}
          <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {virtual.getVirtualItems().map((item) => row(list[item.index], item.index, { position: "absolute", top: item.start - aboveHeight, left: 0, right: 0, height: ROW }))}
          </div>
          {tail}
        </div>
      )}
      {editing && <EditTrackDialog track={editing} open onOpenChange={(open) => !open && setEditing(null)} />}
      <NewPlaylistDialog tracks={creating ?? []} open={creating !== null} onOpenChange={(open) => !open && setCreating(null)} />
    </div>
  );
}
