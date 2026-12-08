import { useEffect, useState, type CSSProperties } from "react";
import { RotateCcw } from "lucide-react";
import { pictureUrl } from "../lib/api";
import { usePreferences, type WallpaperEffect, type WallpaperView } from "../lib/preferences";
import { Dialog } from "./common";
import { PictureAdjuster, viewStyle } from "../features/profile/Picture";

const DEFAULT_WALLPAPER_VIEW: WallpaperView = { fit: "fill", zoom: 1, x: 50, y: 50, effect: "fade" };

/** What can go over the photo (D-260), with what each does for the button's tip. */
const EFFECTS: [WallpaperEffect, string, string][] = [
  ["fade", "Fade", "Darkens into the page's color toward the bottom"],
  ["dim", "Dim", "Darkens it evenly"],
  ["blur", "Blur", "Softens it, a little darker"],
  ["vignette", "Vignette", "Darkens its edges, the middle clear"],
  ["none", "None", "The photo as it is"],
];

/** Digitify's background as its view says (D-212): covering the window, or the whole photo in it. */
export function wallpaperStyle(view: WallpaperView): CSSProperties {
  const style = viewStyle(view);
  return view.fit === "fit" ? { ...style, objectFit: "contain" } : style;
}

/**
 * Adjusting Digitify's background (D-212), as a cover is adjusted (D-184): in a frame of the
 * window's shape, the photo dragged to choose its middle and zoomed with the slider or the wheel;
 * Fill covers the window, Fit shows the whole photo. Over it, so text reads well: Fade, Dim, Blur,
 * Vignette or None (D-260; Fade or none since D-258). Reset brings it back as it comes.
 */
export function WallpaperAdjustDialog({ onClose }: { onClose: () => void }) {
  const { preferences, update } = usePreferences();
  const [current, setCurrent] = useState<WallpaperView>(preferences.wallpaperView);
  const [aspect, setAspect] = useState(() => window.innerWidth / Math.max(1, window.innerHeight));
  useEffect(() => {
    const resize = () => setAspect(window.innerWidth / Math.max(1, window.innerHeight));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const id = preferences.homeWallpaper;
  const effect = current.effect ?? "fade";
  if (id == null) return null;
  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Adjust background"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setCurrent(DEFAULT_WALLPAPER_VIEW)}>
            <RotateCcw size={15} /> Reset
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              update({ wallpaperView: current });
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="wallpaper-adjust">
        <div className="wallpaper-adjust-options">
          <div className="segmented" role="group" aria-label="How the background fills the window">
            {(
              [
                ["fill", "Fill"],
                ["fit", "Fit"],
              ] as const
            ).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={current.fit === value} onClick={() => setCurrent({ ...current, fit: value })}>
                {label}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="What's over the background">
            {EFFECTS.map(([value, label, tip]) => (
              <button key={value} type="button" title={tip} aria-pressed={effect === value} onClick={() => setCurrent({ ...current, effect: value })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <PictureAdjuster
          picture={pictureUrl(id)}
          view={current}
          onChange={(view) => setCurrent({ ...current, ...view })}
          kind="cover"
          aspect={aspect}
          contain={current.fit === "fit"}
          overlay={<span className="wallpaper-effect" data-effect={effect} aria-hidden />}
          hint={
            current.fit === "fill"
              ? "Fill covers the window: drag the photo to choose what's in the middle; zoom in with the slider or the mouse wheel."
              : "Fit shows the whole photo: drag it to move it in the window; zoom in with the slider or the mouse wheel."
          }
        />
      </div>
    </Dialog>
  );
}
