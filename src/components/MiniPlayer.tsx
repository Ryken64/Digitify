import type { CSSProperties } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { useAmbient } from "../lib/ambient/AmbientProvider";
import { useMusic } from "../lib/music/MusicProvider";
import { useFloatingMusic } from "../lib/music/floating";
import { coverShapeOf, usePreferences } from "../lib/preferences";
import { Cover } from "./common";
import { MixCover, MixLine, MixText, mixStyle } from "./Crossfade";
import { Marquee } from "./Marquee";

/**
 * The title-bar capsule (D-020, D-256): the cover as the library shows it, the song and its artists,
 * then shuffle, previous, play or pause, next, repeat, mute and the volume with its percent (D-263:
 * in that order, with no Stop; Now playing's queue keeps Stop and clear). A click on it opens the
 * music player's page (D-078).
 *
 * With no library music it stays (D-343), as an empty Now playing does: the menu music's name (or
 * that nothing plays), the song's buttons greyed out but Play, which plays the library shuffled;
 * Next skips the menu music where it can, and mute and the volume are the menu music's. Undock too.
 */
export function MiniPlayer() {
  const music = useMusic();
  const ambient = useAmbient();
  const floating = useFloatingMusic();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const track = music.current;
  const idle = !music.active;
  const menu = idle && ambient.music.enabled;
  // While a game runs (D-041), the mute button silences or brings back the menu music for the game.
  const menuSilent = ambient.music.muted || ambient.music.volume === 0 || ambient.gameSilenced;
  const MenuVolume = menuSilent ? VolumeX : ambient.music.volume < 50 ? Volume1 : Volume2;
  const muteMenu = () => {
    const { music: settings, updateMusic } = ambient;
    if (ambient.inGame && (ambient.gameSilenced || !settings.muted)) {
      ambient.setGameSilenced(!ambient.gameSilenced);
      if (ambient.gameSilenced && settings.muted) updateMusic({ muted: false });
    } else updateMusic({ muted: !settings.muted });
  };
  const playLibrary = () => void music.playLibrary().then((played) => !played && void navigate({ to: "/now-playing" }));
  const title = track?.title ?? (idle ? (menu ? ambient.title : "No music playing") : "Loading…");
  const status = track ? (track.artist ?? track.album ?? "Unknown artist") : idle ? (menu ? ambient.status : "Menu music is off") : "";
  const shape = coverShapeOf({ handler: "audio", coverShape: track?.coverShape }, preferences.coverShapes);
  // The controls are clicked; the rest of the capsule is the player.
  const onControl = (target: EventTarget) => target instanceof Element && !!target.closest("button, input, a");
  // A crossfade under way (D-273): the ending song dissolves into this one.
  const mixing = music.mixing;
  const repeatTitle = music.repeat === "one" ? "Repeat this track" : music.repeat === "all" ? "Repeat the queue" : "Repeat off";
  return (
    <div
      className={`music-pill mini-player${idle ? " idle" : ""}`}
      role="group"
      aria-label="Music player"
      onClick={(event) => {
        if (onControl(event.target)) return;
        void navigate({ to: "/now-playing" });
      }}
    >
      {/* The cover and the song open the player's page too, from the keyboard as well (D-078). */}
      <Link to="/now-playing" className="mini-player-open" aria-label="Now playing" title="Now playing">
        <span className="mini-cover" data-shape={shape}>
          {track ? <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} iconOnly /> : idle && <Cover item={{ title: "", coverKey: null, handler: "audio" }} iconOnly />}
          {mixing && <MixCover mixing={mixing} />}
        </span>
        <span className="music-text">
          <span key={mixing?.key ?? 0} className={mixing ? "mix-in" : undefined} style={mixing ? mixStyle(mixing) : undefined}>
            <Marquee className="music-title" text={title} />
            <Marquee className="music-status" text={status} />
          </span>
          {mixing && (
            <MixText mixing={mixing}>
              <span className="music-title">{mixing.from.title}</span>
              <span className="music-status">{mixing.from.artist ?? mixing.from.album ?? "Unknown artist"}</span>
            </MixText>
          )}
        </span>
      </Link>
      <button type="button" className="icon-btn" disabled={idle} aria-pressed={music.shuffled} aria-label="Shuffle" title={music.shuffled ? "Shuffle on" : "Shuffle"} onClick={music.toggleShuffle}>
        <Shuffle size={17} />
      </button>
      <button type="button" className="icon-btn" disabled={idle} aria-label="Previous track" title="Previous track" onClick={music.previous}>
        <SkipBack size={17} />
      </button>
      {idle ? (
        <button type="button" className="music-play" aria-label="Play something from your library" title="Play something from your library, shuffled" onClick={playLibrary}>
          <Play size={18} fill="currentColor" strokeWidth={0} />
        </button>
      ) : (
        <button type="button" className={`music-play${music.paused ? "" : " on"}`} aria-label={music.paused ? "Play" : "Pause"} title={music.paused ? "Play" : "Pause"} onClick={music.toggle}>
          {music.paused ? <Play size={18} fill="currentColor" strokeWidth={0} /> : <Pause size={18} fill="currentColor" strokeWidth={0} />}
        </button>
      )}
      {idle ? (
        <button type="button" className="icon-btn" disabled={!(menu && ambient.canSkip)} aria-label="Next track" title={menu && ambient.canSkip ? "Next menu music track" : "Next track"} onClick={ambient.skip}>
          <SkipForward size={17} />
        </button>
      ) : (
        <button type="button" className="icon-btn" aria-label="Next track" title="Next track" onClick={music.next}>
          <SkipForward size={17} />
        </button>
      )}
      <button type="button" className="icon-btn" disabled={idle} aria-pressed={!idle && music.repeat !== "off"} aria-label={`Repeat: ${music.repeat}`} title={repeatTitle} onClick={music.cycleRepeat}>
        {music.repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
      </button>
      {idle ? (
        <>
          <button
            type="button"
            className="icon-btn"
            disabled={!menu}
            aria-label={ambient.music.muted || ambient.gameSilenced ? "Unmute music" : "Mute music"}
            aria-pressed={menu && (ambient.music.muted || ambient.gameSilenced)}
            title={ambient.gameSilenced ? "Silent while you play (click to bring the music back)" : ambient.music.muted ? "Unmute music" : "Mute music"}
            onClick={muteMenu}
          >
            <MenuVolume size={18} />
          </button>
          <input
            type="range"
            className="music-volume"
            aria-label="Music volume"
            disabled={!menu}
            min={0}
            max={100}
            value={ambient.music.volume}
            style={{ "--fill": `${ambient.music.volume}%` } as CSSProperties}
            onChange={(event) => ambient.updateMusic({ volume: Number(event.target.value), muted: false })}
          />
          <span className="volume-value">{ambient.music.volume}%</span>
        </>
      ) : (
        <>
          <button type="button" className="icon-btn" aria-label={music.muted ? "Unmute music" : "Mute music"} title={music.muted ? "Unmute music" : "Mute music"} aria-pressed={music.muted} onClick={music.toggleMute}>
            {music.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            className="music-volume"
            aria-label="Music volume"
            min={0}
            max={100}
            value={Math.min(100, music.volume)}
            style={{ "--fill": `${Math.min(100, music.volume)}%` } as CSSProperties}
            onChange={(event) => music.setVolume(Number(event.target.value))}
          />
          <span className="volume-value">{Math.round(Math.min(100, music.volume))}%</span>
        </>
      )}
      {/* Out of the bar, over every window (D-328): a thin tab in the capsule's end (D-332). Undocked
          but set aside while Now playing is open, it docks the player for good. */}
      {floating.parked ? (
        <button type="button" className="music-undock" aria-pressed="true" aria-label="Dock the player" title="Undocked: it floats again when you leave Now playing. Dock it here" onClick={floating.dock}>
          <ArrowDownLeft size={12} strokeWidth={2.6} />
        </button>
      ) : (
        <button type="button" className="music-undock" aria-label="Undock the player" title="Undock: a floating player over every window" onClick={floating.undock}>
          <ArrowUpRight size={12} strokeWidth={2.6} />
        </button>
      )}
      {mixing && <MixLine mixing={mixing} />}
    </div>
  );
}
