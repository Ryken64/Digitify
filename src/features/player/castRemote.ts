import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { api, errorText } from "../../lib/api";
import { casting, isCasting, useCastStatus } from "../../lib/cast";
import { useItem } from "../../lib/queries";
import { NEXT_COUNTDOWN } from "./VideoPlayer";

const control = (action: "play" | "pause" | "seek" | "volume" | "mute", value?: number) => void api.castControl(action, value).catch(() => {});
/** How long what was asked for counts as where it is, until the TV says so itself. */
const ASKED_MS = 2500;

/** What the remote of what's being cast does (D-202), for `/cast` and for Big Picture's own (D-411). */
export function useCastRemote() {
  const status = useCastStatus();
  const navigate = useNavigate();
  const item = useItem(status?.itemId ?? 0, !!status).data;
  const [volume, setVolume] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = isCasting(status);
  const ended = status?.state === "ended";
  const now = useRef(status);
  now.current = status;

  // At the end, the next episode in a moment, as in the player.
  useEffect(() => setCountdown(ended && status?.next ? NEXT_COUNTDOWN : null), [ended, status?.next]);
  const playNext = () => {
    if (!status?.next) return;
    setCountdown(null);
    api.castStart(status.deviceId, status.itemId, status.next, null).catch((reason) => setError(errorText(reason)));
  };
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      playNext();
      return;
    }
    const timer = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  /** Several presses in a row add up, though the TV hasn't said where it is since the first. */
  const asked = useRef({ to: 0, at: -Infinity });
  const seekBy = useCallback((by: number) => {
    const was = now.current;
    if (!was) return;
    const from = performance.now() - asked.current.at < ASKED_MS ? asked.current.to : was.time;
    const to = Math.max(0, was.duration > 0 ? Math.min(was.duration, from + by) : from + by);
    asked.current = { to, at: performance.now() };
    control("seek", to);
  }, []);
  const toggle = () => {
    if (!status || status.state === "connecting" || ended) return;
    control(status.state === "paused" ? "play" : "pause");
  };
  const askVolume = (percent: number) => {
    setVolume(percent);
    control("volume", percent / 100);
  };
  /** Ends it, where it got to kept. */
  const stop = async () => {
    await casting.saveNow();
    await api.castStop().catch(() => {});
  };
  // Back on this computer, from where it got to (films and series; videos start over).
  const watchHere = async () => {
    if (!status) return;
    await stop();
    void navigate({ to: "/watch/$id", params: { id: String(status.itemId) }, search: status.partId ? { part: status.partId } : {}, replace: true });
  };

  return {
    status,
    item: status ? item : undefined,
    live,
    ended,
    waiting: status?.state === "connecting" || status?.state === "buffering",
    said: status
      ? {
          connecting: `Connecting to ${status.device}…`,
          buffering: status.converting ? "Converting for the Chromecast…" : "Loading…",
          playing: null,
          paused: "Paused",
          ended: "Finished",
          stopped: "Casting stopped",
          error: status.message ?? "The Chromecast stopped.",
        }[status.state]
      : null,
    error,
    /** The TV's, in percent: what was just asked for, until `releaseVolume`. */
    volume: volume ?? Math.round((status?.volume ?? 0) * 100),
    askVolume,
    releaseVolume: () => setVolume(null),
    mute: () => control("mute", status?.muted ? 0 : 1),
    seek: (seconds: number) => control("seek", seconds),
    seekBy,
    toggle,
    countdown,
    cancelNext: () => setCountdown(null),
    playNext,
    stop,
    watchHere,
  };
}
