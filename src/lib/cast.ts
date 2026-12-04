import { useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type CastStatus } from "./api";

/**
 * What's being cast to a Chromecast (D-202), from the core's `cast-status` events, for the cast
 * screen and the title bar's Casting button. Where it is is kept as it plays (every few seconds and
 * at the end), as the player does, whichever screen is open.
 */
let latest: CastStatus | null = null;
const listeners = new Set<() => void>();
const SAVE_EVERY_S = 5;
let saved = { key: "", time: -1, ended: false };

/** Whether it's still casting (a stop or an error ends it). */
export const isCasting = (status: CastStatus | null): boolean => !!status && status.state !== "stopped" && status.state !== "error";

function set(next: CastStatus) {
  latest = next;
  listeners.forEach((l) => l());
  keep(next);
}

/** Where it is, kept as the player keeps it (videos keep none: the core skips them). */
function keep(now: CastStatus) {
  if (now.duration <= 0) return;
  const key = `${now.itemId}:${now.partId ?? 0}`;
  if (saved.key !== key) saved = { key, time: -1, ended: false };
  if (now.state === "ended") {
    if (saved.ended) return;
    saved.ended = true;
    void api.watchProgressSave(now.itemId, now.partId, now.duration, now.duration).catch(() => {});
    return;
  }
  saved.ended = false;
  if (now.state === "playing" && now.time > 0 && Math.abs(now.time - saved.time) >= SAVE_EVERY_S) {
    saved.time = now.time;
    void api.watchProgressSave(now.itemId, now.partId, now.time, now.duration).catch(() => {});
  }
}

let started = false;
/** Starts following the casting, once (from the app's root). */
export function watchCasting() {
  if (started) return;
  started = true;
  void listen<CastStatus>("cast-status", ({ payload }) => set(payload));
  void api
    .castStatus()
    .then((now) => now && !latest && set(now))
    .catch(() => {});
}

export const casting = {
  get: () => latest,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Saves where it is now, before the casting stops or moves back to this computer. */
  async saveNow() {
    const now = latest;
    if (now && isCasting(now) && now.duration > 0 && now.state !== "ended" && now.time > 0) {
      await api.watchProgressSave(now.itemId, now.partId, now.time, now.duration).catch(() => {});
    }
  },
};

/** The latest status, a stop or an error included (the cast screen says what happened). */
export function useCastStatus(): CastStatus | null {
  return useSyncExternalStore(casting.subscribe, casting.get);
}
