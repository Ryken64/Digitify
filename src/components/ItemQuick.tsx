import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DropdownMenu } from "radix-ui";
import { BookOpen, Check, CheckCheck, ChevronRight, Copy, ExternalLink, Eye, FolderPlus, Info, ListEnd, ListMusic, ListPlus, Play, Plus, Heart, Trash } from "lucide-react";
import { api, type ItemCard } from "../lib/api";
import { libraryChanged, useCollectionTree, useItem, playlistsChanged } from "../lib/queries";
import { useMusic } from "../lib/music/MusicProvider";
import { usePlayAndShow } from "../features/music/playAndShow";
import { NewPlaylistDialog, usePlaylists } from "../features/music/Tracks";
import { AddToCollectionDialog } from "../features/organize/dialogs";
import { QuickMenu } from "./QuickMenu";
import { useSelection } from "../lib/selection";
import { RemoveItemDialog } from "../features/item/forms";
import { copyable, copyFiles } from "../lib/copyFiles";

/**
 * An item's collections, as menu items (D-185): its category's collections (one level, D-090) with a
 * tick on each it's in, or a new one. It can be in several, as a game in Arcade's: picking one puts
 * it in, or takes it out when ticked.
 */
function CollectionChoices({ item, current, onNew }: { item: { id: number; category: string }; current: number[]; onNew: () => void }) {
  const queryClient = useQueryClient();
  const tree = useCollectionTree(item.category);
  const top = (tree.data ?? []).filter((node) => node.depth === 0);
  const toggle = (collection: number) =>
    void api
      .itemsBulk([item.id], [current.includes(collection) ? { op: "removeFromCollection", collection } : { op: "addToCollection", collection }])
      .then(() => libraryChanged(queryClient));
  return (
    <>
      {top.map((node) => (
        <DropdownMenu.Item key={node.id} className="menu-item" onSelect={() => toggle(node.id)}>
          <span className="menu-check">{current.includes(node.id) && <Check size={15} strokeWidth={3} aria-label="In this collection" />}</span>
          {node.name}
        </DropdownMenu.Item>
      ))}
      {top.length > 0 && <DropdownMenu.Separator className="menu-separator" />}
      <DropdownMenu.Item className="menu-item" onSelect={onNew}>
        <FolderPlus size={17} /> New collection…
      </DropdownMenu.Item>
    </>
  );
}

/**
 * Songs' playlists, as menu items (D-185): a tick on those that have them, or a new one. Picking a
 * ticked one takes the song out of it, as an item's collection unticks.
 */
function PlaylistChoices({ tracks, onNew }: { tracks: number[]; onNew: () => void }) {
  const queryClient = useQueryClient();
  const playlists = usePlaylists();
  const member = useQuery({ queryKey: ["track-playlists", tracks[0]], queryFn: () => api.trackPlaylists(tracks[0]), enabled: tracks.length === 1 });
  const inList = new Set(member.data ?? []);
  return (
    <>
      {playlists.data?.map((list) => (
        <DropdownMenu.Item
          key={list.id}
          className="menu-item"
          disabled={!tracks.length}
          onSelect={() =>
            void (inList.has(list.id) ? api.playlistRemove(list.id, tracks[0]) : api.playlistAdd(list.id, tracks)).then(() => playlistsChanged(queryClient))
          }
        >
          <span className="menu-check">{inList.has(list.id) && <Check size={15} strokeWidth={3} aria-label="In this playlist" />}</span>
          {list.name}
        </DropdownMenu.Item>
      ))}
      {playlists.data?.length ? <DropdownMenu.Separator className="menu-separator" /> : null}
      <DropdownMenu.Item className="menu-item" disabled={!tracks.length} onSelect={onNew}>
        <Plus size={17} /> New playlist…
      </DropdownMenu.Item>
    </>
  );
}

/**
 * An item page's Add to collection, beside Add to favorites (D-185); it replaced the Organize panel.
 * Always "Add to collection", as Add to playlist (D-196): the collections it's in are ticked in its
 * list, and named in the path above the title.
 */
