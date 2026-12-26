import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { emitTo, listen } from "@tauri-apps/api/event";
import { Window } from "@tauri-apps/api/window";
import { api, type Track } from "../api";
import { useMinimized } from "../ambient/AmbientProvider";
import { bigPictureActive, useBigPicture } from "../bigpicture";
import { inFront } from "../front";
import { useStore } from "../store";
import { usePreferences } from "../preferences";
import { useMusic, type Repeat } from "./MusicProvider";

/**
 * The floating music player (D-328). Its window holds no player: the main window's music sends it
 * what plays (`floating-music`, with Digitify's look as `floating-preferences`), and does what its
 * buttons ask (`floating-music-do`). Undocked, the title bar's player gives way to a Dock button.
 * While Now playing is on screen (D-332) it's set aside: the player is back in the bar, and it floats
 * again once Now playing is left or Digitify is minimized or hidden, so the two are never shown at once.
 * Big Picture (D-409) has its own player on every screen: there it floats over what's in front of Digitify,
 * a game, and is set aside while Digitify is.
 */

/** What the floating player shows. */
export interface FloatingSnapshot {
  active: boolean;
  current: Track | null;
  paused: boolean;
  time: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeat: Repeat;
  shuffled: boolean;
  /** Settings › Sound › Floating player (D-328). */
  opacity: number;
  /** Its size from Settings (D-340), in percent. */
  size: number;
}

export type FloatingAction =
  | { action: "toggle" | "next" | "previous" | "shuffle" | "repeat" | "mute" | "dock" | "open" }
  | { action: "volume" | "seek"; value: number };

/** The window it's in, and where it was left (logical pixels), kept for next time. */
export const FLOATING_WINDOW = "music";
const POSITION = "digitify.floatingMusic.position";

export function savedFloatingPosition(): { x: number; y: number } | null {
  try {
    const at = JSON.parse(localStorage.getItem(POSITION) ?? "null") as { x?: unknown; y?: unknown } | null;
    return at && typeof at.x === "number" && typeof at.y === "number" ? { x: at.x, y: at.y } : null;
  } catch {
    return null;
  }
}

export function saveFloatingPosition(x: number, y: number) {
  localStorage.setItem(POSITION, JSON.stringify({ x: Math.round(x), y: Math.round(y) }));
}

interface FloatingContext {
  /** The floating player is open: the title bar shows Dock in place of its player. */
  undocked: boolean;
  /** Undocked, but set aside while Now playing is on screen (D-332), or Big Picture (D-409): the player is there. */
  parked: boolean;
  undock: () => void;
  dock: () => void;
  /** Undocks or docks (a global shortcut, D-329). */
  toggleDocked: () => void;
}

const Context = createContext<FloatingContext | null>(null);

