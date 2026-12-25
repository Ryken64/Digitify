import { bigPictureActive, useBigPicture } from "../../lib/bigpicture";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

const appWindow = getCurrentWindow();

/** Whether animations may play: the app's motion setting, or the system's when it follows it. */
export function motionAllowed(): boolean {
  // Light mode (slower computers) plays no animations either.
  if (document.documentElement.dataset.perf === "light") return false;
  const choice = document.documentElement.dataset.motion;
  if (choice === "reduced" || choice === "off") return false;
  return choice === "full" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Full screen for a reader. Leaving the reader leaves full screen too. In Big Picture the whole app is
 * full screen, whatever's open in it: nothing here turns that on or off, and going back only goes back (D-395).
 */
export function useFullscreen() {
  const [fullscreen, setFullscreen] = useState(false);
  const bigPicture = useBigPicture();
  const toggle = useCallback(async () => {
    if (bigPictureActive()) return;
    const next = !(await appWindow.isFullscreen());
    await appWindow.setFullscreen(next);
    setFullscreen(next);
  }, []);
  // Already full screen when it opens: its bars float from the start (D-288).
  useEffect(() => {
    void appWindow.isFullscreen().then(setFullscreen).catch(() => {});
  }, []);
  useEffect(
    () => () => {
      void appWindow.isFullscreen().then((on) => {
        // In Big Picture the whole app stays full screen.
        if (on && !bigPictureActive()) void appWindow.setFullscreen(false);
      });
    },
    [],
  );
  return [fullscreen && !bigPicture, toggle] as const;
}

/** How soon the controls go once nothing is used: the mouse, the keys, the controller (D-402). */
export const HIDE_MS = 1400;
/** With the mouse resting on them, or the controller's selection there: about to use one, or done with them. */
export const REST_MS = 2600;

type Moved = Pick<MouseEvent, "clientX" | "clientY" | "screenX" | "screenY" | "isTrusted">;

/**
 * Reader controls that hide while reading and come back when the pointer moves. Resting on them keeps
 * them a little longer, not for good (D-402).
 */
export function useAutoHide() {
  const [shown, setShown] = useState(true);
  const hideTimer = useRef(0);
  const over = useRef(false);
  const last = useRef("");
  const poke = useCallback((event?: Moved) => {
    if (event) {
      // The browser tells of the mouse too when something moves away under it, at rest: that isn't using it.
      const at = event.isTrusted ? `${event.screenX},${event.screenY}` : `at ${event.clientX},${event.clientY}`;
      if (at === last.current) return;
      last.current = at;
    }
    setShown(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShown(false), over.current ? REST_MS : HIDE_MS);
  }, []);
  /** Away now: they were put away, or left alone long enough. */
  const hide = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    setShown(false);
  }, []);
  useEffect(() => {
    poke();
    return () => window.clearTimeout(hideTimer.current);
  }, [poke]);
  const barProps = {
    onMouseEnter: (event: Moved) => {
      over.current = true;
      poke(event);
    },
    onMouseLeave: (event: Moved) => {
      over.current = false;
      poke(event);
    },
  };
  return { shown, setShown, poke, hide, barProps };
}