export function CollectionButton({ item }: { item: { id: number; title: string; category: string; collections: { id: number; name: string }[]; game?: { id: number } | null } }) {
  const [creating, setCreating] = useState(false);
  const inside = item.collections;
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" className="btn" title="Add to collection">
            <FolderPlus size={16} /> Add to collection
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu collection-menu" align="start" sideOffset={6}>
            <CollectionChoices item={item} current={inside.map((c) => c.id)} onNew={() => setCreating(true)} />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <AddToCollectionDialog open={creating} onOpenChange={setCreating} ids={[item.id]} title={`Add “${item.title}” to a collection`} initialCategory={item.category} initialCollection={null} addOnly={!!item.game} />
    </>
  );
}

/** A song's Add to playlist, beside Add to favorites (D-185): music goes in playlists, not collections. */
export function PlaylistButton({ tracks, small = false }: { tracks: number[]; small?: boolean }) {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" className={small ? "icon-btn" : "btn"} aria-label="Add to playlist" title="Add to playlist" disabled={!tracks.length}>
            <ListMusic size={small ? 17 : 16} />
            {!small && "Add to playlist"}
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu collection-menu" align="start" sideOffset={6}>
            <PlaylistChoices tracks={tracks} onNew={() => setCreating(true)} />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <NewPlaylistDialog tracks={tracks} open={creating} onOpenChange={setCreating} />
    </>
  );
}

/**
 * The ⋯ on a library cover (D-185), as on a game's: what fits the kind of item. Play, Read or View;
 * songs into the queue; Mark as watched or read; favorite; its collection, or a song's playlists;
 * and its details; Select; and Remove… at the end, asking first (D-250).
 */
