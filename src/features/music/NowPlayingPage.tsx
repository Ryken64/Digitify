import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PlaylistButton } from "../../components/ItemQuick";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, AudioLines, Check, ListMusic, MicVocal, Music, PanelRightClose, PanelRightOpen, Pause, Play, Repeat, Repeat1, Replace, Settings, Shuffle, SkipBack, SkipForward, Square, Volume2, VolumeX, X, Heart, Info } from "lucide-react";
import { BackButton } from "../../components/BackButton";
import { Marquee } from "../../components/Marquee";
import { api, artworkUrl } from "../../lib/api";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePreferences } from "../../lib/preferences";
import { SleepTimerButton } from "../../lib/sleepTimer";
import { Cover } from "../../components/common";
import { SeekBar } from "../../components/SeekBar";
import { duration } from "../../lib/format";
import { LyricsView } from "./Lyrics";
import { LyricsEditor } from "./LyricsEditor";
import { Crossfader, MixCover, MixText, mixStyle } from "../../components/Crossfade";
import { motionAllowed } from "../reader/chrome";
import { useBeat } from "../../lib/music/beat";
import { Visualizer, VISUALIZER_NAMES } from "./Visualizer";
import { VISUALIZER_STYLES } from "../../lib/preferences";
import { DropdownMenu } from "radix-ui";

/**
 * `/now-playing` (D-078): the music player as a page of its own, like Big Picture's Now playing in
 * the app's own look. The cover big over its colors, the track, the timeline, the controls, the
 * volume and the sleep timer, and the queue to jump in, reorder or trim. Opened from the mini player.
 */
