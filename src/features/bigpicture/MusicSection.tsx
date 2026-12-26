import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MicVocal, Music, Pause, PictureInPicture2, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Square } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api, type Lyrics, type Track } from "../../lib/api";
import { duration } from "../../lib/format";
import { usePad, useSticks } from "../../lib/gamepad";
import { useFloatingMusic } from "../../lib/music/floating";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePreferences } from "../../lib/preferences";
import { keys, useCategories } from "../../lib/queries";
import { Marquee } from "../../components/Marquee";
import { SeekBar } from "../../components/SeekBar";
import { shuffled, usePlaylists } from "../music/Tracks";
import { coverPalette } from "../music/Visualizer";
import { Meter } from "./figures";
import { JEWEL, type ThingSpec } from "./gl/things";
import { useMore } from "./left";
import { Collections } from "./LibrarySection";
import { keepWhileMore, LongWall, MOST, SetTile, SetWall, TILE, useCoverPrints } from "./library";
import { Button, Empty, Grid, Page, Room, Sideways, spanOf, Tabs, ThingTile, useGo, useSection, type Tab } from "./kit";
import { bpSound, quietly } from "./sounds";
import { stage } from "./gl/stage";
import { Effects, Thing } from "./Stage";

const songs = (n: number) => `${n.toLocaleString()} ${n === 1 ? "song" : "songs"}`;

/** What Music opens on: what's playing, or the songs when nothing is. */
export const musicScope = (scope: string | undefined, playing: boolean) => scope ?? (playing ? "now" : "songs");

/** A song in its case, wherever it's shown, so it's the same one from the queue to playing. */
const trackThing = (track: Pick<Track, "id" | "title" | "coverKey" | "coverView">, more: Partial<ThingSpec> = {}): ThingSpec => ({
  id: `track:${track.id}`,
  kind: "jewel",
  aspect: JEWEL,
  print: { key: track.coverKey, title: track.title, icon: "music", view: track.coverView && track.coverView.key === track.coverKey ? track.coverView : null },
  ...more,
});

/** Big Picture's Music (D-390): what's playing, the songs, the playlists, the artists and Music's collections. */
export function MusicSection({ scope }: { scope?: string }) {
  const go = useGo();
  const music = useMusic();
  const categories = useCategories();
  const audio = useMemo(() => categories.data?.filter((c) => c.handler === "audio") ?? [], [categories.data]);
  const collections = useQuery({ queryKey: keys.collections(audio[0]?.key ?? "music", null), queryFn: () => api.collections(audio[0].key, null), enabled: audio.length > 0 });
  const wanted = musicScope(scope, music.active);
  const tabs: Tab[] = [
    { key: "now", name: "Now playing" },
    ...audio.map((c, i) => ({ key: c.key, name: audio.length > 1 ? c.name : "Songs", apart: i === 0 })),
    { key: "playlists", name: "Playlists" },
    { key: "artists", name: "Artists" },
    ...(collections.data?.children.length ? [{ key: "collections", name: "Collections", apart: true }] : []),
  ];
  const at = wanted === "songs" ? (audio[0]?.key ?? "now") : wanted.startsWith("playlist:") ? "playlists" : wanted.startsWith("artist:") ? "artists" : wanted.startsWith("collection:") ? "collections" : wanted;
  const playing = at === "now";
  return (
    <>
      {!playing && <Room section="music" />}
      <Tabs tabs={tabs} current={at} bumpers={!(playing && music.active)} onChoose={(key, how) => go({ screen: "music", scope: key }, how, true)} />
      {playing ? (
        <NowPlaying />
      ) : (
        <Page key={wanted}>
          {at === "playlists" ? (
            <Sets kind="playlist" open={wanted.startsWith("playlist:") ? wanted.slice("playlist:".length) : null} />
          ) : at === "artists" ? (
            <Sets kind="artist" open={wanted.startsWith("artist:") ? wanted.slice("artist:".length) : null} />
          ) : at === "collections" ? (
            <Collections screen="music" categories={audio} open={wanted.startsWith("collection:") ? Number(wanted.slice("collection:".length)) : null} />
          ) : (
            <Songs category={at} />
          )}
        </Page>
      )}
    </>
  );
}

