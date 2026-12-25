import { useEffect, type RefObject } from "react";
import { usePreferences } from "../preferences";
import { pulse } from "./pulse";

/**
 * A cover beating with the music (D-383): `--beat` (0 to 1) on the element, set every frame from the
 * music's pulse (D-382), for its styles to swell it by (`[data-beat]`). Nothing when Settings › Sound
 * turns it off, the song has no analysis, the music is paused or motion is off.
 */
export function useBeat(ref: RefObject<HTMLElement | null>, on = true) {
  const { preferences } = usePreferences();
  const wanted = on && preferences.coverBeat;
  useEffect(() => {
    const el = ref.current;
    if (!wanted || !el) return;
    // An attribute React leaves alone: a class would go whenever the element's className is set again.
    el.dataset.beat = "";
    const stop = pulse.subscribe((frame) => {
      el.style.setProperty("--beat", frame.beat.toFixed(3));
    });
    return () => {
      stop();
      delete el.dataset.beat;
      el.style.removeProperty("--beat");
    };
  }, [ref, wanted]);
}
