import { useEffect, useRef, type ReactNode } from "react";
import type { ArcadeGame, ArcadePlatform, ItemCard, TileCover } from "../../lib/api";
import { clipOf } from "../../components/CoverPreview";
import { coverViewOf } from "../../components/common";
import { formatLabel } from "../../lib/format";
import { useCoverShape, usePreferences } from "../../lib/preferences";
import { logoOf } from "../arcade/logos";
import { consoleOf, gameAspect, lastPlayed, playTime, showsWhole } from "../arcade/shared";
import type { Back } from "./gl/backs";
import type { IconName } from "./gl/glyphs";
import type { Print } from "./gl/textures";
import { bodyOf, type Kind, type ThingSpec } from "./gl/things";
import { stage } from "./gl/stage";
import { Button, Grid, spanOf, ThingTile, useGo, type Info } from "./kit";
import { quietly } from "./sounds";

/** The library's items and Arcade's games as Big Picture shows them (D-390): what object each one is, and what's said of it. */

/** The plastic of each console's boxes; a jewel case or a cardboard box where that's what its games came in. */
const BOXES: Partial<Record<ArcadePlatform, { kind?: Kind; color: string }>> = {
  gamecube: { color: "#1b1a22" },
  wii: { color: "#e4e9ee" },
  wiiu: { color: "#1f9fd6" },
  switch: { color: "#d5202b" },
  n64: { kind: "box", color: "#7d8a3c" },
  nes: { kind: "box", color: "#8b8b8f" },
  snes: { kind: "box", color: "#6b5f9c" },
  gb: { kind: "box", color: "#8d8f86" },
  gbc: { kind: "box", color: "#7a4fa3" },
  gba: { kind: "box", color: "#4f55a8" },
  ds: { color: "#16171b" },
  "3ds": { color: "#dfe3e8" },
  ps1: { kind: "jewel", color: "#8e9197" },
  ps2: { color: "#0e1017" },
  ps3: { color: "#c3ccd6" },
  psp: { color: "#cdd6de" },
  dreamcast: { kind: "jewel", color: "#e2772a" },
  pce: { kind: "jewel", color: "#c9c9c9" },
  saturn: { color: "#23252b" },
  segacd: { color: "#23252b" },
  genesis: { color: "#121214" },
  sms: { color: "#20232a" },
  gamegear: { kind: "box", color: "#23252b" },
  sg1000: { kind: "box", color: "#23252b" },
  ogxbox: { color: "#2f8f2c" },
  x360: { color: "#67b32e" },
  arcade: { kind: "box", color: "#7c2030" },
  atari2600: { kind: "box", color: "#7a3b22" },
  other: { color: "#2a2d38" },
  pc: { color: "#14161d" },
};

/**
 * A game's cover as Arcade shows it (D-398): framed as it was adjusted; one of another shape than its box, whole
 * on a card of its colour (D-405); a launcher's own art filling it (D-184).
 */
export function gamePrint(game: ArcadeGame): Print {
  return { key: game.coverKey, title: game.title, color: game.coverColor ?? BOXES[game.platform]?.color, icon: "arcade", view: coverViewOf(game), whole: showsWhole(game) };
}
/** The same on something of another shape: a collection's side. */
export const gameOnSet = (game: ArcadeGame): Print => ({ ...gamePrint(game), box: gameAspect(game) });

/** What a game's back says (D-401): the console or the store it's of, in its colour. */
const gameBack = (game: ArcadeGame): Back => ({ kind: "game", logo: logoOf(game), of: consoleOf(game), title: game.title });

export function gameThing(game: ArcadeGame, more: Partial<ThingSpec> = {}): ThingSpec {
  const box = BOXES[game.platform] ?? { color: "#1b1d26" };
  const aspect = gameAspect(game);
  // Only a square one is a jewel case: with every box in Steam's shape (D-198), they're all cases.
  const kind = box.kind === "jewel" && Math.abs(aspect - 1) > 0.12 ? "case" : (box.kind ?? "case");
  return {
    id: `game:${game.id}`,
    kind,
    aspect: bodyOf(kind, aspect),
    color: box.color,
    print: gamePrint(game),
    back: gameBack(game),
    spine: { kind: "game", title: game.title, color: game.coverColor ?? box.color, logo: logoOf(game), of: consoleOf(game) },
    ...more,
  };
}

export const stars = (rating: number | null | undefined) => (rating ? "★".repeat(rating) + "☆".repeat(5 - rating) : null);

export function gameInfo(game: ArcadeGame): Info {
  const when = lastPlayed(game.lastPlayedAt);
  return {
    title: game.title,
    facts: [consoleOf(game), game.playSeconds > 0 ? null : "Not played yet", when && `Last played ${when}`],
    favorite: game.isFavorite,
    completed: game.completedAt ? "Completed" : null,
    rating: game.rating,
    figure: game.playSeconds > 0 ? [playTime(game.playSeconds), "played"] : null,
  };
}

