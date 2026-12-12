import { useEffect, useRef, useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, errorText } from "./api";
import { useMusic } from "./music/MusicProvider";
import { useFloatingMusic } from "./music/floating";
import { usePreferences } from "./preferences";
import { globalShortcutList } from "./shortcuts";

/**
 * Global shortcuts (D-329): Settings › Keyboard › Outside Digitify, once switched on, work with a
 * game or another program in front. The core takes the keys from the system; what they do is done
 * here, as Digitify's own keys are.
 */

/** How the last registration went, for Settings: the keys refused, or why none could be taken. */
export interface GlobalShortcutStatus {
  refused: string[];
  error: string | null;
}

let status: GlobalShortcutStatus = { refused: [], error: null };
const listeners = new Set<() => void>();
function setStatus(next: GlobalShortcutStatus) {
  status = next;
  for (const listener of listeners) listener();
}

export function useGlobalShortcutStatus(): GlobalShortcutStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

/** Volume steps of the global shortcuts. */
const STEP = 5;

export function GlobalShortcuts() {
  const { preferences } = usePreferences();
  const music = useMusic();
  const floating = useFloatingMusic();
  const latest = useRef({ music, floating });
  latest.current = { music, floating };

  const keys = preferences.globalShortcuts ? globalShortcutList(preferences.shortcuts) : [];
  const wanted = JSON.stringify(keys);
  useEffect(() => {
    const list = JSON.parse(wanted) as [string, string][];
    let current = true;
    api
      .globalShortcutsSet(list)
      .then((refused) => current && setStatus({ refused, error: null }))
      .catch((reason) => current && setStatus({ refused: [], error: errorText(reason) }));
    return () => {
      current = false;
    };
  }, [wanted]);

  useEffect(() => {
    const off = listen<string>("global-shortcut", ({ payload }) => {
      const { music, floating } = latest.current;
      switch (payload) {
        case "global.musicPause":
          if (music.active) music.toggle();
          break;
        case "global.musicNext":
          if (music.active) music.next();
          break;
        case "global.musicPrevious":
          if (music.active) music.previous();
          break;
        case "global.volumeUp":
          if (music.active) music.setVolume(Math.min(100, Math.round(music.volume) + STEP));
          break;
        case "global.volumeDown":
          if (music.active) music.setVolume(Math.max(0, Math.round(music.volume) - STEP));
          break;
        case "global.mute":
          if (music.active) music.toggleMute();
          break;
        case "global.float":
          floating.toggleDocked();
          break;
      }
    });
    return () => void off.then((stop) => stop());
  }, []);
  return null;
}
