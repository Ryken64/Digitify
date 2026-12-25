import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowDownLeft, ChevronDown, ChevronUp, GripVertical, Music, Pause, Pin, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { Cover } from "../../components/common";
import { pulse } from "../../lib/music/pulse";
import { useBeat } from "../../lib/music/beat";
import { Marquee } from "../../components/Marquee";
import { api } from "../../lib/api";
import { clock } from "../../lib/format";
import { coverShapeOf, PreferencesProvider, usePreferences } from "../../lib/preferences";
import { saveFloatingPosition, type FloatingAction, type FloatingSnapshot } from "../../lib/music/floating";

/** Asks the main window's music to do something (D-328). */
const ask = (action: FloatingAction) => void emitTo("main", "floating-music-do", action).catch(() => {});

/**
 * The floating music player's window (D-328): the song, its controls, the time and the volume, over
 * every other window. Closed (D-333) it shows the cover and the song alone, the controls a tab away.
 * Dragged anywhere but a control; Dock puts the player back in the title bar, the cover plays or
 * pauses, and the song's name opens Now playing in Digitify.
 */
export function FloatingPlayerApp() {
  const [state, setState] = useState<FloatingSnapshot | null>(null);
  const sizeNow = useRef(100);
  const [preferences, setPreferences] = useState<{ value: unknown; key: number } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.window = "floating";
    document.title = "Digitify music";
    const offState = listen<FloatingSnapshot>("floating-music", ({ payload }) => setState(payload));
    const offPreferences = listen<unknown>("floating-preferences", ({ payload }) => setPreferences((old) => ({ value: payload, key: (old?.key ?? 0) + 1 })));
    // Ready: the main window sends what plays.
    void Promise.all([offState, offPreferences]).then(() => emitTo("main", "floating-music-hello").catch(() => {}));
    // Where it's left, for next time: its capsule's place, below the room its window has above it
    // to grow into (D-346).
    const window = getCurrentWindow();
    const offMoved = window.onMoved(({ payload }) => {
      void window.scaleFactor().then((scale) => saveFloatingPosition(payload.x / scale, payload.y / scale + growOf(sizeNow.current)));
    });
    return () => {
      void offState.then((off) => off());
      void offPreferences.then((off) => off());
      void offMoved.then((off) => off());
    };
  }, []);

  // Kept here, over the look below, which starts again whenever Digitify's look changes (D-335).
  const controls = useControls();
  const seek = useSeek(state);
  // Bigger as Settings says (D-340): all of it, its window grown to match.
  const zoom = (state?.size ?? 100) / 100;
  sizeNow.current = state?.size ?? 100;
  useEffect(() => {
    document.documentElement.style.zoom = zoom === 1 ? "" : String(zoom);
  }, [zoom]);

  if (!preferences) return null;
  return (
    // Digitify's look as the main window has it; this window never changes it.
    <PreferencesProvider key={preferences.key} initial={preferences.value}>
      <FloatingPlayer state={state} controls={controls} seek={seek} />
    </PreferencesProvider>
  );
}

/** The room the window has above (and below) the closed capsule to grow into (D-346), as the core has it. */
const growOf = (size: number) => Math.round((134 * size) / 100) - Math.round((72 * size) / 100);
/** Shown controls close by themselves this long after the pointer leaves (D-333), unless pinned. */
const CLOSE_AFTER = 4000;
/** Pinned (D-334), the controls stay shown, and show as it opens; kept for next time. */
const PINNED = "digitify.floatingMusic.pinned";
/** How long the capsule takes to grow or shrink (D-335); as in the styles. */
const MORPH = 200;

type Controls = ReturnType<typeof useControls>;

/**
 * The controls shown or hidden (D-333, D-335). Shown: the window lets the pointer into the room the
 * capsule grows into (below it, or above if the screen ends below it, D-346), then the capsule grows
 * and the controls fade in; the window itself never moves. Hidden: the capsule shrinks and they fade
 * out, then that room lets clicks through again. Left alone they hide by themselves, unless pinned.
 */
function useControls() {
  // In the page; open (the capsule its full size); grown upward (it grows from its foot).
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [pinned, setPinned] = useState(() => localStorage.getItem(PINNED) === "1");
  const latest = useRef({ open, shown, pinned });
  latest.current = { open, shown, pinned };
  const shrinking = useRef<number | undefined>(undefined);
  const closing = useRef<number | undefined>(undefined);

  const show = useCallback((on: boolean) => {
    window.clearTimeout(closing.current);
    if (on) {
      if (latest.current.open) return;
      window.clearTimeout(shrinking.current);
      const grow = () => requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
      // Still its full size (hidden a moment ago): it opens again at once.
      if (latest.current.shown) {
        setOpen(true);
        return;
      }
      void api.musicFloatControls(true).then((grewUp) => {
        setUp(grewUp);
        setShown(true);
        grow();
      }, () => {});
    } else {
      if (!latest.current.open) return;
      setOpen(false);
      shrinking.current = window.setTimeout(() => {
        setShown(false);
        void api.musicFloatControls(false).then(() => setUp(false), () => {});
      }, MORPH);
    }
  }, []);
  const pin = useCallback((on: boolean) => {
    setPinned(on);
    if (on) localStorage.setItem(PINNED, "1");
    else localStorage.removeItem(PINNED);
  }, []);
  // Pinned, they show as it opens.
  useEffect(() => {
    if (localStorage.getItem(PINNED) === "1") show(true);
  }, [show]);
  const stay = useCallback(() => window.clearTimeout(closing.current), []);
  const leave = useCallback(() => {
    if (!latest.current.open || latest.current.pinned) return;
    window.clearTimeout(closing.current);
    closing.current = window.setTimeout(() => show(false), CLOSE_AFTER);
  }, [show]);
  useEffect(
    () => () => {
      window.clearTimeout(closing.current);
      window.clearTimeout(shrinking.current);
    },
    [],
  );
  return { shown, open, up, pinned, show, pin, stay, leave };
}