const KIND_ICON: Record<string, IconName> = { book: "library", comic: "library", audio: "music", video: "play", image: "home", generic: "library" };

/** What an item is made of, from what it is and the shape its cover has. */
export function itemKind(item: { handler: string; category?: string | null }, shape: string): Kind {
  if (item.handler === "audio") return shape === "disc" ? "disc" : "jewel";
  if (item.handler === "image") return "photo";
  if (item.handler === "video") return item.category === "videos" ? "screen" : "film";
  if (item.handler === "book" || item.handler === "comic") return "book";
  return "box";
}

const CASES: Record<string, string> = { "uhd-bluray": "#0b0c10", bluray: "#1b56b8", "bluray-3d": "#1b56b8", dvd: "#111216" };

/** Covers on something of another shape, each in the shape it has in its category and framed as its item is (D-398). */
export function useCoverPrints() {
  const shapeOf = useCoverShape();
  return (covers: TileCover[]): Print[] =>
    covers.map((cover) => ({
      key: cover.key,
      color: cover.color,
      view: cover.view?.key === cover.key ? cover.view : null,
      box: cover.box ?? shapeOf({ handler: cover.handler, category: cover.category ?? null, coverShape: cover.coverShape ?? null, aspect: cover.aspect ?? null }).aspect,
    }));
}

export function useItemThing() {
  const shapeOf = useCoverShape();
  return (item: ItemCard, more: Partial<ThingSpec> = {}): ThingSpec => {
    const { shape, aspect } = shapeOf(item);
    const kind = itemKind(item, shape);
    return {
      id: `item:${item.id}`,
      kind,
      aspect: bodyOf(kind, aspect),
      color: kind === "film" ? (CASES[item.discFormat ?? "dvd"] ?? "#111216") : item.coverColor,
      print: { key: item.coverKey, title: item.title, color: item.coverColor, icon: KIND_ICON[item.handler], view: coverViewOf(item) },
      back: kind === "film" ? { kind: item.kind === "series" ? "series" : "movie", title: item.title, year: item.year, disc: item.discFormat ? formatLabel(item.discFormat) : null } : undefined,
      spine:
        kind === "film"
          ? { kind: item.kind === "series" ? "series" : "movie", title: item.title, color: item.coverColor, foot: item.year ? String(item.year) : null, disc: item.discFormat ? formatLabel(item.discFormat) : null }
          : kind === "book"
            ? { kind: "book", title: item.title, color: item.coverColor }
            : undefined,
      ...more,
    };
  };
}

/** What kind of thing an item is, in words: "Movie", "Manga", "MP4"… and where it plays from, if not here. */
export function itemSort(item: Pick<ItemCard, "category" | "kind" | "handler" | "formats" | "online" | "source" | "link">): string | null {
  const format = item.formats[0]?.toUpperCase().replace("JPEG", "JPG").replace("TIFF", "TIF") ?? null;
  if (item.link) return `${item.kind === "series" ? "Series" : "Movie"} on ${item.source ?? "its server"}`;
  if (item.online) return `Online, from ${item.source ?? "its site"}`;
  if (item.category === "video") return item.kind === "series" ? "Series" : "Movie";
  if (item.category === "books") return item.kind === "comic" ? "Comic" : item.kind === "manga" ? "Manga" : "Book";
  if (item.handler === "audio" || item.handler === "image" || item.category === "videos") return format;
  return null;
}

export function itemInfo(item: ItemCard): Info {
  const reads = item.handler === "book" || item.handler === "comic";
  const progress = item.category === "videos" ? null : item.progress;
  const started = progress != null && progress > 0.01 && progress < 0.999;
  return {
    title: item.title,
    facts: [item.subtitle, item.year ? String(item.year) : null, itemSort(item), item.source && !item.online && !item.link ? `From ${item.source}` : null],
    favorite: item.isFavorite,
    completed: item.completed ? (reads ? "Read" : "Watched") : null,
    progress,
    figure: started ? [`${Math.round(progress * 100)}%`, reads ? "read" : "watched"] : null,
  };
}

/** How high what's on a wall is, more or less: each row fills the page. */
export const TILE = 214;

/** The library's items, on a wall. */
export function ItemWall({ items }: { items: ItemCard[] }) {
  const thing = useItemThing();
  return (
    <Grid of={items} span={(item) => spanOf(thing(item))} height={TILE}>
      {(item, index, height) => <ItemTile key={item.id} item={item} height={height} autofocus={index === 0} />}
    </Grid>
  );
}

