import { useEffect, useRef, useState } from "react";
import { api, previewUrl } from "../lib/api";

/** Each video's clip once asked for: the address to play it from, or null when it has none. */
const clips = new Map<number, Promise<string | null>>();

/** The preview playing now, to quiet when another starts: one plays at a time. */
let playingNow: (() => void) | null = null;

export function clipOf(id: number): Promise<string | null> {
  let clip = clips.get(id);
  if (!clip) {
    clip = api.videoPreview(id).then(
      (key) => (key ? previewUrl(id, key) : null),
      () => null,
    );
    clips.set(id, clip);
  }
  return clip;
}

/**
 * A video's hover preview (D-179), as on video sites: while its cover is hovered for a moment, a short
 * silent clip plays over it. The clip is made by the core the first time (the cover shows meanwhile)
 * and kept, so later hovers play at once. Only for Videos with their file here, and never in
 * performance mode. Big Picture plays it on the video's own object, once chosen (D-390).
 *
 * It listens to the link or button the cover is in (or the cover's box, on an item's page), so it
 * drops into any cover without the cover having to pass anything down.
 */
export function CoverPreview({ item, delay = 400 }: { item: { id: number; category?: string | null; online?: boolean | unknown }; delay?: number }) {
  const wanted = item.category === "videos" && !(item.online === true) && item.id > 0;
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const id = item.id;

  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!wanted || !box) return;
    const host = (box.closest("a, button") as HTMLElement | null) ?? box;
    let on = false;
    let timer = 0;
    const update = (hovered: boolean) => {
      const want = hovered && document.documentElement.dataset.perf !== "light";
      if (want === on) return;
      on = want;
      window.clearTimeout(timer);
      if (on) {
        if (playingNow && playingNow !== quiet) playingNow();
        playingNow = quiet;
        timer = window.setTimeout(() => {
          void clipOf(id).then((url) => {
            if (on && url) setSrc(url);
          });
        }, delay);
      } else {
        if (playingNow === quiet) playingNow = null;
        setSrc(null);
        setPlaying(false);
      }
    };
    const enter = () => update(true);
    const quiet = () => update(false);
    host.addEventListener("mouseenter", enter);
    host.addEventListener("mouseleave", quiet);
    // Already under the mouse when it appears (a page drawn again).
    if (host.matches(":hover")) enter();
    return () => {
      window.clearTimeout(timer);
      if (playingNow === quiet) playingNow = null;
      host.removeEventListener("mouseenter", enter);
      host.removeEventListener("mouseleave", quiet);
    };
  }, [wanted, id, delay]);

  if (!wanted) return null;
  return (
    <span className="cover-preview" ref={ref} aria-hidden>
      {src && (
        <video
          src={src}
          className={playing ? "on" : undefined}
          muted
          autoPlay
          loop
          playsInline
          disablePictureInPicture
          onPlaying={() => setPlaying(true)}
          onError={() => {
            // A clip this computer can't play: the cover stays, and it isn't tried again.
            clips.set(id, Promise.resolve(null));
            setSrc(null);
          }}
        />
      )}
    </span>
  );
}
