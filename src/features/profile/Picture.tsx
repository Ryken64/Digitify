import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { UserRound } from "lucide-react";
import { profileBannerVideoUrl, type Profile, type ProfileView } from "../../lib/api";
import { motionAllowed } from "../reader/chrome";
import { initials } from "./data";

/**
 * The profile's pictures (D-149, D-150): kept whole, each framed by its view (how much it's zoomed
 * in, and which point of it is in the middle). The picture has a frame: a circle, a rounded square
 * or a hexagon, with a rainbow, accent, gold or no ring.
 */

export const DEFAULT_VIEW: ProfileView = { zoom: 1, x: 50, y: 50 };

/** A picture covering its frame as its view says. */
export function viewStyle(view: ProfileView | undefined): CSSProperties {
  const v = view ?? DEFAULT_VIEW;
  return { objectFit: "cover", objectPosition: `${v.x}% ${v.y}%`, transform: v.zoom !== 1 ? `scale(${v.zoom})` : undefined, transformOrigin: `${v.x}% ${v.y}%` };
}

/** The picture in its frame, the initials without one; `ring` draws the frame's ring around it. */
function Avatar({
  picture,
  name,
  size,
  ring = false,
  view,
  shape = "circle",
  ringStyle = "rainbow",
}: {
  picture: string | null;
  name: string;
  size: number;
  ring?: boolean;
  view?: ProfileView;
  shape?: string;
  ringStyle?: string;
}) {
  return (
    <span className={`profile-avatar${ring && ringStyle !== "none" ? " ring" : ""}`} data-shape={shape} data-ring={ringStyle} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      <span className="profile-avatar-face">{picture ? <img src={picture} alt="" style={viewStyle(view)} draggable={false} /> : <span className="profile-avatar-initials">{initials(name) || <UserRound size={size * 0.5} />}</span>}</span>
    </span>
  );
}

/** The profile's own picture, framed as chosen. */
export function ProfileAvatar({ profile, size, ring = false }: { profile: Profile | undefined; size: number; ring?: boolean }) {
  return <Avatar picture={profile?.avatar ?? null} name={profile?.name || "My Digitify"} size={size} ring={ring} view={profile?.avatarView} shape={profile?.shape} ringStyle={profile?.ring} />;
}

/** The banner, as its view says (the accent's colours without one); it drifts slowly. A video (D-354)
 *  plays silently over and over, its first frame while it loads, and only that without motion. */
export function ProfileBanner({ profile }: { profile: Profile | undefined }) {
  if (profile?.bannerVideo && motionAllowed()) {
    return (
      <span className="profile-banner-drift profile-banner-video">
        <video src={profileBannerVideoUrl(profile.bannerVideo)} poster={profile.banner ?? undefined} style={viewStyle(profile.bannerView)} autoPlay muted loop playsInline disablePictureInPicture aria-hidden />
      </span>
    );
  }
  return profile?.banner ? (
    <span className="profile-banner-drift">
      <img src={profile.banner} alt="" style={viewStyle(profile.bannerView)} draggable={false} />
    </span>
  ) : (
    <span className="profile-banner-default" />
  );
}

/** How wide the profile's banner is on its page (D-366): measured there when the page is open behind
 *  (Edit profile opens over it), else as wide as the window would make it. Its height is 340. */
export function bannerWidth(): number {
  const banner = document.querySelector(".profile-page .profile-banner");
  const width = banner?.getBoundingClientRect().width ?? 0;
  return width > 200 ? width : Math.max(900, window.innerWidth - 300);
}

/**
 * The top of the profile as its page shows it, made small (D-366): the banner as wide and as tall as
 * there, fading into the panel, with the picture and the name over its bottom. Edit profile's preview.
 */
