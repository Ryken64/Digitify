import { useRef, type PointerEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen, Circle, CircleCheck, ExternalLink, Eye, Gamepad2, Heart, Play } from "lucide-react";
import { viewList } from "../../lib/routes";
import { api, artworkUrl, photoAspect, saidShape, type Episode, type ItemDetail } from "../../lib/api";
import { clipOf } from "../../components/CoverPreview";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePreferences } from "../../lib/preferences";
import { libraryChanged } from "../../lib/queries";
import { consoleOf, lastPlayed, playTime, useArcade, useLaunch } from "../arcade/shared";
import { PlatformLogo } from "../arcade/logos";
import { episodeCode, useEpisodeThumbs } from "../item/SeriesEpisodes";
import { isSeries, linkOf } from "../item/WatchPanels";
import { glowing, type Section } from "./gl/sections";
import { stage } from "./gl/stage";
import { bodyOf, type ThingSpec } from "./gl/things";
import { Meter, timeFigure } from "./figures";
import { gameThing, itemSort, useItemThing } from "./library";
import { Button, Empty, Page, Row, ThingTile, useGo, useSection } from "./kit";
import { bpSound } from "./sounds";
import { Figure, Thing } from "./Stage";

/**
 * The page of one thing in Big Picture (D-120, D-390): the thing itself, large, standing over a ring of
 * little cubes, turned with the right stick (or dragged); beside it what it is and what to do with it. The
 * room takes its cover's colour.
 */
export function One({ spec, clip, section, color, mark, eyebrow, title, sub, children, below }: { spec: ThingSpec; clip?: () => Promise<string | null>; section: Section; color: string | null; mark: { item?: number; game?: number; favorite: boolean }; eyebrow: ReactNode; title: string; sub?: string | null; children: ReactNode; below?: ReactNode }) {
  useSection(section, glowing(color));
  const sleeve = spec.kind === "jewel" || spec.kind === "record";
  // The mouse turns it by dragging.
  const drag = useRef<number | null>(null);
  const move = (event: PointerEvent) => {
    if (drag.current === null) return;
    stage.turn((event.clientX - drag.current) * 0.011);
    drag.current = event.clientX;
  };
  return (
    <Page className="bp-one-page">
      <div className="bp-one" data-item={mark.item} data-game={mark.game} data-favorite={mark.favorite || undefined}>
        <div
          className={`bp-one-art${sleeve ? " sleeve" : ""}`}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            drag.current = event.clientX;
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <Thing spec={{ ...spec, big: true, plinth: true }} clip={clip} />
        </div>
        <div className="bp-one-words">
          <span className="bp-eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          {sub && <p className="bp-one-sub">{sub}</p>}
          {children}
        </div>
      </div>
      {below}
    </Page>
  );
}

const Stars = ({ rating }: { rating: number }) => (
  <span className="bp-stars" aria-label={`Your rating: ${rating} of 5`}>
    {"★".repeat(rating)}
    <i>{"★".repeat(5 - rating)}</i>
  </span>
);

/** Favorite or not, with its hearts and its sound. */
function FavoriteButton({ on, onToggle }: { on: boolean; onToggle: () => Promise<unknown> }) {
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <span ref={ref} className="bp-button-place">
      <Button
        icon={<Heart fill={on ? "currentColor" : "none"} />}
        ownSound
        on={on}
        toggle
        onPress={() => {
          bpSound(on ? "unlove" : "love");
          if (!on) stage.sparks(ref.current, "heart", "#ff3d6e");
          void onToggle();
        }}
      >
        {on ? "Favorite" : "Add to favorites"}
      </Button>
    </span>
  );
}

const DoneButton = ({ on, done, todo, onToggle }: { on: boolean; done: string; todo: string; onToggle: () => Promise<unknown> }) => (
  <Button
    icon={on ? <CircleCheck /> : <Circle />}
    ownSound
    on={on}
    toggle
    onPress={() => {
      bpSound(on ? "off" : "on");
      void onToggle();
    }}
  >
    {on ? done : todo}
  </Button>
);