/** What a list asked for with more of it holds until it comes: what it had, so nothing leaves its place (D-404). `key` is the query's, how many last. */
export const keepWhileMore =
  (key: readonly unknown[]) =>
  <T,>(before: T | undefined, query: { queryKey: readonly unknown[] } | undefined): T | undefined =>
    query && query.queryKey.length === key.length && key.slice(0, -1).every((part, i) => part === query.queryKey[i]) ? before : undefined;

/** The most of a list there is at once. */
export const MOST = 2000;

/** A long list on a wall, more of it when it's asked: the page stays where it was, and the first of the new ones is chosen (D-404). */
export function LongWall({ list, more }: { list: { items: ItemCard[]; total: number } | undefined; more: () => void }) {
  const items = list?.items ?? [];
  const left = (list?.total ?? 0) - items.length;
  const { preferences } = usePreferences();
  const cursor = preferences.bigPicture.navigation === "cursor";
  const had = useRef<number | null>(null);
  const wall = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (had.current == null || items.length <= had.current) return;
    const first = wall.current?.querySelector<HTMLElement>(`[data-item="${items[had.current].id}"]`);
    had.current = null;
    // With the cursor, what it points at is chosen.
    if (!first || cursor) return;
    quietly(() => first.focus({ preventScroll: true }));
    stage.bring(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);
  return (
    <div ref={wall}>
      <ItemWall items={items} />
      {left > 0 && items.length < MOST && (
        <div className="bp-more">
          <Button
            onPress={() => {
              had.current = items.length;
              more();
            }}
          >
            Show more ({left.toLocaleString()} left)
          </Button>
        </div>
      )}
    </div>
  );
}

/** Collections, playlists or artists, on a wall. */
export function SetWall<T>({ of, kind, children }: { of: T[]; kind: SetKind; children: (one: T, index: number, height: number) => ReactNode }) {
  return (
    <Grid of={of} span={() => spanOf({ kind, aspect: 1 }, SET)} height={224} gap={38} className="sets">
      {children}
    </Grid>
  );
}

/** An item to choose; it opens its page. */
export function ItemTile({ item, height = TILE, autofocus, detail, children }: { item: ItemCard; height?: number; autofocus?: boolean; detail?: string; children?: ReactNode }) {
  const go = useGo();
  const thing = useItemThing();
  const spec = thing(item);
  return (
    <ThingTile
      spec={spec}
      info={itemInfo(item)}
      height={height}
      item={item.id}
      favorite={item.isFavorite}
      completed={item.completed}
      progress={item.category === "videos" ? null : item.progress}
      autofocus={autofocus}
      name={item.title}
      detail={detail}
      clip={item.category === "videos" && !item.online && item.id > 0 ? () => clipOf(item.id) : undefined}
      onOpen={() => go({ screen: "item", id: item.id })}
    >
      {children}
    </ThingTile>
  );
}

/** A game to choose; it opens its page, where it's played from (D-120). */
export function GameTile({ game, height = TILE, autofocus, bare, detail, children }: { game: ArcadeGame; height?: number; autofocus?: boolean; bare?: boolean; detail?: string; children?: ReactNode }) {
  const go = useGo();
  return (
    <ThingTile
      spec={gameThing(game)}
      info={gameInfo(game)}
      height={height}
      game={game.id}
      favorite={game.isFavorite}
      completed={!!game.completedAt}
      autofocus={autofocus}
      name={game.title}
      bare={bare}
      detail={detail}
      onOpen={() => go({ screen: "game", id: game.id })}
    >
      {children}
    </ThingTile>
  );
}

type SetKind = "cube" | "fan" | "record";
/** A set's own width by its height: its covers fan out past it. */
const SET = 1.08;

/** A collection, playlist or artist to choose: its object with its covers on it, and its name under it. */
export function SetTile({ id, kind, name, detail, covers, sort, color, icon, height = 224, autofocus, onOpen, children }: { id: string; kind: SetKind; name: string; detail: string; covers: Print[]; sort: string; color?: string | null; icon: IconName; height?: number; autofocus?: boolean; onOpen: () => void; children?: ReactNode }) {
  const prints = covers.filter((cover, i) => covers.findIndex((other) => other.key === cover.key) === i).slice(0, 5);
  const blank = { key: null, title: name, color: color ?? "#39405a", icon };
  return (
    <ThingTile
      spec={{ id, kind, aspect: 1, color, print: prints[0] ?? blank, prints: prints.slice(1) }}
      info={{ title: name, facts: [sort, detail] }}
      height={height}
      width={height * SET}
      name={name}
      detail={detail}
      autofocus={autofocus}
      onOpen={onOpen}
    >
      {children}
    </ThingTile>
  );
}
