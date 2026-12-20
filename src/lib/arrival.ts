import { useEffect, useState } from "react";
import { cameBackFromItem } from "./returning";

/** How many of each named part are on screen, and when the last one went away. */
const shown = new Map<string, number>();
const gone = new Map<string, number>();

/**
 * Whether a part of a page is arriving, or only being redrawn in place (D-045). Changing category
 * or Music tab rebuilds the view, but Library's header, its buttons and a title that stays the
 * same come back at once in the same place: they should hold still, and only animate when they
 * really arrive (coming from Home or Arcade, or a title that changed), as Arcade's page does.
 * The new view draws while the old one is still there, so a part still on screen (or gone a
 * moment ago) is a redraw.
 */
export function useArrival(name: string): boolean {
  // Back to a library page from an item (D-379), it's there at once: nothing of it arrives.
  const [arriving] = useState(() => (shown.get(name) ?? 0) === 0 && performance.now() - (gone.get(name) ?? -Infinity) > 400 && !cameBackFromItem());
  useEffect(() => {
    shown.set(name, (shown.get(name) ?? 0) + 1);
    return () => {
      shown.set(name, Math.max(0, (shown.get(name) ?? 1) - 1));
      gone.set(name, performance.now());
    };
  }, [name]);
  return arriving;
}

/**
 * A cover pointed at, pressed or focused while its view is still coming in stops coming in at once
 * (D-296), and so does the view's own fade-up around it (the styles, motion.css): it's shown in its
 * place, and its lift and ring are drawn as anywhere, never inside a cover or a view still rising and
 * fading in. Drawn there, the window's refresh was worked out from where the cover rests, not from
 * where its lifted ring was: the ring could show cut, and strips of it stayed above and beside the
 * cover once it went. The mark stays while the view lasts, so a cover left again doesn't start
 * coming in anew. `items` names the covers that come in (each view's own).
 */
export function settling(items: string) {
  const settle = (event: { target: EventTarget | null }) => {
    const item = event.target instanceof Element ? event.target.closest<HTMLElement>(items) : null;
    if (item && item.dataset.arrived === undefined) item.dataset.arrived = "";
  };
  return { onMouseOver: settle, onMouseOut: settle, onPointerDown: settle, onFocus: settle };
}