/** A game's page: its box, how much it was played, and Play. A game opens here first, then plays. */
export function GamePage({ id }: { id: number }) {
  const queryClient = useQueryClient();
  const { games, status, starting } = useArcade();
  const { launch, error } = useLaunch();
  const game = games.data?.find((g) => g.id === id);
  if (!game) return <Page>{games.data ? <Empty>That game isn't in Arcade anymore.</Empty> : null}</Page>;
  const running = (status.data?.playing ?? []).includes(game.id);
  const when = lastPlayed(game.lastPlayedAt);
  const [value, unit] = timeFigure(game.playSeconds);
  const changed = () => queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
  return (
    <One
      spec={gameThing(game)}
      section="arcade"
      color={game.coverColor}
      mark={{ game: game.id, favorite: game.isFavorite }}
      eyebrow={
        <>
          <PlatformLogo game={game} /> {consoleOf(game)}
        </>
      }
      title={game.title}
      sub={game.gameId}
    >
      <div className="bp-one-figures">
        {game.playSeconds > 0 ? (
          <span>
            <span className="bp-figure-line" aria-label={`${playTime(game.playSeconds)} played`}>
              <Figure text={value} height={56} />
              <b>{unit}</b>
            </span>
            <small>played</small>
          </span>
        ) : (
          <span className="none">Not played yet</span>
        )}
        {game.playCount > 0 && (
          <span>
            <span className="bp-figure-line">
              <Figure text={String(game.playCount)} height={56} />
            </span>
            <small>{game.playCount === 1 ? "session" : "sessions"}</small>
          </span>
        )}
        {when && (
          <span>
            <span className="bp-figure-line words">{when}</span>
            <small>last played</small>
          </span>
        )}
      </div>
      {game.rating != null && <Stars rating={game.rating} />}
      {game.note && <p className="bp-one-note">“{game.note}”</p>}
      {starting?.id === game.id && !running && <p className="bp-note">Starting through {starting.store}…</p>}
      {running && <p className="bp-note playing">Playing now. Digitify's music is silent until the game closes.</p>}
      {error && <p className="bp-note error">{error}</p>}
      <div className="bp-actions">
        <Button
          main
          autofocus
          ownSound
          icon={running ? <Gamepad2 /> : <Play fill="currentColor" />}
          disabled={running}
          onPress={() => {
            bpSound("launch");
            stage.launch(document.querySelector(".bp-one-art"));
            void launch(game);
          }}
        >
          {running ? "Playing…" : "Play"}
        </Button>
        <FavoriteButton on={game.isFavorite} onToggle={() => api.arcadeSetFavorite(game.id, !game.isFavorite).then(changed)} />
        <DoneButton on={!!game.completedAt} done="Completed" todo="Mark as completed" onToggle={() => api.arcadeSetCompleted([game.id], !game.completedAt).then(changed)} />
      </div>
    </One>
  );
}

/** An item as the thing it is, from its page's details; a picture in its own proportions (D-178), as in its tile. */
export function useDetailThing() {
  const thingOf = useItemThing();
  return (data: ItemDetail): ThingSpec => {
    const metadata = (data.metadata ?? {}) as Record<string, unknown>;
    return thingOf({ id: data.id, title: data.title, year: data.year, kind: isSeries(data) ? "series" : null, handler: data.handler, category: data.category, coverKey: data.coverKey, coverColor: data.coverColor, coverShape: saidShape(metadata), coverView: metadata.coverView, aspect: data.handler === "image" ? photoAspect(metadata) : null, discFormat: data.versions.find((version) => version.kind === "physical" && version.format)?.format ?? null } as never);
  };
}

/** An item's page: a film, a book, a song, a picture. */
export function ItemPage({ id }: { id: number }) {
  const navigate = useNavigate();
  const go = useGo();
  const queryClient = useQueryClient();
  const music = useMusic();
  const { preferences } = usePreferences();
  const thingOf = useDetailThing();
  const item = useQuery({ queryKey: ["item", id], queryFn: () => api.item(id) });
  const blurb = useQuery({ queryKey: ["blurb", id], queryFn: () => api.blurbs([id]).then((list) => list[0] ?? null) });
  const data = item.data;
  if (!data) return <Page>{item.isError ? <Empty>That item isn't in your library anymore.</Empty> : null}</Page>;
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  const digital = data.versions.some((version) => version.kind === "digital");
  // A Movies & Series link (D-241): a network copy plays here, a streaming one opens in the browser.
  const link = linkOf(data);
  const online = !!data.online && !data.online.downloaded;
  // Watched or read, by hand (D-178): films and series (not Videos, which keep no progress), books, comics and manga.
  const watchable = data.handler === "video" && data.category !== "videos";
  const readable = data.handler === "book" || data.handler === "comic";
  const progress = data.progress ?? 0;
  const finished = progress >= 0.999;
  // Videos always play from the start (D-027).
  const started = progress > 0.01 && progress < 0.999 && data.category !== "videos";
  // A track is its own item (D-027): its one part is what the music player plays.
  const songs = data.handler === "audio" ? data.parts.filter((part) => part.kind === "track").map((part) => part.id) : [];
  const playing = songs.length > 0 && music.current?.id === songs[0] && !music.paused;
  const base = thingOf(data);
  const done = async () => {
    if (readable) await api.readMark(id, !finished);
    else await api.watchMark(id, null, !finished);
    libraryChanged(queryClient);
    void queryClient.invalidateQueries({ queryKey: ["item", id] });
    void queryClient.invalidateQueries({ queryKey: ["episodes", id] });
  };
  // The songs after it in the list it was opened from play next (D-091), as in the regular app.
  const playSong = async () => {
    const items = await viewList(id, "audio").catch(() => null);
    const tracks = items ? await api.musicTracks({ items }).catch(() => []) : [];
    const at = tracks.findIndex((track) => track.id === songs[0]);
    await (at >= 0 ? music.play(tracks.map((track) => track.id), at) : music.play(songs, 0));
    go({ screen: "music", scope: "now" });
  };
  const open = (to: "/view/$id" | "/read/$id" | "/watch/$id") => {
    bpSound("play");
    stage.launch(document.querySelector(".bp-one-art"));
    void navigate({ to, params: { id: String(id) } });
  };
  const sort = itemSort({ category: data.category, kind: (metadata.kind as string | null) ?? null, handler: data.handler, formats: data.versions.flatMap((version) => (version.format ? [version.format] : [])), online, source: data.online?.service ?? null, link } as never);
  return (
    <One
      spec={{ ...base, spine: base.spine?.kind === "book" ? { ...base.spine, foot: data.people.find((person) => person.role === "author")?.name } : base.spine, open: data.handler === "audio", spinning: playing }}
      clip={data.category === "videos" && !data.online && preferences.motion !== "off" ? () => clipOf(id) : undefined}
      section={data.handler === "audio" ? "music" : "library"}
      color={data.coverColor}
      mark={{ item: data.id, favorite: data.isFavorite }}
      eyebrow={[data.categoryName, sort].filter((part, i, all) => part && all.indexOf(part) === i).join(" · ")}
      title={data.title}
      sub={[data.subtitle, data.year].filter(Boolean).join(" · ")}
      below={isSeries(data) && <Episodes item={data} />}
    >
      {blurb.data?.facts.length ? <p className="bp-one-facts">{blurb.data.facts.join(" · ")}</p> : null}
      {data.rating != null && <Stars rating={data.rating} />}
      {started && (
        <div className="bp-one-progress">
          <Meter value={progress} label={`${Math.round(progress * 100)}% ${readable ? "read" : "watched"}`} />
          <b>{Math.round(progress * 100)}%</b>
        </div>
      )}
      {data.description && <p className="bp-one-description">{data.description}</p>}
      <div className="bp-actions">
        {digital && data.handler === "image" && (
          <Button main autofocus ownSound icon={<Eye />} onPress={() => open("/view/$id")}>
            View
          </Button>
        )}
        {digital && readable && (
          <Button main autofocus ownSound icon={<BookOpen />} onPress={() => open("/read/$id")}>
            {started ? "Continue reading" : finished ? "Read again" : "Read"}
          </Button>
        )}
        {(link === "network" || (digital && data.handler === "video")) && (
          <Button main autofocus ownSound icon={<Play fill="currentColor" />} onPress={() => open("/watch/$id")}>
            {started ? "Resume" : "Play"}
          </Button>
        )}
        {link === "streaming" && (
          <Button main autofocus icon={<ExternalLink />} onPress={() => void api.onlineOpen(id).catch(() => {})}>
            {`Play on ${data.online?.service}`}
          </Button>
        )}
        {online && !link && (
          <Button main autofocus icon={<Play fill="currentColor" />} onPress={() => go({ screen: "online", id })}>
            Play online
          </Button>
        )}
        {songs.length > 0 && !online && (
          <Button main autofocus icon={<Play fill="currentColor" />} onPress={() => void playSong()}>
            {playing ? "Playing" : "Play"}
          </Button>
        )}
        {/* Online music is never a favorite (D-185, D-247). */}
        {!(data.handler === "audio" && online) && <FavoriteButton on={data.isFavorite} onToggle={() => api.itemSetFavorite(id, !data.isFavorite).then(() => libraryChanged(queryClient))} />}
        {(digital || link) && (watchable || readable) && <DoneButton on={finished} done={readable ? "Read" : "Watched"} todo={readable ? "Mark as read" : isSeries(data) ? "Mark all watched" : "Mark as watched"} onToggle={done} />}
      </div>
    </One>
  );
}

/** A series' episodes (D-175), a row for each season, each with its picture: one plays from here. */
function Episodes({ item }: { item: ItemDetail }) {
  const navigate = useNavigate();
  const episodes = useQuery({ queryKey: ["episodes", item.id], queryFn: () => api.episodesList(item.id) });
  useEpisodeThumbs(item.id, true);
  const list = episodes.data ?? [];
  const seasons = [...new Set(list.map((episode) => episode.season ?? 0))];
  const nameOf = (episode: Episode) => episode.title || `Episode ${episode.number ?? ""}`;
  return seasons.map((season) => (
    <Row key={season} title={seasons.length > 1 || season > 0 ? (season > 0 ? `Season ${season}` : "Specials") : "Episodes"} className="bp-episodes">
      {list
        .filter((episode) => (episode.season ?? 0) === season)
        .map((episode) => (
          <ThingTile
            key={episode.id}
            spec={{ id: `episode:${episode.id}`, kind: "screen", aspect: bodyOf("screen", 16 / 9), print: { key: null, url: episode.thumb ? artworkUrl(episode.thumb) : undefined, title: nameOf(episode), color: item.coverColor, icon: "play" } }}
            height={176}
            name={nameOf(episode)}
            detail={[episodeCode(episode), episode.completed ? "Watched" : null].filter(Boolean).join(" · ")}
            progress={episode.progress}
            completed={episode.completed}
            onOpen={() => {
              bpSound("play");
              void navigate({ to: "/watch/$id", params: { id: String(item.id) }, search: { part: episode.id } });
            }}
          />
        ))}
    </Row>
  ));
}
