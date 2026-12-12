import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { GameCover, gameAspect } from "../features/arcade/shared";
import { Link } from "@tanstack/react-router";
import { Check, Folder, Gamepad2, ListMusic, Mic2 } from "lucide-react";
import { PlaylistQuick } from "../features/music/PlaylistQuick";
import { CollectionQuick } from "../features/organize/CollectionPage";
import { useSelectable } from "../lib/selection";
import type { Collection, ItemCard } from "../lib/api";
import { CoverMosaic, MosaicPicture } from "./Collage";

/**
 * A collection shown among a view's items (D-030): first in "All", alone in "Collections", square
 * as a playlist's (D-185). It stands in a view's list as an `ItemCard` with `collection` set (and a
 * negative id), so every layout can place it like any cover.
 */
export function collectionCard(collection: Collection, category: string): ItemCard {
  return {
    id: -collection.id,
    title: collection.name,
    subtitle: `${collection.itemCount.toLocaleString()} ${collection.itemCount === 1 ? "item" : "items"}`,
    year: null,
    category,
    handler: "generic",
    coverKey: null,
    coverColor: null,
    isFavorite: false,
    formats: [],
    hasPhysical: false,
    hasDigital: false,
    missing: false,
    progress: null,
    coverShape: "square",
    online: false,
    source: null,
    discFormat: null,
    collection: { id: collection.id, covers: collection.covers, itemCount: collection.itemCount, childCount: collection.childCount, game: collection.game },
  };
}

/** A playlist's or an artist's kind (D-185), or none for a collection. */
const setOf = (item: ItemCard) => item.collection?.set ?? null;
/** Collections, playlists and artists are square (D-185), as Arcade's collections; collections were horizontal (D-030). */
const shapeOf = (_item: ItemCard) => ({ shape: "square", aspect: 1 });
const labelOf = (item: ItemCard) => (setOf(item)?.kind === "playlist" ? "Playlist" : setOf(item)?.kind === "artist" ? "Artist" : item.collection?.game ? "Game" : "Collection");

function Art({ item }: { item: ItemCard }) {
  const c = item.collection!;
  const set = setOf(item);
  // A game's own (D-274): its badge says so, its game's cover fills it.
  const Icon = set?.kind === "playlist" ? ListMusic : set?.kind === "artist" ? Mic2 : c.game ? Gamepad2 : Folder;
  return (
    <span className={`collection-art${set ? " music-set-art" : ""}${c.game ? " game-collection-art" : ""} screen-${Math.abs(c.id) % 5}`}>
      {c.game && c.covers.length > 0 ? (
        <GameCollectionCover game={c.game} coverKey={c.covers[0].key} />
      ) : c.covers.length > 0 ? (
        <CoverMosaic covers={c.covers} />
      ) : (
        <span className="collection-empty">
          <Icon size={34} strokeWidth={2.2} aria-hidden />
        </span>
      )}
      <span className="collection-badge">
        <Icon size={13} strokeWidth={2.6} aria-hidden /> {labelOf(item)}
      </span>
    </span>
  );
}

/**
 * A game's own collection's cover (D-275, D-276): the game's box as Arcade shows it, in its shape and
 * framed as adjusted there, whole inside the square, over a blur of itself.
 */
function GameCollectionCover({ game: id, coverKey }: { game: number; coverKey: string }) {
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames, staleTime: 60_000 });
  const game = games.data?.find((g) => g.id === id);
  const aspect = game ? gameAspect(game) : null;
  return (
    <span className="game-collection-cover" aria-hidden>
      <span className="game-collection-blur">
        <MosaicPicture coverKey={coverKey} />
      </span>
      <span className="game-collection-whole">
        {game && aspect ? (
          <span className="game-collection-box" style={aspect < 1 ? { height: "100%", aspectRatio: aspect } : { width: "100%", aspectRatio: aspect }}>
            <GameCover game={game} />
          </span>
        ) : (
          <MosaicPicture coverKey={coverKey} />
        )}
      </span>
    </span>
  );
}

const to = (item: ItemCard) => {
  const set = setOf(item);
  // A playlist or an artist opens its page in Music (D-185); a collection, its own.
  if (set?.kind === "playlist") return { to: "/library/$scope" as const, params: { scope: item.category }, search: { tab: "playlists", playlist: Number(set.key) } };
  if (set?.kind === "artist") return { to: "/library/$scope" as const, params: { scope: item.category }, search: { tab: "artists", artist: set.key } };
  return { to: "/library/$scope" as const, params: { scope: item.category }, search: { tab: "collections", collection: item.collection!.id } };
};