type Seek = ReturnType<typeof useSeek>;

/**
 * The song's bar (D-335): while it's dragged it shows where it's going, and once let go it stays
 * there until the music has got there (or two seconds have passed), so it never jumps back to the
 * old time. Let go is caught whichever way it comes: the pointer up, the input's change, the key up.
 */
function useSeek(state: FloatingSnapshot | null) {
  const [target, setTarget] = useState<number | null>(null);
  const dragging = useRef(false);
  const latest = useRef<number | null>(null);
  const sentAt = useRef(0);
  const move = useCallback((value: number) => {
    dragging.current = true;
    latest.current = value;
    setTarget(value);
  }, []);
  const commit = useCallback(() => {
    if (!dragging.current || latest.current === null) return;
    dragging.current = false;
    sentAt.current = Date.now();
    ask({ action: "seek", value: latest.current });
  }, []);
  const time = state?.time;
  useEffect(() => {
    if (target === null || dragging.current || time === undefined) return;
    if (Math.abs(time - target) < 1.5 || Date.now() - sentAt.current > 2000) setTarget(null);
    else {
      const timer = window.setTimeout(() => setTarget(null), 2000 - (Date.now() - sentAt.current));
      return () => window.clearTimeout(timer);
    }
  }, [time, target]);
  return { target, move, commit };
}