/** Every song, in the order set for Music. */
function Songs({ category }: { category: string }) {
  const { preferences } = usePreferences();
  const [limit, more] = useMore(120, MOST);
  const sort = preferences.sorts[category] ?? "title";
  const listKey = ["bp-items", category, sort, limit];
  const items = useQuery({ queryKey: listKey, placeholderData: keepWhileMore(listKey), queryFn: () => api.query({ category, sort, custom: sort === "custom" ? category : null, offset: 0, limit }) });
  // What's opened from here knows its list (D-091, D-145).
  photoContext.params = { category, sort, custom: sort === "custom" ? category : null };
  return (
    <>
      <LongWall list={items.data} more={more} />
      {items.data?.total === 0 && <Empty>No music yet. Add songs from the regular app and they show up here.</Empty>}
    </>
  );
}

/** The playlists, as cases fanned out, or the artists, as records (D-185). Online songs aren't here: they play in their service's player. */
function Sets({ kind, open }: { kind: "playlist" | "artist"; open: string | null }) {
  const go = useGo();
  const playlists = usePlaylists();
  const artists = useQuery({ queryKey: ["artists"], queryFn: api.musicArtists, enabled: kind === "artist" });
  const prints = useCoverPrints();
  if (open != null) return <OpenSet kind={kind} open={open} />;
  const cards =
    kind === "playlist"
      ? (playlists.data ?? []).map((p) => ({ key: String(p.id), name: p.name, detail: `${songs(p.tracks)}${p.durationMs ? ` · ${duration(p.durationMs)}` : ""}`, covers: p.covers }))
      : (artists.data ?? []).map((a) => ({ key: a.name, name: a.name, detail: songs(a.tracks), covers: a.covers }));
  if ((kind === "playlist" ? playlists.isSuccess : artists.isSuccess) && cards.length === 0) return <Empty>{kind === "playlist" ? "No playlists yet. Make them in the regular app: Library › Music › Playlists." : "No artists yet."}</Empty>;
  return (
    <SetWall of={cards} kind={kind === "playlist" ? "fan" : "record"}>
      {(card, index, height) => (
        <SetTile key={card.key} id={`${kind}:${card.key}`} kind={kind === "playlist" ? "fan" : "record"} name={card.name} detail={card.detail} covers={prints(card.covers)} sort={kind === "playlist" ? "Playlist" : "Artist"} icon="music" height={height} autofocus={index === 0} onOpen={() => go({ screen: "music", scope: `${kind}:${card.key}` })} />
      )}
    </SetWall>
  );
}

/** One playlist or artist open: Play, Shuffle and its songs; a song plays the list from it. */
function OpenSet({ kind, open }: { kind: "playlist" | "artist"; open: string }) {
  const go = useGo();
  const music = useMusic();
  const playlists = usePlaylists();
  const filter = kind === "playlist" ? { playlist: Number(open) } : { artist: open };
  const tracks = useQuery({ queryKey: ["tracks", filter], queryFn: () => api.musicTracks(filter) });
  const name = kind === "playlist" ? (playlists.data?.find((p) => p.id === Number(open))?.name ?? "Playlist") : open;
  const list = (tracks.data ?? []).filter((track) => !track.online);
  const ids = list.map((track) => track.id);
  const total = list.reduce((sum, track) => sum + (track.durationMs ?? 0), 0);
  const play = async (order: number[], start = 0) => {
    if (!order.length) return;
    await music.play(order, start);
    go({ screen: "music", scope: "now" });
  };
  return (
    <>
      <header className="bp-heading">
        <h2>{name}</h2>
        <span>{`${kind === "playlist" ? "Playlist" : "Artist"} · ${songs(list.length)}${total ? ` · ${duration(total)}` : ""}`}</span>
      </header>
      <div className="bp-actions bp-set-actions">
        <Button main autofocus icon={<Play fill="currentColor" />} disabled={!ids.length} onPress={() => void play(ids)}>
          Play
        </Button>
        <Button icon={<Shuffle />} disabled={ids.length < 2} onPress={() => void play(shuffled(ids))}>
          Shuffle
        </Button>
      </div>
      <Grid of={list} span={(track) => spanOf(trackThing(track))} height={TILE}>
        {(track, index, height) => (
          <ThingTile
            key={track.id}
            spec={trackThing(track)}
            info={{ title: track.title, facts: [track.artist, track.album, track.durationMs ? duration(track.durationMs) : null] }}
            height={height}
            name={track.title}
            detail={kind === "playlist" ? (track.artist ?? undefined) : (track.album ?? undefined)}
            onOpen={() => void play(ids, index)}
          />
        )}
      </Grid>
      {tracks.isSuccess && list.length === 0 && <Empty>{kind === "playlist" ? "This playlist is empty." : "No songs to play here."}</Empty>}
    </>
  );
}