export function BannerPreview({ profile, style }: { profile: Profile | undefined; style?: CSSProperties }) {
  const box = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(0);
  const [wide] = useState(bannerWidth);
  const tall = 420;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setScale(el.clientWidth / wide));
    observer.observe(el);
    return () => observer.disconnect();
  }, [wide]);
  return (
    <span ref={box} className="profile-banner-preview" style={{ ...style, aspectRatio: `${wide} / ${tall}` }} aria-hidden>
      {scale > 0 && (
        <span className="profile-banner-preview-page" style={{ width: wide, height: tall, zoom: scale }}>
          <span className="profile-banner">
            <ProfileBanner profile={profile} />
          </span>
          <span className="profile-hero-body">
            <ProfileAvatar profile={profile} size={152} ring />
            <span className="profile-identity">
              <span className="display profile-banner-preview-name">{profile?.name || "My Digitify"}</span>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * Moving a picture in its frame (D-150): drag it to put another part in the middle, the slider (or
 * the wheel) to zoom in. Gives the view as it changes.
 */
export function PictureAdjuster({
  picture,
  view,
  onChange,
  kind,
  shape,
  overlay,
  aspect,
  round,
  contain = false,
  hint,
}: {
  picture: string;
  view: ProfileView;
  onChange: (view: ProfileView) => void;
  /** A tile is a Home Shortcut's screen (D-184), its own shape; a cover, an item's or a game's box (`aspect`). */
  kind: "avatar" | "banner" | "tile" | "cover";
  shape?: string;
  /** What's drawn over the picture where it's used (a shortcut's covers), not in the way of dragging. */
  overlay?: ReactNode;
  /** A cover's shape (width ÷ height), and whether it's a round CD. */
  aspect?: number;
  round?: boolean;
  /** The whole picture in the frame, not covering it (Digitify's background's Fit, D-212). */
  contain?: boolean;
  hint?: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<{ x: number; y: number; view: ProfileView } | null>(null);
  const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging || !frame.current) return;
    const box = frame.current.getBoundingClientRect();
    // A whole picture (Fit, D-212) follows the pointer across the room around it.
    const img = frame.current.querySelector("img");
    if (contain && img?.naturalWidth && img.naturalHeight) {
      const fit = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
      const roomX = box.width - img.naturalWidth * fit;
      const roomY = box.height - img.naturalHeight * fit;
      // Along a side with no room (the picture fills it, zoomed in or not), as a covering one moves.
      const along = (moved: number, room: number, size: number, from: number) => (room > 1 ? from + (moved / room) * 100 : from - (moved / size) * (100 / dragging.view.zoom));
      const x = along(event.clientX - dragging.x, roomX, box.width, dragging.view.x);
      const y = along(event.clientY - dragging.y, roomY, box.height, dragging.view.y);
      onChange({ ...dragging.view, x: clamp(x, 0, 100), y: clamp(y, 0, 100) });
      return;
    }
    // Dragging right brings the left of the picture into view: the middle moves left.
    const dx = ((event.clientX - dragging.x) / box.width) * (100 / dragging.view.zoom);
    const dy = ((event.clientY - dragging.y) / box.height) * (100 / dragging.view.zoom);
    onChange({ ...dragging.view, x: clamp(dragging.view.x - dx, 0, 100), y: clamp(dragging.view.y - dy, 0, 100) });
  };
  return (
    <div className="picture-adjuster">
      <div
        ref={frame}
        // A shortcut's frame isn't called "tile": that's every card's class, whose padding and hover
        // lift it took, leaving the picture inset with a gap around it (D-377).
        className={`picture-adjuster-frame ${kind === "tile" ? "shortcut-frame" : kind}${round ? " round" : ""}`}
        data-shape={kind === "avatar" ? shape : undefined}
        style={kind === "cover" && aspect ? ({ aspectRatio: String(aspect), width: aspect >= 1 ? "min(100%, 560px)" : `${Math.round(400 * aspect)}px` } as CSSProperties) : kind === "banner" && aspect ? { aspectRatio: String(aspect) } : undefined}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging({ x: event.clientX, y: event.clientY, view });
        }}
        onPointerMove={move}
        onPointerUp={() => setDragging(null)}
        onPointerCancel={() => setDragging(null)}
        onWheel={(event) => onChange({ ...view, zoom: clamp(Math.round((view.zoom - event.deltaY / 600) * 100) / 100, 1, 4) })}
      >
        <img src={picture} alt="" style={contain ? { ...viewStyle(view), objectFit: "contain" } : viewStyle(view)} draggable={false} />
        {overlay}
      </div>
      <label className="picture-adjuster-zoom">
        <span>Zoom</span>
        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={view.zoom}
          aria-label="Zoom"
          style={{ "--fill": `${((view.zoom - 1) / 3) * 100}%` } as CSSProperties}
          onChange={(event) => onChange({ ...view, zoom: Number(event.target.value) })}
        />
      </label>
      <p className="hint">{hint ?? "Drag the picture to choose what's in the middle; zoom in with the slider or the mouse wheel."}</p>
    </div>
  );
}