/** The main window's side: opens and closes the floating player, keeps it current, does what it asks. */
export function FloatingMusicProvider({ children }: { children: ReactNode }) {
  const music = useMusic();
  const { preferences } = usePreferences();
  const navigate = useNavigate();
  const [undocked, setUndocked] = useState(false);
  const busy = useRef(false);

  // Already open (the page loaded again): it stays, and this window knows.
  useEffect(() => {
    void Window.getByLabel(FLOATING_WINDOW)
      .then((window) => window && setUndocked(true))
      .catch(() => {});
  }, []);

  const float = useCallback((open: boolean) => {
    if (busy.current) return;
    busy.current = true;
    const at = savedFloatingPosition();
    // Its size first, so it opens at it (D-340).
    void api
      .musicFloatSize(latest.current.preferences.floatingSize)
      .catch(() => {})
      .then(() => api.musicFloat(open, at?.x ?? null, at?.y ?? null))
      .then(setUndocked)
      .catch((error) => console.error("floating player", error))
      .finally(() => (busy.current = false));
  }, []);
  const undock = useCallback(() => float(true), [float]);
  const dock = useCallback(() => float(false), [float]);
  const undockedNow = useRef(undocked);
  undockedNow.current = undocked;
  const toggleDocked = useCallback(() => float(!undockedNow.current), [float]);

  // Set aside while Now playing is on screen (D-332); Digitify minimized or hidden in the tray, it
  // floats again even there.
  const onNowPlaying = useRouterState({ select: (state) => state.location.pathname === "/now-playing" });
  const away = useAway();
  const bigPicture = useBigPicture();
  const front = useStore(inFront);
  const parked = undocked && !away && (bigPicture ? front : onNowPlaying);
  useEffect(() => {
    if (undocked) void api.musicFloatShown(!parked).catch(() => {});
  }, [undocked, parked]);
  // A new size in Settings (D-340): an open player takes it at once.
  const size = preferences.floatingSize;
  useEffect(() => {
    if (undocked) void api.musicFloatSize(size).catch(() => {});
  }, [undocked, size]);

  const snapshot = useMemo<FloatingSnapshot>(
    () => ({
      active: music.active,
      current: music.current,
      paused: music.paused,
      time: music.time,
      duration: music.duration,
      volume: Math.min(100, music.volume),
      muted: music.muted,
      repeat: music.repeat,
      shuffled: music.shuffled,
      opacity: preferences.floatingOpacity,
      size: preferences.floatingSize,
    }),
    [music.active, music.current, music.paused, music.time, music.duration, music.volume, music.muted, music.repeat, music.shuffled, preferences.floatingOpacity, preferences.floatingSize],
  );
  const latest = useRef({ snapshot, preferences, music });
  latest.current = { snapshot, preferences, music };

  // Sent as it changes; the time at most five times a second.
  const sentAt = useRef(0);
  useEffect(() => {
    if (!undocked) return;
    const send = () => {
      sentAt.current = Date.now();
      void emitTo(FLOATING_WINDOW, "floating-music", latest.current.snapshot).catch(() => {});
    };
    const wait = 200 - (Date.now() - sentAt.current);
    if (wait <= 0) {
      send();
      return;
    }
    const timer = window.setTimeout(send, wait);
    return () => window.clearTimeout(timer);
  }, [undocked, snapshot]);
  // Digitify's look, sent again when it changes; not for the volumes and mutes kept in the
  // preferences, which the music itself sends (D-335).
  const look = useMemo(() => JSON.stringify({ ...preferences, volumes: null, mutes: null }), [preferences]);
  useEffect(() => {
    if (undocked) void emitTo(FLOATING_WINDOW, "floating-preferences", latest.current.preferences).catch(() => {});
  }, [undocked, look]);

  useEffect(() => {
    // Its window asks once it's ready (or loaded again).
    const hello = listen("floating-music-hello", () => {
      setUndocked(true);
      void emitTo(FLOATING_WINDOW, "floating-preferences", latest.current.preferences).catch(() => {});
      void emitTo(FLOATING_WINDOW, "floating-music", latest.current.snapshot).catch(() => {});
    });
    const asked = listen<FloatingAction>("floating-music-do", ({ payload }) => {
      const music = latest.current.music;
      switch (payload.action) {
        // With nothing playing, Play plays the library shuffled (D-343).
        case "toggle":
          if (music.active) music.toggle();
          else void music.playLibrary();
          break;
        case "next":
          if (music.active) music.next();
          break;
        case "previous":
          if (music.active) music.previous();
          break;
        case "shuffle":
          if (music.active) music.toggleShuffle();
          break;
        case "repeat":
          if (music.active) music.cycleRepeat();
          break;
        case "mute":
          if (music.active) music.toggleMute();
          break;
        case "volume":
          if (music.active) music.setVolume(Math.max(0, Math.min(100, payload.value)));
          break;
        case "seek":
          if (music.active) music.seek(Math.max(0, payload.value));
          break;
        case "dock":
          float(false);
          break;
        // The song's page in Digitify: Now playing, the window brought back.
        case "open":
          void api.appShow().catch(() => {});
          void (bigPictureActive() ? navigate({ to: "/bp", search: { screen: "music", scope: "now" } }) : navigate({ to: "/now-playing" }));
          break;
      }
    });
    return () => {
      void hello.then((off) => off());
      void asked.then((off) => off());
    };
  }, [float, navigate]);

  const value = useMemo(() => ({ undocked, parked, undock, dock, toggleDocked }), [undocked, parked, undock, dock, toggleDocked]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** True while Digitify's window is out of sight: minimized, or hidden in the tray (`app-hidden`). */
function useAway(): boolean {
  const minimized = useMinimized();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const listeners = [listen("app-hidden", () => setHidden(true)), listen("app-shown", () => setHidden(false))];
    return () => {
      for (const unlisten of listeners) void unlisten.then((stop) => stop());
    };
  }, []);
  return minimized || hidden;
}

export function useFloatingMusic(): FloatingContext {
  const context = useContext(Context);
  if (!context) throw new Error("useFloatingMusic must be used inside FloatingMusicProvider");
  return context;
}
