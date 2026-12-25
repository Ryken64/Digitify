import type { IconName } from "./glyphs";
import { around, light, turned, type Quat, type Vec3 } from "./math";

/**
 * Big Picture's sections (D-390): the glass cube has one on each side, with its own colour, and what
 * they hold takes that light. The four around it turn left and right; Profile is on top, Options below.
 */

export type Face = "home" | "library" | "music" | "arcade" | "profile" | "options";
export type Section = Face | "search";
export type Turn = "left" | "right" | "up" | "down";

export const SECTIONS: Record<Section, { name: string; color: string; icon: IconName }> = {
  home: { name: "Home", color: "#6f62ff", icon: "home" },
  library: { name: "Library", color: "#2f8dff", icon: "library" },
  music: { name: "Music", color: "#ff4c97", icon: "music" },
  arcade: { name: "Arcade", color: "#ff8a1c", icon: "arcade" },
  profile: { name: "Profile", color: "#ffc61a", icon: "profile" },
  options: { name: "Options", color: "#53df36", icon: "options" },
  search: { name: "Search", color: "#14d6cf", icon: "search" },
};

/** Around the cube, to the right. */
const RING: Face[] = ["home", "library", "music", "arcade"];

/** Each side of the cube, in its own directions: right, left, top, bottom, front and back. */
const SIDES: Face[] = ["library", "arcade", "profile", "options", "home", "music"];
export const faceLights = () => new Float32Array(SIDES.flatMap((face) => light(SECTIONS[face].color)));

/** What's that way from a side; for the top and the bottom it depends on the side it was reached from. */
export function toward(face: Face, turn: Turn, from: Face): Face {
  const at = RING.indexOf(face);
  if (at >= 0) {
    if (turn === "right") return RING[(at + 1) % 4];
    if (turn === "left") return RING[(at + 3) % 4];
    return turn === "up" ? "profile" : "options";
  }
  const near = RING.indexOf(from);
  if (turn === "right") return RING[(near + 1) % 4];
  if (turn === "left") return RING[(near + 3) % 4];
  // Back the way it came, or on over the top to the other side.
  if (face === "profile") return turn === "down" ? RING[near] : RING[(near + 2) % 4];
  return turn === "up" ? RING[near] : RING[(near + 2) % 4];
}

/** How the cube is held to show a side, the right way up. */
export function held(face: Face, from: Face): Quat {
  const at = RING.indexOf(face);
  if (at >= 0) return around(0, 1, 0, (-at * Math.PI) / 2);
  const ring = around(0, 1, 0, (-RING.indexOf(from) * Math.PI) / 2);
  return turned(around(1, 0, 0, face === "profile" ? Math.PI / 2 : -Math.PI / 2), ring);
}

export const lightOf = (section: Section): Vec3 => light(SECTIONS[section].color);

/** A cover's colour as a light for the room: as lively as the sections' own, however dark or pale the cover. Nothing for a grey one. */
export function glowing(color: string | null | undefined): string | null {
  const match = color ? /^#?([0-9a-f]{6})$/i.exec(color.trim()) : null;
  if (!match) return null;
  const n = parseInt(match[1], 16);
  const [r, g, b] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const chroma = most - least;
  if (chroma < 0.05) return null;
  const hue = most === r ? ((g - b) / chroma + 6) % 6 : most === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const l = Math.min(0.64, Math.max(0.56, (most + least) / 2));
  const s = Math.max(0.66, chroma / (1 - Math.abs(most + least - 1) || 1));
  const c = (1 - Math.abs(2 * l - 1)) * Math.min(0.92, s);
  const x = c * (1 - Math.abs((hue % 2) - 1));
  const m = l - c / 2;
  const [p, q, t] = hue < 1 ? [c, x, 0] : hue < 2 ? [x, c, 0] : hue < 3 ? [0, c, x] : hue < 4 ? [0, x, c] : hue < 5 ? [x, 0, c] : [c, 0, x];
  return `#${[p, q, t].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("")}`;
}
