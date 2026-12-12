import { useEffect, useState, type CSSProperties, type PointerEvent } from "react";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { GripVertical, Music, PanelTop, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { Cover } from "../../components/common";
import { Marquee } from "../../components/Marquee";
import { clock } from "../../lib/format";
import { coverShapeOf, PreferencesProvider, usePreferences } from "../../lib/preferences";
import { saveFloatingPosition, type FloatingAction, type FloatingSnapshot } from "../../lib/music/floating";

/** Asks the main window's music to do something (D-328). */
const ask = (action: FloatingAction) => void emitTo("main", "floating-music-do", action).catch(() => {});

/**
 * The floating music player's window (D-328): the song, its controls, the time and the volume, over
 * every other window. Dragged anywhere but a control; Dock puts the player back in the title bar,
 * and the cover or the song opens Now playing in Digitify.
 */
export function FloatingPlayerApp() {
  const [state, setState] = useState<FloatingSnapshot | null>(null);
  const [preferences, setPreferences] = useState<{ value: unknown; key: number } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.window = "floating";
    document.title = "Digitify music";
    const offState = listen<FloatingSnapshot>("floating-music", ({ payload }) => setState(payload));
    const offPreferences = listen<unknown>("floating-preferences", ({ payload }) => setPreferences((old) => ({ value: payload, key: (old?.key ?? 0) + 1 })));
    // Ready: the main window sends what plays.
    void Promise.all([offState, offPreferences]).then(() => emitTo("main", "floating-music-hello").catch(() => {}));
    // Where it's left, for next time.
    const window = getCurrentWindow();
    const offMoved = window.onMoved(({ payload }) => {
      void window.scaleFactor().then((scale) => saveFloatingPosition(payload.x / scale, payload.y / scale));
    });
    return () => {
      void offState.then((off) => off());
      void offPreferences.then((off) => off());
      void offMoved.then((off) => off());
    };
  }, []);

  if (!preferences) return null;
  return (
    // Digitify's look as the main window has it; this window never changes it.
    <PreferencesProvider key={preferences.key} initial={preferences.value}>
      <FloatingPlayer state={state} />
    </PreferencesProvider>
  );
}

function FloatingPlayer({ state }: { state: FloatingSnapshot | null }) {
  const { preferences } = usePreferences();
  const track = state?.active ? state.current : null;
  const on = !!track;
  const shape = coverShapeOf({ handler: "audio", coverShape: track?.coverShape }, preferences.coverShapes);
  // The time while the bar is dragged, so it doesn't jump back.
  const [seeking, setSeeking] = useState<number | null>(null);
  const duration = state?.duration ?? 0;
  const time = seeking ?? state?.time ?? 0;
  const volume = state?.volume ?? 0;
  const repeat = state?.repeat ?? "off";
  const repeatTitle = repeat === "one" ? "Repeat this track" : repeat === "all" ? "Repeat the queue" : "Repeat off";
  const open = () => ask({ action: "open" });
  // Dragged from anywhere but a control (D-328): the grip, the song's name, the spaces between.
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button, input"))) return;
    event.preventDefault();
    void getCurrentWindow().startDragging().catch(() => {});
  };

  return (
    <div
      className="floating-player"
      role="group"
      aria-label="Floating music player"
      onPointerDown={drag}
      style={{ "--floating-opacity": state?.opacity ?? preferences.floatingOpacity } as CSSProperties}
    >
      <span className="floating-grip" aria-hidden title="Drag to move">
        <GripVertical size={14} />
      </span>
      <button type="button" className="floating-cover" data-shape={shape} aria-label="Open Now playing in Digitify" title="Open Now playing in Digitify" onClick={open}>
        {track ? <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} iconOnly /> : <Music size={22} />}
      </button>
      <div className="floating-body">
        <div className="floating-head">
          <div className="floating-text">
            <Marquee className="music-title" text={track?.title ?? "No music playing"} />
            <Marquee className="music-status" text={track ? (track.artist ?? track.album ?? "Unknown artist") : "Play something in Digitify's Library"} />
          </div>
          <button type="button" className="icon-btn" aria-label="Dock the player in Digitify's bar" title="Dock in Digitify's bar" onClick={() => ask({ action: "dock" })}>
            <PanelTop size={15} />
          </button>
        </div>
        <div className="floating-controls">
          <button type="button" className="icon-btn" disabled={!on} aria-pressed={state?.shuffled ?? false} aria-label="Shuffle" title={state?.shuffled ? "Shuffle on" : "Shuffle"} onClick={() => ask({ action: "shuffle" })}>
            <Shuffle size={15} />
          </button>
          <button type="button" className="icon-btn" disabled={!on} aria-label="Previous track" title="Previous track" onClick={() => ask({ action: "previous" })}>
            <SkipBack size={15} />
          </button>
          <button
            type="button"
            className={`music-play${state && !state.paused && on ? " on" : ""}`}
            disabled={!on}
            aria-label={state?.paused ?? true ? "Play" : "Pause"}
            title={state?.paused ?? true ? "Play" : "Pause"}
            onClick={() => ask({ action: "toggle" })}
          >
            {state?.paused ?? true ? <Play size={15} fill="currentColor" strokeWidth={0} /> : <Pause size={15} fill="currentColor" strokeWidth={0} />}
          </button>
          <button type="button" className="icon-btn" disabled={!on} aria-label="Next track" title="Next track" onClick={() => ask({ action: "next" })}>
            <SkipForward size={15} />
          </button>
          <button type="button" className="icon-btn" disabled={!on} aria-pressed={repeat !== "off"} aria-label={`Repeat: ${repeat}`} title={repeatTitle} onClick={() => ask({ action: "repeat" })}>
            {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
          <span className="floating-gap" />
          <button
            type="button"
            className="icon-btn"
            disabled={!on}
            aria-pressed={state?.muted ?? false}
            aria-label={state?.muted ? "Unmute music" : "Mute music"}
            title={state?.muted ? "Unmute music" : "Mute music"}
            onClick={() => ask({ action: "mute" })}
          >
            {state?.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <input
            type="range"
            className="music-volume"
            aria-label="Music volume"
            disabled={!on}
            min={0}
            max={100}
            value={volume}
            style={{ "--fill": `${volume}%` } as CSSProperties}
            onChange={(event) => ask({ action: "volume", value: Number(event.target.value) })}
          />
        </div>
        <div className="floating-time">
          <span>{clock(on ? time : 0)}</span>
          <input
            type="range"
            className="music-volume floating-seek"
            aria-label="Position in the song"
            disabled={!on || duration <= 0}
            min={0}
            max={Math.max(1, duration)}
            step={0.5}
            value={on ? Math.min(time, duration) : 0}
            style={{ "--fill": `${on && duration > 0 ? (Math.min(time, duration) / duration) * 100 : 0}%` } as CSSProperties}
            onChange={(event) => setSeeking(Number(event.target.value))}
            onPointerUp={() => {
              if (seeking !== null) ask({ action: "seek", value: seeking });
              setSeeking(null);
            }}
            onKeyUp={() => {
              if (seeking !== null) ask({ action: "seek", value: seeking });
              setSeeking(null);
            }}
          />
          <span>{clock(on ? duration : 0)}</span>
        </div>
      </div>
    </div>
  );
}