export function NowPlayingPage() {
  const music = useMusic();
  const { preferences, update } = usePreferences();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const track = music.current;
  // With nothing playing the player still shows (D-183): its controls resting, the queue empty.
  const idle = !track;
  // Play with nothing to play (D-263): every song in the library, from a random one, shuffled; or,
  // chosen beside it, one playlist's (D-375).
  const empty = idle && music.queue.length === 0;
  const playlists = useQuery({ queryKey: ["playlists"], queryFn: api.playlistsList, enabled: empty });
  const playFrom = playlists.data?.some((p) => p.id === preferences.playFrom) ? preferences.playFrom : null;
  const source = playFrom != null ? { playlist: playFrom } : {};
  const library = useQuery({ queryKey: ["tracks", source], queryFn: () => api.musicTracks(source), enabled: empty });
  const canShuffleAll = empty && (library.data?.length ?? 0) > 0;

  const favorite = async () => {
    if (!track) return;
    await api.musicSetFavorite(track.id, !track.favorite);
    music.updateTrack({ ...track, favorite: !track.favorite });
    void queryClient.invalidateQueries({ queryKey: ["tracks"] });
  };
  // The blurred cover behind, unless Settings › Appearance turns it off (D-258).
  const cover = track?.coverKey && preferences.nowPlayingCover ? artworkUrl(track.coverKey, "cover") : null;
  const last = music.queue.length - 1;
  // The panel beside the player: the queue, or the song's lyrics (D-267); where it was last left, or
  // always one, as Settings › Sound says (D-321).
  const [panel, setPanelNow] = useState<"queue" | "lyrics">(() => (preferences.nowPlayingPanel === "last" ? preferences.nowPlayingLastPanel : preferences.nowPlayingPanel));
  const setPanel = (next: "queue" | "lyrics") => {
    setPanelNow(next);
    if (next !== preferences.nowPlayingLastPanel) update({ nowPlayingLastPanel: next });
  };
  // Folded to a short strip at the side (D-342), as Arcade's list of games is: the player centered;
  // the strip opens it again, on Queue or Lyrics. Folding glides: what goes fades out, then the cover
  // and the song glide to their new place as what comes fades in.
  const hidden = preferences.nowPlayingPanelHidden;
  const stage = useRef<HTMLDivElement>(null);
  const [folding, setFolding] = useState(false);
  const before = useRef<Map<HTMLElement, DOMRect> | null>(null);
  const fold = (hide: boolean, next?: "queue" | "lyrics") => {
    const commit = () => {
      if (next) setPanel(next);
      update({ nowPlayingPanelHidden: hide });
    };
    if (!motionAllowed() || !stage.current) return commit();
    if (folding) return;
    setFolding(true);
    window.setTimeout(() => {
      const parts = stage.current ? [...stage.current.querySelectorAll<HTMLElement>(":scope > .now-art, :scope > .now-main")] : [];
      before.current = new Map(parts.map((part) => [part, part.getBoundingClientRect()]));
      setFolding(false);
      commit();
    }, FOLD_OUT);
  };
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (!was) return;
    for (const [part, from] of was) {
      const to = part.getBoundingClientRect();
      if (!to.width) continue;
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      // The cover grows or shrinks with its column; the song's lines only move.
      const scale = part.classList.contains("now-art") ? from.width / to.width : 1;
      part.animate([{ translate: `${dx}px ${dy}px`, scale: String(scale) }, { translate: "0 0", scale: "1" }], { duration: FOLD_GLIDE, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  }, [hidden]);
  // Lyrics changed from here (D-321): Find lyrics, Replace… or remove, over the lyrics shown.
  const [changingLyrics, setChangingLyrics] = useState(false);
  useEffect(() => setChangingLyrics(false), [track?.id]);
  const shownLyrics = useQuery({ queryKey: ["lyrics", track?.id], queryFn: () => api.trackLyrics(track!.id), enabled: !!track && panel === "lyrics" && !hidden });
  // A crossfade under way (D-273): the ending song's cover, colors and name dissolve into this one's.
  const mixing = idle ? null : music.mixing;
  const fromCover = mixing?.from.coverKey && preferences.nowPlayingCover ? artworkUrl(mixing.from.coverKey, "cover") : null;
  // The cover beats with the music (D-383), the visualizer around it (D-384).
  const art = useRef<HTMLDivElement>(null);
  useBeat(art, !idle);
  return (
    <div className="page now-page">
      <BehindTheBar>
        {cover && <div className="now-backdrop" style={{ backgroundImage: `url("${cover}")` }} aria-hidden />}
        {mixing && fromCover && <div key={mixing.key} className="now-backdrop mix-backdrop" style={{ backgroundImage: `url("${fromCover}")`, ...mixStyle(mixing) }} aria-hidden />}
      </BehindTheBar>
      {!idle && <Visualizer style={preferences.visualizer} art={art} coverKey={track?.coverKey} className="now-visualizer" />}
      <BackButton className="now-back" />
      <div ref={stage} className={`now-stage${idle ? " idle" : ""}${hidden ? " panel-hidden" : ""}${folding ? " folding" : ""}`}>
        <div ref={art} className={`now-art${music.paused || idle ? "" : " playing"}`}>
          {track ? (
            <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} size="cover" />
          ) : (
            <span className="now-art-empty" aria-hidden>
              <Music size={64} strokeWidth={1.8} />
            </span>
          )}
          {mixing && <MixCover mixing={mixing} size="cover" />}
        </div>
        <div className="now-main">
          {/* The crossfader beside "Crossfading", in the line it already has: nothing moves (D-273). */}
          <div className="now-kicker-row">
            <span className="now-kicker">{idle ? "Nothing playing" : mixing ? "Crossfading" : music.paused ? "Paused" : "Now playing"}</span>
            {mixing && <Crossfader mixing={mixing} to={track} />}
          </div>
          <h1 className="display now-title">
            <span key={mixing?.key ?? 0} className={mixing ? "mix-in" : undefined} style={mixing ? mixStyle(mixing) : undefined}>
              <Marquee text={track ? track.title : "Pick something to play"} />
            </span>
            {mixing && <MixText mixing={mixing}>{mixing.from.title}</MixText>}
          </h1>
          <div className="now-sub">
            {track ? (
              <>
                <Marquee text={[track.artist, track.album].filter(Boolean).join(" · ") || "Unknown artist"} />
                <button type="button" className="icon-btn" aria-pressed={track.favorite} aria-label={track.favorite ? "Remove from favorites" : "Add to favorites"} onClick={() => void favorite()}>
                  <Heart size={19} fill={track.favorite ? "currentColor" : "none"} />
                </button>
                {/* The song into a playlist, from the player (D-185). */}
                <PlaylistButton tracks={[track.id]} small />
                {/* Its page in the Library: the album or song with its details (D-256). */}
                <button type="button" className="icon-btn" aria-label="Details" title="Details" onClick={() => void navigate({ to: "/item/$id", params: { id: String(track.itemId) } })}>
                  <Info size={19} />
                </button>
              </>
            ) : (
              <>
                <button type="button" className="link-button" onClick={() => void navigate({ to: "/library/$scope", params: { scope: "music" } })}>
                  Open Music
                </button>
                {empty && (playlists.data?.length ?? 0) > 0 && (
                  <label className="now-play-from">
                    <span>Play from</span>
                    <select className="input" value={playFrom ?? ""} onChange={(event) => update({ playFrom: event.target.value ? Number(event.target.value) : null })}>
                      <option value="">Your whole library</option>
                      {playlists.data?.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
          <div className="now-page-seek">
            <SeekBar time={idle ? 0 : music.time} duration={idle ? 0 : music.duration} timeClassName="now-time" onSeek={(s) => !idle && music.seek(s)} />
          </div>
          <div className="now-page-controls" aria-disabled={(idle && !canShuffleAll) || undefined}>
            <button type="button" className="icon-btn" disabled={idle} aria-pressed={music.shuffled} aria-label="Shuffle" title="Shuffle" onClick={music.toggleShuffle}>
              <Shuffle size={20} />
            </button>
            <button type="button" className="round-btn lg" disabled={idle} aria-label="Previous track" onClick={music.previous}>
              <SkipBack size={20} />
            </button>
            <button
              type="button"
              className="round-btn now-page-play"
              disabled={idle && !canShuffleAll}
              aria-label={canShuffleAll ? (playFrom != null ? "Play something from the playlist" : "Play something from your library") : music.paused ? "Play" : "Pause"}
              title={canShuffleAll ? (playFrom != null ? "Play something from the playlist, shuffled" : "Play something from your library, shuffled") : undefined}
              onClick={() => (canShuffleAll ? void music.playLibrary() : music.toggle())}
            >
              {music.paused || idle ? <Play size={30} fill="currentColor" strokeWidth={0} /> : <Pause size={30} fill="currentColor" strokeWidth={0} />}
            </button>
            <button type="button" className="round-btn lg" disabled={idle} aria-label="Next track" onClick={music.next}>
              <SkipForward size={20} />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={idle}
              aria-pressed={music.repeat !== "off"}
              aria-label={`Repeat: ${music.repeat}`}
              title={music.repeat === "one" ? "Repeat this track" : music.repeat === "all" ? "Repeat the queue" : "Repeat off"}
              onClick={music.cycleRepeat}
            >
              {music.repeat === "one" ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </button>
          </div>
          <div className="now-page-volume">
            <button type="button" className="icon-btn" aria-label={music.muted ? "Unmute" : "Mute"} onClick={music.toggleMute}>
              {music.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={100}
              value={Math.min(100, music.volume)}
              style={{ "--fill": `${Math.min(100, music.volume)}%` } as CSSProperties}
              onChange={(event) => music.setVolume(Number(event.target.value))}
            />
            <span className="volume-value">{Math.round(Math.min(100, music.volume))}%</span>
            <SleepTimerButton />
            {/* The music effects, from the player (D-384): the visualizer's style, and the cover's beat (D-383). */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="icon-btn" aria-label="Music effects" title="Music effects">
                  <AudioLines size={19} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="menu" side="top" align="center" sideOffset={8}>
                  <DropdownMenu.Label className="menu-label">Visualizer</DropdownMenu.Label>
                  {VISUALIZER_STYLES.map((style) => (
                    <DropdownMenu.CheckboxItem key={style} className="menu-item" checked={preferences.visualizer === style} onSelect={() => update({ visualizer: style })}>
                      <span className="menu-check">{preferences.visualizer === style && <Check size={15} strokeWidth={3} />}</span>
                      {VISUALIZER_NAMES[style]}
                    </DropdownMenu.CheckboxItem>
                  ))}
                  <DropdownMenu.Separator className="menu-separator" />
                  <DropdownMenu.CheckboxItem className="menu-item" checked={preferences.coverBeat} onSelect={() => update({ coverBeat: !preferences.coverBeat })}>
                    <span className="menu-check">{preferences.coverBeat && <Check size={15} strokeWidth={3} />}</span>
                    Cover beats with the music
                  </DropdownMenu.CheckboxItem>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {/* Settings › Sound, from the player (D-265). */}
            <button type="button" className="icon-btn" aria-label="Sound settings" title="Sound settings" onClick={() => void navigate({ to: "/settings", search: { tab: "sound" } })}>
              <Settings size={19} />
            </button>
          </div>
        </div>
        {hidden ? (
          <aside className="now-rail" aria-label="Queue and lyrics">
            <button type="button" className="icon-btn now-panel-toggle" aria-label="Show the queue and lyrics" title="Show the queue and lyrics" onClick={() => fold(false)}>
              <PanelRightOpen size={17} />
            </button>
            <button type="button" className="icon-btn" aria-label="Stop and clear" title="Stop and clear the queue" disabled={music.queue.length === 0} onClick={music.stop}>
              <Square size={15} />
            </button>
            <span className="now-rail-line" aria-hidden />
            <button type="button" className="icon-btn" aria-label="Queue" title={`Queue (${music.queue.length === 1 ? "1 track" : `${music.queue.length} tracks`})`} onClick={() => fold(false, "queue")}>
              <ListMusic size={17} />
            </button>
            <button type="button" className="icon-btn" aria-label="Lyrics" title="Lyrics" onClick={() => fold(false, "lyrics")}>
              <MicVocal size={17} />
            </button>
          </aside>
        ) : (
        <section className="panel now-page-queue" aria-label={panel === "queue" ? "Queue" : "Lyrics"}>
          <div className="now-queue-head">
            <div className="now-panel-tabs" role="tablist" aria-label="Beside the player">
              {(["queue", "lyrics"] as const).map((key) => (
                <button key={key} type="button" role="tab" aria-selected={panel === key} onClick={() => setPanel(key)}>
                  {key === "queue" ? "Queue" : "Lyrics"}
                </button>
              ))}
            </div>
            <button type="button" className="icon-btn now-panel-toggle" aria-label="Hide the queue and lyrics" title="Hide the queue and lyrics" onClick={() => fold(true)}>
              <PanelRightClose size={17} />
            </button>
          </div>
          {/* Under the tabs, so nothing in the head runs past the panel's edge. */}
          {(panel === "queue" || (track && shownLyrics.data)) && (
          <div className="now-queue-sub">
            {panel === "lyrics" && track && shownLyrics.data && (
              <button type="button" className="btn btn-sm btn-ghost" aria-expanded={changingLyrics} title="Find other lyrics, use a .lrc, or remove these" onClick={() => setChangingLyrics(!changingLyrics)}>
                {changingLyrics ? <Check size={13} /> : <Replace size={13} />} {changingLyrics ? "Done" : "Change lyrics"}
              </button>
            )}
            {panel === "queue" && (
              <>
                <span className="now-queue-count">{music.queue.length === 1 ? "1 track" : `${music.queue.length} tracks`}</span>
                <button type="button" className="btn btn-sm btn-ghost" disabled={music.queue.length === 0} onClick={music.stop}>
                  <Square size={13} /> Stop and clear
                </button>
              </>
            )}
          </div>
          )}
          {panel === "lyrics" && track && shownLyrics.data && changingLyrics && (
            <div className="now-lyrics-change">
              <LyricsEditor key={track.id} tracks={[{ id: track.id, number: track.number, title: track.title }]} findFirst />
            </div>
          )}
          {panel === "lyrics" && <LyricsView track={track} time={music.time} onSeek={(seconds) => music.seek(seconds)} />}
          {/* Only when it really is empty (D-185): stopped with songs still in it, they show. */}
          {panel === "queue" && music.queue.length === 0 && <p className="now-queue-empty">The queue is empty. Play a song, an album or a playlist from Music, or add songs to the queue from their menu.</p>}
          <ol className="now-page-list" hidden={panel !== "queue"}>
            {music.queue.map((queued, index) => (
              <li key={`${index}:${queued.id}`} aria-current={index === music.index ? "true" : undefined} className={index < music.index ? "played" : undefined}>
                <button type="button" className="now-page-go" onClick={() => music.jump(index)}>
                  <span className="now-page-thumb">
                    {/* No cover: the same sound waves as the title bar's player (D-169). */}
                    <Cover item={{ title: queued.title, coverKey: queued.coverKey, coverView: queued.coverView, handler: "audio" }} iconOnly />
                  </span>
                  <span className="now-page-text">
                    {/* A title too long slides to show the rest (D-258): the playing one always, the
                        others while pointed at, ending in "…" until then. */}
                    <strong>
                      <Marquee text={queued.title} hover={index !== music.index} />
                    </strong>
                    <span>{queued.artist ?? queued.album ?? ""}</span>
                  </span>
                  {queued.durationMs != null && <span className="now-page-length">{duration(queued.durationMs)}</span>}
                </button>
                <span className="now-page-tools">
                  <button type="button" className="icon-btn" aria-label={`Move ${queued.title} up`} disabled={index === 0} onClick={() => music.move(index, index - 1)}>
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Move ${queued.title} down`} disabled={index === last} onClick={() => music.move(index, index + 1)}>
                    <ArrowDown size={15} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${queued.title} from the queue`} onClick={() => music.remove(index)}>
                    <X size={15} />
                  </button>
                </span>
              </li>
            ))}
          </ol>
        </section>
        )}
      </div>
    </div>
  );
}

/** Folding Queue and Lyrics (D-342): how long what goes takes to fade, and the player to glide. */
const FOLD_OUT = 160;
const FOLD_GLIDE = 380;

/**
 * The song's blurred cover behind the whole window (D-348), the title bar included, as Digitify's
 * background is: drawn in the window's own layer, over its background, under the bar and the page.
 */
function BehindTheBar({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<Element | null>(null);
  useLayoutEffect(() => setHost(document.querySelector(".app")), []);
  return host ? createPortal(children, host) : null;
}