/** The tick on a selected collection, like an item's (D-036). */
function Tick({ selecting, checked }: { selecting: boolean; checked: boolean }) {
  if (!selecting) return null;
  return (
    <span className={`card-check${checked ? " on" : ""}`} aria-hidden>
      {checked && <Check size={15} strokeWidth={3.2} />}
    </span>
  );
}

/** A collection in the grid: a horizontal cover with its first items fanned out, its name and count. */
export function CollectionCard({ item, width, index }: { item: ItemCard; width?: number; index?: number }) {
  const { selecting, checked, props } = useSelectable(item.id, index);
  return (
    <Link {...to(item)} className="card collection-card" style={width ? { width } : undefined} data-blip {...props}>
      <div className="card-art" data-shape={shapeOf(item).shape} data-vt={`c${item.collection!.id}`} style={{ aspectRatio: shapeOf(item).aspect, position: "relative" }}>
        <Art item={item} />
        <Tick selecting={selecting} checked={checked} />
        {!selecting && <SetQuick item={item} />}
      </div>
      <div className="card-title">{item.title}</div>
      <div className="card-sub">{item.subtitle}</div>
    </Link>
  );
}

/** A playlist's ⋯, as a song's, and a collection's, as a playlist's (D-185), in every view (D-207). */
function SetQuick({ item }: { item: ItemCard }) {
  const set = setOf(item);
  if (set?.kind === "playlist") return <PlaylistQuick id={Number(set.key)} />;
  return set ? null : <CollectionQuick category={item.category} id={item.collection!.id} name={item.title} game={item.collection!.game ?? null} />;
}

/** A collection as a row of the list view. */
export function CollectionRowItem({ item, top, index }: { item: ItemCard; top: number; index?: number }) {
  const { selecting, checked, props } = useSelectable(item.id, index);
  return (
    <Link {...to(item)} className="list-row collection-list-row" style={{ top, height: 54 }} {...props}>
      <span className="thumb" data-shape={shapeOf(item).shape} data-vt={`c${item.collection!.id}`} style={{ position: "relative" }}>
        <Art item={item} />
        <Tick selecting={selecting} checked={checked} />
      </span>
      <span className="title">{item.title}</span>
      <span className="cell">{item.subtitle}</span>
      <span className="cell" />
      <span className="cell" />
      <span className="cell">{labelOf(item)}</span>
      <span className="row-quick">{!selecting && <SetQuick item={item} />}</span>
    </Link>
  );
}

/** A collection standing on a shelf. */
export function CollectionShelfItem({ item, height, index }: { item: ItemCard; height: number; index?: number }) {
  const { selecting, checked, props } = useSelectable(item.id, index);
  return (
    <Link {...to(item)} className="shelf-item" title={item.title} data-blip {...props}>
      <div className="shelf-cover collection-shelf" data-shape={shapeOf(item).shape} data-vt={`c${item.collection!.id}`} style={{ width: height * shapeOf(item).aspect, aspectRatio: shapeOf(item).aspect, position: "relative" }}>
        <Art item={item} />
        <Tick selecting={selecting} checked={checked} />
        {!selecting && <SetQuick item={item} />}
      </div>
    </Link>
  );
}

/** A collection in the detailed view. */
export function CollectionDetailRow({ item, top, height, index }: { item: ItemCard; top: number; height: number; index?: number }) {
  const { selecting, checked, props } = useSelectable(item.id, index);
  return (
    <Link {...to(item)} className="detail-row" style={{ top, height }} data-blip {...props}>
      <div className="detail-cover" data-shape={shapeOf(item).shape} data-vt={`c${item.collection!.id}`} style={{ height: height - 26, aspectRatio: shapeOf(item).aspect, position: "relative" }}>
        <Art item={item} />
        <Tick selecting={selecting} checked={checked} />
        {!selecting && <SetQuick item={item} />}
      </div>
      <div className="detail-body">
        <div className="detail-title">
          <strong>{item.title}</strong>
        </div>
        <div className="detail-facts">
          <span className="chip">{labelOf(item)}</span>
          <span className="detail-fact">{item.subtitle}</span>
        </div>
      </div>
    </Link>
  );
}

/** A collection in the carousel: the front one opens, a side one comes to the front. */
export function CollectionCarouselItem({ item, front, style, onPick }: { item: ItemCard; front: boolean; style: CSSProperties; onPick: () => void }) {
  return (
    <Link
      {...to(item)}
      className={`carousel-item collection-carousel${front ? " front" : ""}`}
      data-vt={`c${item.collection!.id}`}
      data-shape={shapeOf(item).shape}
      style={style}
      title={item.title}
      draggable={false}
      tabIndex={front ? 0 : -1}
      onClick={(event) => {
        if (!front) {
          event.preventDefault();
          onPick();
        }
      }}
    >
      <Art item={item} />
      {front && <SetQuick item={item} />}
    </Link>
  );
}
