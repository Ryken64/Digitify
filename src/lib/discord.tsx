import { useEffect, useRef, useSyncExternalStore } from "react";
import { api, type DiscordPresence as Presence } from "./api";
import { useMusic } from "./music/MusicProvider";
import { usePreferences } from "./preferences";

/** What the video player plays, for Discord (D-186): its title, episode, time and whether it's paused. */
export interface VideoNow {
  title: string;
  episode: string | null;
  time: number;
  duration: number;
  paused: boolean;
}

let video: VideoNow | null = null;
const listeners = new Set<() => void>();

/** The video player says what it plays (null when it closes). */
export function setVideoNow(next: VideoNow | null) {
  video = next;
  listeners.forEach((listener) => listener());
}

const useVideoNow = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => video,
  );

/** Whether two presences show the same, give or take a few seconds of their time bar. */
function same(a: Presence | null, b: Presence | null) {
  if (!a || !b) return a === b;
  const near = (x: number | null, y: number | null) => (x == null || y == null ? x === y : Math.abs(x - y) < 3000);
  return a.kind === b.kind && a.details === b.details && a.state === b.state && near(a.startMs, b.startMs) && near(a.endMs, b.endMs);
}

/**
 * Shows on Discord what plays in Digitify (D-186), when turned on in Settings: a video playing (if
 * videos are shared), else a song playing; nothing while paused, stopped, or for online media (it
 * plays in its service's player). With titles hidden, only "Listening to" or "Watching" Digitify.
 * Sent to the core when it changes (a new song, a pause, a seek), not with every second.
 */
export function DiscordPresence() {
  const { preferences } = usePreferences();
  const music = useMusic();
  const now = useVideoNow();
  const sent = useRef<Presence | null | undefined>(undefined);
  const { enabled, share, hideTitles } = preferences.discord;
  const track = music.current;
  const playing = !!track && !music.paused && !music.idle && !track.online;
  let next: Presence | null = null;
  const at = Date.now();
  if (enabled && share === "all" && now && !now.paused) {
    const start = at - now.time * 1000;
    next = {
      kind: "watching",
      details: hideTitles ? null : now.title,
      state: hideTitles ? null : now.episode,
      startMs: Math.round(start),
      endMs: now.duration > 0 ? Math.round(start + now.duration * 1000) : null,
    };
  } else if (enabled && playing) {
    const start = at - music.time * 1000;
    const length = music.duration || (track.durationMs ?? 0) / 1000;
    next = {
      kind: "listening",
      details: hideTitles ? null : track.title,
      state: hideTitles || !track.artist ? null : `by ${track.artist}`,
      startMs: Math.round(start),
      endMs: length > 0 ? Math.round(start + length * 1000) : null,
    };
  }
  useEffect(() => {
    if (sent.current !== undefined && same(sent.current, next)) return;
    // Nothing sent yet and nothing to show: nothing to clear either.
    if (sent.current === undefined && !next) return;
    sent.current = next;
    void api.discordPresence(next).catch(() => {});
  });
  // Turned off or Digitify closing: the activity goes.
  useEffect(() => () => void api.discordPresence(null).catch(() => {}), []);
  return null;
}
