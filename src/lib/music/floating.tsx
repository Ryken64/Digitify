import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { emitTo, listen } from "@tauri-apps/api/event";
import { Window } from "@tauri-apps/api/window";
import { api, type Track } from "../api";
import { usePreferences } from "../preferences";
import { useMusic, type Repeat } from "./MusicProvider";

/**
 * The floating music player (D-328). Its window holds no player: the main window's music sends it
 * what plays (`floating-music`, with Digitify's look as `floating-preferences`), and does what its
 * buttons ask (`floating-music-do`). Undocked, the title bar's player gives way to a Dock button.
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
    void api
      .musicFloat(open, at?.x ?? null, at?.y ?? null)
      .then(setUndocked)
      .catch((error) => console.error("floating player", error))
      .finally(() => (busy.current = false));
  }, []);
  const undock = useCallback(() => float(true), [float]);
  const dock = useCallback(() => float(false), [float]);
  const undockedNow = useRef(undocked);
  undockedNow.current = undocked;
  const toggleDocked = useCallback(() => float(!undockedNow.current), [float]);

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
    }),
    [music.active, music.current, music.paused, music.time, music.duration, music.volume, music.muted, music.repeat, music.shuffled, preferences.floatingOpacity],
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
  useEffect(() => {
    if (undocked) void emitTo(FLOATING_WINDOW, "floating-preferences", preferences).catch(() => {});
  }, [undocked, preferences]);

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
        case "toggle":
          if (music.active) music.toggle();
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
          void navigate({ to: "/now-playing" });
          break;
      }
    });
    return () => {
      void hello.then((off) => off());
      void asked.then((off) => off());
    };
  }, [float, navigate]);

  const value = useMemo(() => ({ undocked, undock, dock, toggleDocked }), [undocked, undock, dock, toggleDocked]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useFloatingMusic(): FloatingContext {
  const context = useContext(Context);
  if (!context) throw new Error("useFloatingMusic must be used inside FloatingMusicProvider");
  return context;
}