/** A cover's own colours, for the room's light and the music's effects. */
function usePalette(coverKey: string | null | undefined): string[] {
  const [colors, setColors] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void coverPalette(coverKey).then((found) => {
      if (live) setColors(found.map((rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`));
    });
    return () => {
      live = false;
    };
  }, [coverKey]);
  return colors;
}

/**
 * Now playing in Big Picture (D-072, D-390): the song's case, its disc turning out of it and swelling on
 * the beats, the music's effects around it in cubes, and what comes next in a row of cases along the
 * bottom, from which the next one comes, or its lyrics instead (D-409). LB/RB skip songs, LT/RT move 10
 * seconds, X plays or pauses.
 */
function NowPlaying() {
  const music = useMusic();
  const { preferences, update } = usePreferences();
  const floating = useFloatingMusic();
  const track = music.current;
  // Its lyrics, for a song that has them: where the queue is, as the regular Now playing's panel was left (D-321).
  const [reading, setReading] = useState(() => (preferences.nowPlayingPanel === "last" ? preferences.nowPlayingLastPanel : preferences.nowPlayingPanel) === "lyrics");
  const lyrics = useQuery({ queryKey: ["lyrics", track?.id], queryFn: () => api.trackLyrics(track!.id), enabled: !!track });
  // From one song to the next, the button stays until it's known whether this one has them.
  const had = useRef(false);
  if (!lyrics.isPending) had.current = !!lyrics.data;
  const read = () => {
    const next = reading ? "queue" : "lyrics";
    setReading(!reading);
    if (next !== preferences.nowPlayingLastPanel) update({ nowPlayingLastPanel: next });
  };
  // The lyrics' button goes with a song that has none: the selection goes on to Play, not away with it.
  const cursor = preferences.bigPicture.navigation === "cursor";
  useLayoutEffect(() => {
    if (!cursor && !had.current && document.activeElement === document.body) quietly(() => document.querySelector<HTMLElement>(".bp-playing-controls [data-bp-autofocus]")?.focus({ preventScroll: true }));
  }, [cursor, had.current]);
  // Nothing is left to choose after it: the selection waits on Now playing's tab.
  const stop = () => {
    if (!cursor) quietly(() => document.querySelector<HTMLElement>('.bp-tab[aria-selected="true"]')?.focus({ preventScroll: true }));
    music.stop();
  };
  const colors = usePalette(track?.coverKey);
  // The room takes the cover's colour, unless Settings › Appearance turns the cover behind off (D-258).
  useSection("music", preferences.nowPlayingCover ? (colors[0] ?? null) : null);
  usePad((action) => {
    if (!music.active) return;
    if (action === "lb") music.previous();
    else if (action === "rb") music.next();
    else if (action === "lt") music.seek(Math.max(0, music.time - 10));
    else if (action === "rt") music.seek(Math.min(music.duration, music.time + 10));
    else return;
    bpSound(action === "lb" || action === "rb" ? "tab" : "key", { up: action === "rb" || action === "rt" });
    return true;
  });
  if (!track)
    return (
      <Page>
        <div className="bp-silence">
          <Thing spec={{ id: "silence", kind: "record", aspect: 1, big: true, plinth: true, print: { key: null, title: "", color: "#3a2140", icon: "music" }, open: true }} />
          <p>
            <Music aria-hidden /> Nothing is playing. Pick a song, a playlist or an artist and press Play.
          </p>
          {music.error && <p className="bp-note error">{music.error}</p>}
        </div>
      </Page>
    );
  const next = music.queue.slice(music.index + 1, music.index + 25);
  const style = preferences.visualizer;
  return (
    <Page className="bp-playing">
      <div className="bp-playing-art">
        {style !== "off" && <Effects spec={{ style, colors }} />}
        <Thing key={track.id} spec={trackThing(track, { big: true, open: true, spinning: !music.paused, beat: preferences.coverBeat })} />
      </div>
      <div className="bp-playing-side">
        <div className="bp-playing-words">
          <span className="bp-eyebrow">{music.paused ? "Paused" : "Now playing"}</span>
          <h1>
            <Marquee text={track.title} />
          </h1>
          <p>
            <Marquee text={[track.artist, track.album].filter(Boolean).join(" · ") || "Unknown artist"} />
          </p>
          {music.error && <p className="bp-note error">{music.error}</p>}
          <div className="bp-playing-line">
            <Meter value={music.duration ? music.time / music.duration : 0} cubes={60} label="Position" />
            <SeekBar time={music.time} duration={music.duration} timeClassName="bp-playing-time" onSeek={(seconds) => music.seek(seconds)} />
          </div>
          <div className="bp-playing-controls">
            <Button round icon={<Shuffle />} label="Shuffle" toggle on={music.shuffled} onPress={music.toggleShuffle} />
            <Button round className="lg" icon={<SkipBack fill="currentColor" />} label="Previous track" onPress={music.previous} />
            <Button round main className="xl" autofocus icon={music.paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />} label={music.paused ? "Play" : "Pause"} onPress={music.toggle} />
            <Button round className="lg" icon={<SkipForward fill="currentColor" />} label="Next track" onPress={music.next} />
            <Button round icon={music.repeat === "one" ? <Repeat1 /> : <Repeat />} label={`Repeat: ${music.repeat}`} toggle on={music.repeat !== "off"} onPress={music.cycleRepeat} />
            <span className="bp-playing-more">
              {had.current && <Button round icon={<MicVocal />} label={reading ? "Hide the lyrics" : "Lyrics"} toggle on={reading} onPress={read} />}
              <Button round icon={<PictureInPicture2 />} label={floating.undocked ? "Dock the player" : "Undock over games"} toggle on={floating.undocked} onPress={floating.toggleDocked} />
              <Button round icon={<Square fill="currentColor" />} label="Stop and clear" onPress={stop} />
            </span>
          </div>
        </div>
        {reading && had.current ? (
          <Words key={track.id} lyrics={lyrics.data} time={music.time} onSeek={music.seek} />
        ) : (
          <section className="bp-next">
            <h2 className="bp-row-title">Up next</h2>
            {next.length === 0 ? (
              <p className="bp-next-none">{music.repeat === "all" ? "The queue starts over after this one." : "This is the last track."}</p>
            ) : (
              <Sideways className="bp-next-row" fade={60}>
                {next.map((entry, i) => (
                  <button key={`${entry.id}-${music.index + 1 + i}`} type="button" className="bp-next-one" data-bp-focus aria-label={`Play ${entry.title}`} onClick={() => music.jump(music.index + 1 + i)}>
                    <Thing spec={trackThing(entry)} />
                    <span>
                      <strong>{entry.title}</strong>
                      <small>{entry.artist ?? ""}</small>
                    </span>
                  </button>
                ))}
              </Sideways>
            )}
          </section>
        )}
      </div>
    </Page>
  );
}

/** How long the lyrics stay where they were moved to before they follow the song again. */
const LET_GO = 5000;

/**
 * A song's lyrics in Big Picture (D-409): timed ones follow it, the line being sung lit in the middle, and a
 * click on one goes there; plain ones are read. The right stick, down or the wheel moves them.
 */
function Words({ lyrics, time, onSeek }: { lyrics: Lyrics | null | undefined; time: number; onSeek: (seconds: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { preferences } = usePreferences();
  const cursor = preferences.bigPicture.navigation === "cursor";
  const moved = useRef(-LET_GO);
  const lines = lyrics?.synced ?? null;
  // The stage moves them, and fades their ends, from the start.
  useLayoutEffect(() => stage.follow(box.current!, 0), []);
  let now = -1;
  if (lines) for (let i = 0; i < lines.length && lines[i].time <= time + 0.15; i++) now = i;
  useEffect(() => {
    const element = box.current;
    const line = element?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!element || !line || performance.now() - moved.current < LET_GO) return;
    const [outer, own] = [element.getBoundingClientRect(), line.getBoundingClientRect()];
    stage.follow(element, own.top - outer.top + element.scrollTop - (outer.height - own.height) / 2);
  }, [now, lyrics]);
  const move = (by: number) => {
    moved.current = performance.now();
    return !!box.current && stage.scroll(box.current, by);
  };
  useSticks((sticks, dt) => {
    if (!cursor && sticks.ry) move(sticks.ry * 1500 * dt);
  });
  // Down goes on through them; up comes back, and from there to what's over them.
  usePad((action) => {
    if (cursor || !box.current || !document.activeElement?.closest(".bp-playing-controls")) return;
    const page = box.current.clientHeight * 0.6;
    if (action === "down") return move(page) || undefined;
    if (action === "up" && (!lines || performance.now() - moved.current < LET_GO)) return move(-page) || undefined;
  });
  return (
    <div ref={box} className={`bp-lyrics${lines ? "" : " plain"}`} data-bp-scroll="y" data-bp-fade="80" aria-label="Lyrics" onWheel={() => (moved.current = performance.now())}>
      {lines
        ? lines.map((line, i) => (
            <button key={`${i}:${line.time}`} type="button" tabIndex={-1} aria-current={i === now ? "true" : undefined} className={i < now ? "sung" : undefined} onClick={() => onSeek(line.time)}>
              {line.text || "♪"}
            </button>
          ))
        : lyrics?.plain}
    </div>
  );
}
