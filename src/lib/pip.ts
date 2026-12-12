import type { WatchTarget } from "./api";
import { createStore, useStore } from "./store";

/**
 * A video playing in the corner while you browse (D-053). The player hands its running mpv
 * session over instead of closing it, and takes it back when the corner video is made big again.
 */
interface PipSession {
  target: WatchTarget;
  /** Where playback was when it moved to the corner (or back). */
  time: number;
  duration: number;
  paused: boolean;
  /** mpv's volume as last reported (D-185): mpv doesn't report it again when the player takes the
   *  session back, so it's handed over with it. */
  volume?: number;
  /** Whether it's silenced, for the same reason (D-289). */
  muted?: boolean;
}

export const pip = createStore<PipSession | null>(null);

export function usePip(): PipSession | null {
  return useStore(pip);
}
