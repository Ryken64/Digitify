import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen, Star, Heart, Play, Eye, Circle, CircleCheck, ExternalLink } from "lucide-react";
import { viewList } from "../../lib/routes";
import { api } from "../../lib/api";
import { consoleOf, GameCover, lastPlayed, gameAspect, playTime, useArcade, useLaunch } from "../arcade/shared";
import { PlatformLogo } from "../arcade/logos";
import { useMusic } from "../../lib/music/MusicProvider";
import { useCoverShape } from "../../lib/preferences";
import { FilmTag, FormatTag } from "../../components/SourceTag";
import { CoverPreview } from "../../components/CoverPreview";
import { libraryChanged } from "../../lib/queries";
import { Cover } from "../../components/common";
import { EpisodeThumb, episodeCode, useEpisodeThumbs } from "../item/SeriesEpisodes";
import { ProgressMark } from "../../components/MediaCard";
import { isSeries, linkOf } from "../item/WatchPanels";
import { photoAspect, type ItemDetail } from "../../lib/api";

/**
 * A game's screen in Big Picture (D-120), as Arcade's panel is in the regular mode: its cover, what
 * it is and how much it was played, Play, and favorite. A game opens here first, then plays.
 */
export function GameScreen({ id }: { id: number }) {
  const queryClient = useQueryClient();
  const { games, status, starting } = useArcade();
  const { launch, error } = useLaunch();
  const game = games.data?.find((g) => g.id === id);
  if (!game) return games.data ? <p className="bp-empty">That game isn't in Arcade anymore.</p> : null;
  const playing = status.data?.playing ?? [];
  const running = playing.includes(game.id) ? game.id : null;
  const when = lastPlayed(game.lastPlayedAt);
  const facts = [
    game.playSeconds > 0 ? `${playTime(game.playSeconds)} played` : "Not played yet",
    game.playCount > 0 ? `${game.playCount} ${game.playCount === 1 ? "session" : "sessions"}` : null,
    when ? `last played ${when}` : null,
  ].filter(Boolean);
  const favorite = async () => {
    await api.arcadeSetFavorite(game.id, !game.isFavorite);
    void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
  };
  // Mark as completed, as in Arcade (D-178).
  const complete = async () => {
    await api.arcadeSetCompleted([game.id], !game.completedAt);
    void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
  };
  return (
    <div className="bp-item bp-game">
      <div className="bp-item-art arcade-bp-art" style={{ ["--a" as string]: gameAspect(game) }}>
        <GameCover game={game} size="cover" />
      </div>
      <div className="bp-item-body">
        <h1>{game.title}</h1>
        <p className="bp-item-sub bp-game-console">
          <PlatformLogo game={game} />
          {[consoleOf(game), game.gameId].filter(Boolean).join(" · ")}
        </p>
        <p className="bp-item-facts">{facts.join(" · ")}</p>
        {/* Your review (D-049), as the regular panel shows it (D-121). */}
        {game.rating != null && (
          <p className="bp-game-rating" aria-label={`Your rating: ${game.rating} of 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} size={26} fill={n <= game.rating! ? "currentColor" : "none"} aria-hidden />
            ))}
          </p>
        )}
        {game.note && <p className="bp-item-description">“{game.note}”</p>}
        {starting?.id === game.id && running !== game.id && <p className="bp-arcade-note">Starting through {starting.store}…</p>}
        {running === game.id && (
          <p className="bp-arcade-note">
            <span className="arcade-running-dot" aria-hidden /> Playing now. Digitify's music is silent until the game closes.
          </p>
        )}
        {error && <p className="bp-arcade-note error">{error}</p>}
        <div className="bp-actions">
          <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus disabled={running === game.id} onClick={() => void launch(game)}>
            {running === game.id ? <span className="arcade-running-dot" aria-hidden /> : <Play size={26} fill="currentColor" />} {running === game.id ? "Playing…" : "Play"}
          </button>
          <button type="button" className="bp-button" data-bp-focus aria-pressed={game.isFavorite} onClick={() => void favorite()}>
            <Heart size={24} fill={game.isFavorite ? "currentColor" : "none"} /> {game.isFavorite ? "Favorite" : "Add to favorites"}
          </button>
          <button type="button" className="bp-button" data-bp-focus aria-pressed={!!game.completedAt} onClick={() => void complete()}>
            {game.completedAt ? <CircleCheck size={24} /> : <Circle size={24} />} {game.completedAt ? "Completed" : "Mark as completed"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ItemScreen({ id }: { id: number }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const music = useMusic();
  const item = useQuery({ queryKey: ["item", id], queryFn: () => api.item(id) });
  const blurb = useQuery({ queryKey: ["blurb", id], queryFn: () => api.blurbs([id]).then((list) => list[0] ?? null) });
  const shapeOf = useCoverShape();
  const data = item.data;
  if (!data) return null;
  const look = shapeOf({ handler: data.handler, category: data.category, coverShape: (data.metadata as Record<string, unknown>).coverShape as never });
  const shape = look.shape;
  // A picture in its own proportions (D-178), as in its tile.
  const aspect = (data.handler === "image" ? photoAspect(data.metadata as Record<string, unknown>) : null) ?? look.aspect;
  const digital = data.versions.some((v) => v.kind === "digital");
  // A Movies & Series link (D-241): a network copy plays here, a streaming one opens in the browser.
  const link = linkOf(data);
  // Watched or read, by hand (D-178): films and series (not Videos, which keep no progress), books, comics and manga.
  const watchable = data.handler === "video" && data.category !== "videos";
  const readable = data.handler === "book" || data.handler === "comic";
  const finished = (data.progress ?? 0) >= 0.999;
  const markFinished = async () => {
    if (readable) await api.readMark(id, !finished);
    else await api.watchMark(id, null, !finished);
    libraryChanged(queryClient);
    void queryClient.invalidateQueries({ queryKey: ["item", id] });
    void queryClient.invalidateQueries({ queryKey: ["episodes", id] });
  };
  const progress = data.progress ?? 0;
  // Videos always play from the start (D-027).
  const started = progress > 0.01 && progress < 0.999 && data.category !== "videos";
  // A track is its own item (D-027): its one part is what the music player plays.
  const ids = data.handler === "audio" ? data.parts.filter((p) => p.kind === "track").map((p) => p.id) : [];
  const favorite = async () => {
    await api.itemSetFavorite(id, !data.isFavorite);
    libraryChanged(queryClient);
  };
  // The songs after it in the list it was opened from play next (D-091), as in the regular app.
  const playSong = async () => {
    const items = await viewList(id, "audio").catch(() => null);
    const tracks = items ? await api.musicTracks({ items }).catch(() => []) : [];
    const at = tracks.findIndex((t) => t.id === ids[0]);
    await (at >= 0 ? music.play(tracks.map((t) => t.id), at) : music.play(ids, 0));
    void navigate({ to: "/bp", search: { screen: "music" } });
  };
  return (
    <div className="bp-item">
      <div className="bp-item-art" data-shape={shape} style={{ ["--a" as string]: aspect }}>
        <Cover item={data} size="cover" />
        <CoverPreview item={data} />
        <FilmTag item={{ ...data, kind: (data.metadata as Record<string, unknown>).kind as string | undefined, link, source: data.online?.service }} />
        {!(data.online && !data.online.downloaded) && <FormatTag item={data} />}
      </div>
      <div className="bp-item-body">
        <h1>{data.title}</h1>
        <p className="bp-item-sub">{[data.subtitle, data.year, data.categoryName].filter(Boolean).join(" · ")}</p>
        {blurb.data?.facts.length ? <p className="bp-item-facts">{blurb.data.facts.join(" · ")}</p> : null}
        {data.description && <p className="bp-item-description">{data.description}</p>}
        <div className="bp-actions">
          {digital && data.handler === "image" && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void navigate({ to: "/view/$id", params: { id: String(id) } })}>
              <Eye size={26} /> View
            </button>
          )}
          {digital && (data.handler === "book" || data.handler === "comic") && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void navigate({ to: "/read/$id", params: { id: String(id) } })}>
              <BookOpen size={26} /> {started ? `Continue · ${Math.round(progress * 100)}%` : finished ? "Read again" : "Read"}
            </button>
          )}
          {link === "network" && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void navigate({ to: "/watch/$id", params: { id: String(id) } })}>
              <Play size={26} /> {started ? `Resume · ${Math.round(progress * 100)}%` : "Play"}
            </button>
          )}
          {link === "streaming" && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void api.onlineOpen(id).catch(() => {})}>
              <ExternalLink size={26} /> Play on {data.online?.service}
            </button>
          )}
          {data.online && !data.online.downloaded && !link && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void navigate({ to: "/bp", search: { screen: "online", id } })}>
              <Play size={26} /> Play online
            </button>
          )}
          {digital && data.handler === "video" && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void navigate({ to: "/watch/$id", params: { id: String(id) } })}>
              <Play size={26} /> {started ? `Resume · ${Math.round(progress * 100)}%` : "Play"}
            </button>
          )}
          {data.handler === "audio" && ids.length > 0 && (
            <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus onClick={() => void playSong()}>
              <Play size={26} /> {music.current?.id === ids[0] && !music.paused ? "Playing" : "Play"}
            </button>
          )}
          {/* Online music is never a favorite (D-185, D-247). */}
          {!(data.handler === "audio" && data.online && !data.online.downloaded) && (
            <button type="button" className="bp-button" data-bp-focus aria-pressed={data.isFavorite} onClick={() => void favorite()}>
              <Heart size={24} fill={data.isFavorite ? "currentColor" : "none"} /> {data.isFavorite ? "Favorite" : "Add to favorites"}
            </button>
          )}
          {(digital || link) && (watchable || readable) && (
            <button type="button" className="bp-button" data-bp-focus aria-pressed={finished} onClick={() => void markFinished()}>
              {finished ? <CircleCheck size={24} /> : <Circle size={24} />}{" "}
              {finished ? (readable ? "Read" : "Watched") : readable ? "Mark as read" : isSeries(data) ? "Mark all watched" : "Mark as watched"}
            </button>
          )}
        </div>
      </div>
      {isSeries(data) && <BpEpisodes item={data} />}
    </div>
  );
}

/** A series' episodes in Big Picture (D-175), by season, each with its picture: pick one to play it. */
function BpEpisodes({ item }: { item: ItemDetail }) {
  const navigate = useNavigate();
  const episodes = useQuery({ queryKey: ["episodes", item.id], queryFn: () => api.episodesList(item.id) });
  useEpisodeThumbs(item.id, true);
  const list = episodes.data ?? [];
  if (!list.length) return null;
  const seasons = [...new Set(list.map((e) => e.season ?? 0))];
  return (
    <section className="bp-episodes" aria-label="Episodes">
      {seasons.map((season) => (
        <div key={season} className="bp-season">
          <h2>{seasons.length > 1 || season > 0 ? (season > 0 ? `Season ${season}` : "Specials") : "Episodes"}</h2>
          <div className="bp-episode-row">
            {list
              .filter((e) => (e.season ?? 0) === season)
              .map((episode) => (
                <button
                  key={episode.id}
                  type="button"
                  className={`bp-episode${episode.completed ? " watched" : ""}`}
                  data-bp-focus
                  onClick={() => void navigate({ to: "/watch/$id", params: { id: String(item.id) }, search: { part: episode.id } })}
                >
                  <span className="bp-episode-art">
                    <EpisodeThumb episode={episode} className="bp-episode-thumb" />
                    <ProgressMark item={{ progress: episode.progress, completed: episode.completed }} className="bp-tile-progress" />
                  </span>
                  <span className="bp-episode-code">{episodeCode(episode)}{episode.completed ? " · Watched" : ""}</span>
                  <span className="bp-episode-title">{episode.title || `Episode ${episode.number ?? ""}`}</span>
                </button>
              ))}
          </div>
        </div>
      ))}
    </section>
  );
}
