import { useEffect, useState, type CSSProperties } from "react";
import { RotateCcw } from "lucide-react";
import { pictureUrl } from "../lib/api";
import { usePreferences, type WallpaperView } from "../lib/preferences";
import { Dialog } from "./common";
import { PictureAdjuster, viewStyle } from "../features/profile/Picture";

export const DEFAULT_WALLPAPER_VIEW: WallpaperView = { fit: "fill", zoom: 1, x: 50, y: 50 };

/** Digitify's background as its view says (D-212): covering the window, or the whole photo in it. */
export function wallpaperStyle(view: WallpaperView): CSSProperties {
  const style = viewStyle(view);
  return view.fit === "fit" ? { ...style, objectFit: "contain" } : style;
}

/**
 * Adjusting Digitify's background (D-212), as a cover is adjusted (D-184): in a frame of the
 * window's shape, the photo dragged to choose its middle and zoomed with the slider or the wheel;
 * Fill covers the window, Fit shows the whole photo. Reset brings it back as it comes.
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
        <PictureAdjuster
          picture={pictureUrl(id)}
          view={current}
          onChange={(view) => setCurrent({ ...current, ...view })}
          kind="cover"
          aspect={aspect}
          contain={current.fit === "fit"}
          overlay={<span className="wallpaper-adjust-fade" aria-hidden />}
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
