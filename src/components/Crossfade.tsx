import type { CSSProperties, ReactNode } from "react";
import type { Track } from "../lib/api";
import type { Mixing } from "../lib/music/MusicProvider";
import { Cover } from "./common";

/**
 * The players' crossfade transition (D-273). While two songs sound together, the ending one's
 * cover and name lie over the next one's and dissolve into them over exactly the crossfade's
 * seconds, and a crossfader slides from one to the other.
 */

/** The mixing's length, for the CSS animations. */
export const mixStyle = (mixing: Mixing): CSSProperties => ({ "--mix": `${mixing.seconds}s` }) as CSSProperties;

/** The ending song's cover over the next one's, fading away. */
export function MixCover({ mixing, size }: { mixing: Mixing; size?: "cover" }) {
  const from = mixing.from;
  return (
    <span key={mixing.key} className="mix-out mix-cover" style={mixStyle(mixing)} aria-hidden>
      <Cover item={{ title: from.title, coverKey: from.coverKey, coverView: from.coverView, handler: "audio" }} size={size} iconOnly={!size} />
    </span>
  );
}

/** The ending song's name over the next one's, fading away (the next one's rises under it). */
export function MixText({ mixing, children, className }: { mixing: Mixing; children: ReactNode; className?: string }) {
  return (
    <span key={mixing.key} className={`mix-out mix-text${className ? ` ${className}` : ""}`} style={mixStyle(mixing)} aria-hidden>
      {children}
    </span>
  );
}

/** A thin line along the bottom of the bar's player, filling over the crossfade. */
export function MixLine({ mixing }: { mixing: Mixing }) {
  return <span key={mixing.key} className="mix-line" style={mixStyle(mixing)} aria-hidden />;
}

/** A DJ's crossfader: the ending song on the left, the next on the right, the knob sliding across. */
export function Crossfader({ mixing, to }: { mixing: Mixing; to: Track | null }) {
  return (
    <div key={mixing.key} className="crossfader" style={mixStyle(mixing)} role="status">
      <span className="crossfader-side from">{mixing.from.title}</span>
      <span className="crossfader-track" aria-hidden>
        <span className="crossfader-fill" />
        <span className="crossfader-knob" />
      </span>
      <span className="crossfader-side to">{to ? `Mixing into ${to.title}` : "Mixing into the next song"}</span>
    </div>
  );
}
