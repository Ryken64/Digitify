import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Pause, Play, Repeat, Repeat1, SkipBack, SkipForward, Square, Volume2, VolumeX } from "lucide-react";
import { useMusic } from "../lib/music/MusicProvider";
import { coverShapeOf, usePreferences } from "../lib/preferences";
import { Cover } from "./common";
import { Marquee } from "./Marquee";

/** How long Stop is held to stop the music and clear the queue (D-257), as long as the X's hold to quit (D-085). */
const HOLD_MS = 1100;

/**
 * Stop and clear (D-257): held down, a ring fills around it and the music stops and the queue
 * clears; a click alone does nothing, so a slip of the mouse never empties the queue.
 */
function StopButton({ onStop }: { onStop: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const release = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={`icon-btn mini-stop${holding ? " holding" : ""}`}
      aria-label="Stop and clear the queue (hold)"
      title="Hold to stop and clear the queue"
      style={{ "--hold": `${HOLD_MS}ms` } as CSSProperties}
      onPointerDown={(event: ReactPointerEvent) => {
        if (event.button !== 0) return;
        setHolding(true);
        timer.current = window.setTimeout(() => {
          setHolding(false);
          onStop();
        }, HOLD_MS);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        // From the keyboard: held Enter or Space, as the mouse is held.
        if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
          event.preventDefault();
          setHolding(true);
          timer.current = window.setTimeout(() => {
            setHolding(false);
            onStop();
          }, HOLD_MS);
        }
      }}
      onKeyUp={release}
    >
      <Square size={14} fill="currentColor" strokeWidth={0} />
      <svg className="hold-ring" viewBox="0 0 44 44" aria-hidden>
        <circle cx="22" cy="22" r="20" pathLength={100} />
      </svg>
    </button>
  );
}

/**
 * The title-bar capsule while library music plays (D-020, D-256): the cover as the library shows it,
 * the song and its artists, previous, play or pause, next, stop (held, D-257), repeat, mute and the
 * volume. A click on it opens the music player's page (D-078).
 */
export function MiniPlayer() {
  const music = useMusic();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const track = music.current;
  const shape = coverShapeOf({ handler: "audio", coverShape: track?.coverShape }, preferences.coverShapes);
  // The controls are clicked; the rest of the capsule is the player.
  const onControl = (target: EventTarget) => target instanceof Element && !!target.closest("button, input, a");
  const repeatTitle = music.repeat === "one" ? "Repeat this track" : music.repeat === "all" ? "Repeat the queue" : "Repeat off";
  return (
    <div
      className="music-pill mini-player"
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
          {track && <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} iconOnly />}
        </span>
        <span className="music-text">
          <Marquee className="music-title" text={track?.title ?? "Loading…"} />
          <Marquee className="music-status" text={track ? (track.artist ?? track.album ?? "Unknown artist") : ""} />
        </span>
      </Link>
      <button type="button" className="icon-btn" aria-label="Previous track" title="Previous track" onClick={music.previous}>
        <SkipBack size={17} />
      </button>
      <button type="button" className={`music-play${music.paused ? "" : " on"}`} aria-label={music.paused ? "Play" : "Pause"} title={music.paused ? "Play" : "Pause"} onClick={music.toggle}>
        {music.paused ? <Play size={18} fill="currentColor" strokeWidth={0} /> : <Pause size={18} fill="currentColor" strokeWidth={0} />}
      </button>
      <button type="button" className="icon-btn" aria-label="Next track" title="Next track" onClick={music.next}>
        <SkipForward size={17} />
      </button>
      <StopButton onStop={music.stop} />
      <button type="button" className="icon-btn" aria-pressed={music.repeat !== "off"} aria-label={`Repeat: ${music.repeat}`} title={repeatTitle} onClick={music.cycleRepeat}>
        {music.repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
      </button>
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
    </div>
  );
}