export function ItemQuickMenu({ item }: { item: ItemCard }) {
  const selection = useSelection();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const music = useMusic();
  const playAndShow = usePlayAndShow();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<"collection" | "playlist" | "remove" | null>(null);
  const song = item.handler === "audio";
  const detail = useItem(item.id, open || creating != null);
  const tracks = useQuery({ queryKey: ["tracks", "of-item", item.id], queryFn: () => api.musicTracks({ items: [item.id] }), enabled: song && (open || creating != null) });
  const trackIds = (tracks.data ?? []).map((t) => t.id);
  const done = (work: Promise<unknown>) => void work.then(() => libraryChanged(queryClient)).catch(() => {});
  // A network copy plays here like a file; a streaming link opens in the browser (D-241).
  const watch = item.handler === "video" && ((!item.online && !item.missing) || item.link === "network");
  const streaming = item.link === "streaming";
  // A video or song saved online plays on its own page, in its service's player (D-029, D-250).
  const online = !!item.online && !item.link;
  const read = (item.handler === "book" || item.handler === "comic") && !item.missing;
  // Watched is for movies and series only, never a video of Videos (D-278).
  const markWatched = (watch || streaming) && item.category !== "videos";
  const finished = !!item.completed || (item.progress ?? 0) >= 0.999;
  const dialogs = (
    <>
      {creating === "playlist" && <NewPlaylistDialog tracks={trackIds} open onOpenChange={(o) => !o && setCreating(null)} />}
      {creating === "collection" && (
        <AddToCollectionDialog
          open
          onOpenChange={(o) => !o && setCreating(null)}
          ids={[item.id]}
          title={`Add “${item.title}” to a collection`}
          initialCategory={item.category}
          initialCollection={null}
          addOnly={!!item.gameMedia}
        />
      )}
      {creating === "remove" && detail.data && <RemoveItemDialog item={detail.data} open stay onOpenChange={(o) => !o && setCreating(null)} />}
    </>
  );
  return (
    <QuickMenu
      label={item.title}
      onOpenChange={setOpen}
      dialogs={dialogs}
      // A game's clip or screenshot offers Select only where it can be picked (D-297).
      selectId={item.gameMedia && !selection?.gameMedia ? undefined : item.id}
      footer={
        // Last, below its own line and in red, and it asks first (D-250).
        <DropdownMenu.Item className="menu-item danger" onSelect={() => setCreating("remove")}>
          <Trash size={16} /> Remove…
        </DropdownMenu.Item>
      }
    >
            {/* An online song plays in its service's player, not in the queue (D-185). */}
            {song && !item.online && (
              <>
                <DropdownMenu.Item className="menu-item" disabled={!trackIds.length} onSelect={() => void playAndShow(trackIds, 0)}>
                  <Play size={16} /> Play
                </DropdownMenu.Item>
                <DropdownMenu.Item className="menu-item" disabled={!trackIds.length} onSelect={() => void music.enqueue(trackIds, true)}>
                  <ListPlus size={16} /> Play next
                </DropdownMenu.Item>
                <DropdownMenu.Item className="menu-item" disabled={!trackIds.length} onSelect={() => void music.enqueue(trackIds, false)}>
                  <ListEnd size={16} /> Add to queue
                </DropdownMenu.Item>
              </>
            )}
            {watch && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/watch/$id", params: { id: String(item.id) } })}>
                <Play size={16} /> Play
              </DropdownMenu.Item>
            )}
            {online && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/online/$id", params: { id: String(item.id) } })}>
                <Play size={16} /> Play
              </DropdownMenu.Item>
            )}
            {streaming && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void api.onlineOpen(item.id).catch(() => {})}>
                <ExternalLink size={16} /> Play on {item.source}
              </DropdownMenu.Item>
            )}
            {read && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/read/$id", params: { id: String(item.id) } })}>
                <BookOpen size={16} /> {(item.progress ?? 0) > 0 && !finished ? "Continue reading" : "Read"}
              </DropdownMenu.Item>
            )}
            {item.handler === "image" && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/view/$id", params: { id: String(item.id) } })}>
                <Eye size={16} /> View
              </DropdownMenu.Item>
            )}
            {/* Copy (D-221): its file, to paste in a chat or a folder. */}
            {copyable(item) && (
              <DropdownMenu.Item className="menu-item" onSelect={() => void copyFiles([item.id])}>
                <Copy size={16} /> Copy
              </DropdownMenu.Item>
            )}
            {(markWatched || read) && (
              <DropdownMenu.Item className="menu-item" onSelect={() => done(markWatched ? api.watchMark(item.id, null, !finished) : api.readMark(item.id, !finished))}>
                <CheckCheck size={16} /> {finished ? (markWatched ? "Mark as not watched" : "Mark as unread") : markWatched ? "Mark as watched" : "Mark as read"}
              </DropdownMenu.Item>
            )}
            {/* A line only between groups that have something (D-185). */}
            {(song ? !item.online : watch || streaming || online || read || item.handler === "image") && <DropdownMenu.Separator className="menu-separator" />}
            {/* Online music is never a favorite or in a playlist (D-185); online videos, films and series
                and a server's copies are favorites and go in collections like the rest (D-244, D-247). */}
            {!(song && item.online) && (
            <DropdownMenu.Item className="menu-item" onSelect={() => done(api.itemSetFavorite(item.id, !item.isFavorite))}>
              <Heart size={16} fill={item.isFavorite ? "currentColor" : "none"} /> {item.isFavorite ? "Remove from favorites" : "Add to favorites"}
            </DropdownMenu.Item>
            )}
            {/* Online music goes in no playlist; online videos and films go in collections (D-244). */}
            {!(song && item.online) && (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger className="menu-item">
                {song ? <ListMusic size={16} /> : <FolderPlus size={16} />} {song ? "Add to playlist" : "Add to collection"}
                <ChevronRight size={14} className="menu-sub-arrow" />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent className="menu collection-menu" sideOffset={6} onClick={(event) => event.stopPropagation()}>
                  {song ? (
                    <PlaylistChoices tracks={trackIds} onNew={() => setCreating("playlist")} />
                  ) : (
                    <CollectionChoices item={item} current={(detail.data?.collections ?? []).map((c) => c.id)} onNew={() => setCreating("collection")} />
                  )}
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
            )}
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item className="menu-item" asChild>
              <Link to="/item/$id" params={{ id: String(item.id) }}>
                <Info size={16} /> Details
              </Link>
            </DropdownMenu.Item>
    </QuickMenu>
  );
}