function FloatingPlayer({ state, controls, seek }: { state: FloatingSnapshot | null; controls: Controls; seek: Seek }) {
  const { preferences } = usePreferences();
  const track = state?.active ? state.current : null;
  const on = !!track;
  const shape = coverShapeOf({ handler: "audio", coverShape: track?.coverShape }, preferences.coverShapes);
  const duration = state?.duration ?? 0;
  const time = seek.target ?? state?.time ?? 0;
  const volume = state?.volume ?? 0;
  const repeat = state?.repeat ?? "off";
  const paused = state?.paused ?? true;
  const repeatTitle = repeat === "one" ? "Repeat this track" : repeat === "all" ? "Repeat the queue" : "Repeat off";
  const played = on && duration > 0 ? (Math.min(time, duration) / duration) * 100 : 0;
  // Its cover beats with the music (D-383), as in the title bar: this window hears the song itself.
  const coverRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    pulse.follow(track?.id ?? null, state?.time ?? 0, !track || paused);
  }, [track?.id, state?.time, paused]);
  useBeat(coverRef, on);

  // Closed (D-333): the cover and the song; the arrow shows the controls (useControls).
  const { open, shown, pinned } = controls;

  // Dragged from anywhere but a control (D-328), once the pointer moves a little; the song's name
  // clicked without moving opens Now playing.
  const pressed = useRef<{ x: number; y: number; onText: boolean } | null>(null);
  const down = (event: PointerEvent<HTMLDivElement>) => {
    pressed.current = null;
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button, input"))) return;
    event.preventDefault();
    pressed.current = { x: event.clientX, y: event.clientY, onText: event.target instanceof Element && !!event.target.closest(".floating-text") };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const at = pressed.current;
    if (!at || !(event.buttons & 1) || Math.hypot(event.clientX - at.x, event.clientY - at.y) < 3) return;
    pressed.current = null;
    void getCurrentWindow().startDragging().catch(() => {});
  };
  const up = () => {
    if (pressed.current?.onText) ask({ action: "open" });
    pressed.current = null;
  };

  return (
    <div
      className="floating-player"
      data-open={open || undefined}
      data-up={controls.up || undefined}
      role="group"
      aria-label="Floating music player"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerEnter={controls.stay}
      onPointerLeave={controls.leave}
      style={{ "--floating-opacity": state?.opacity ?? preferences.floatingOpacity } as CSSProperties}
    >
      <span className="floating-grip" aria-hidden title="Drag to move">
        <GripVertical size={14} />
      </span>
      <div className="floating-top">
        {/* Play or pause on the cover, shown when pointed at (D-333). */}
        <button ref={coverRef} type="button" className="floating-cover" data-shape={shape} disabled={!on} aria-label={paused ? "Play" : "Pause"} title={paused ? "Play" : "Pause"} onClick={() => ask({ action: "toggle" })}>
          {track ? <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} iconOnly /> : <Music size={20} />}
          {on && <span className="floating-cover-play">{paused ? <Play size={18} fill="currentColor" strokeWidth={0} /> : <Pause size={18} fill="currentColor" strokeWidth={0} />}</span>}
        </button>
        <div className="floating-text" title={on ? "Open Now playing in Digitify" : undefined}>
          <Marquee className="music-title" text={track?.title ?? "No music playing"} />
          <Marquee className="music-status" text={track ? (track.artist ?? track.album ?? "Unknown artist") : "Play something in Digitify's Library"} />
        </div>
      </div>
      {shown && (
        <>
          {/* Two rows, the same on each side (D-334): the pin, the song's buttons in the middle and
              Mute; then the time, the song's bar and the volume. */}
          <div className="floating-controls">
            <button
              type="button"
              className="icon-btn floating-pin"
              aria-pressed={pinned}
              aria-label={pinned ? "Unpin the controls" : "Pin the controls"}
              title={pinned ? "Pinned: the controls stay shown" : "Pin the controls, so they stay shown"}
              onClick={() => {
                controls.stay();
                controls.pin(!pinned);
              }}
            >
              <Pin size={13} fill={pinned ? "currentColor" : "none"} />
            </button>
            <div className="floating-transport">
              <button type="button" className="icon-btn" disabled={!on} aria-pressed={state?.shuffled ?? false} aria-label="Shuffle" title={state?.shuffled ? "Shuffle on" : "Shuffle"} onClick={() => ask({ action: "shuffle" })}>
                <Shuffle size={15} />
              </button>
              <button type="button" className="icon-btn" disabled={!on} aria-label="Previous track" title="Previous track" onClick={() => ask({ action: "previous" })}>
                <SkipBack size={15} />
              </button>
              <button
                type="button"
                className={`music-play${!paused && on ? " on" : ""}`}
                aria-label={!on ? "Play something from your library" : paused ? "Play" : "Pause"}
                title={!on ? "Play something from your library, shuffled" : paused ? "Play" : "Pause"}
                onClick={() => ask({ action: "toggle" })}
              >
                {paused ? <Play size={15} fill="currentColor" strokeWidth={0} /> : <Pause size={15} fill="currentColor" strokeWidth={0} />}
              </button>
              <button type="button" className="icon-btn" disabled={!on} aria-label="Next track" title="Next track" onClick={() => ask({ action: "next" })}>
                <SkipForward size={15} />
              </button>
              <button type="button" className="icon-btn" disabled={!on} aria-pressed={repeat !== "off"} aria-label={`Repeat: ${repeat}`} title={repeatTitle} onClick={() => ask({ action: "repeat" })}>
                {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
              </button>
            </div>
            <button
              type="button"
              className="icon-btn floating-mute"
              disabled={!on}
              aria-pressed={state?.muted ?? false}
              aria-label={state?.muted ? "Unmute music" : "Mute music"}
              title={state?.muted ? "Unmute music" : "Mute music"}
              onClick={() => ask({ action: "mute" })}
            >
              {state?.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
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
              style={{ "--fill": `${played}%` } as CSSProperties}
              ref={(input) => {
                // Let go, as the input itself says it: its change event comes on release.
                if (!input) return;
                input.onchange = seek.commit;
              }}
              onChange={(event) => seek.move(Number(event.target.value))}
              onPointerUp={seek.commit}
              onLostPointerCapture={seek.commit}
              onKeyUp={seek.commit}
            />
            <span>{clock(on ? duration : 0)}</span>
            <input
              type="range"
              className="music-volume floating-volume"
              aria-label="Music volume"
              title={`Music volume: ${Math.round(volume)}%`}
              disabled={!on}
              min={0}
              max={100}
              value={volume}
              style={{ "--fill": `${volume}%` } as CSSProperties}
              onChange={(event) => ask({ action: "volume", value: Number(event.target.value) })}
            />
          </div>
        </>
      )}
      {/* Closed, how far the song is: a thin line along its foot (D-333). */}
      {!shown && on && (
        <span className="floating-progress" aria-hidden>
          <span style={{ width: `${played}%` }} />
        </span>
      )}
      {/* Back in Digitify's bar: a small tab in the capsule's corner (D-332). */}
      <button type="button" className="floating-dock" aria-label="Dock the player in Digitify's bar" title="Dock in Digitify's bar" onClick={() => ask({ action: "dock" })}>
        <ArrowDownLeft size={11} strokeWidth={2.6} />
      </button>
      {/* The controls, shown and hidden: a small tab at its foot (D-333). */}
      <button type="button" className="floating-more" aria-expanded={open} aria-label={open ? "Hide the controls" : "Show the controls"} title={open ? "Hide the controls" : "Show the controls"} onClick={() => controls.show(!open)}>
        {open ? <ChevronUp size={12} strokeWidth={2.6} /> : <ChevronDown size={12} strokeWidth={2.6} />}
      </button>
    </div>
  );
}
