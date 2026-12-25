import type { Cell } from "./glyphs";
import { around, hash, light, mix3, turned, type Vec3 } from "./math";
import { Swarm, type PieceList } from "./pieces";
import type { Pose } from "./things";

/**
 * Figures, bars and calendars made of little cubes in the room (D-390): each on its place of the page,
 * coming together as it comes into view and into the next one when it changes.
 */
export interface BlocksSpec {
  /** Changes when the drawing does. */
  id: string;
  cells: readonly Cell[];
  /** How many cubes its place holds, across and down. */
  across: number;
  down: number;
  /** "#rrggbb"; without it, the room's own light, `pale` of the way to white. */
  color?: string;
  pale?: number;
  glow?: number;
  /** Laid back, in radians, so what stands on it is seen from above. */
  tilt?: number;
  /** Turns slowly from side to side this far, in radians: something with a depth to show. */
  swing?: number;
  /** One column after another, from the left; or all at once. */
  come?: "wave" | "together";
  size?: number;
  round?: number;
  deep?: number;
  /** Turns once around as what it's in is chosen: a medal. */
  coin?: boolean;
  /** Each cube stays itself as the drawing changes: what follows something live. */
  live?: boolean;
}

const WHITE: Vec3 = [0.92, 0.94, 1];

export class Blocks {
  private readonly swarm = new Swarm({ stiffness: 150, damping: 17 });
  private id = "";

  step(spec: BlocksSpec, dt: number, calm: boolean) {
    if (spec.id !== this.id) {
      const first = !this.id;
      this.id = spec.id;
      this.swarm.shape(spec.cells, {
        at: calm ? "now" : undefined,
        order: first || spec.live || spec.come === "wave" ? "same" : "mixed",
        burst: first || spec.live ? 0 : 7,
        late: (cell) => (spec.live && !first ? 0 : first && spec.come === "wave" ? 0.05 + 0.5 * (cell.x / spec.across + 0.5) + 0.05 * hash(cell.x * 3.1 + cell.y) : 0.1 * hash(cell.x * 1.7 + cell.y * 5.3)),
        from: (i) => {
          const cell = spec.cells[i % Math.max(1, spec.cells.length)];
          return [cell.x + (hash(i) - 0.5) * 2, cell.y - 3 - 2 * hash(i + 0.3), -7 - 5 * hash(i + 0.6)];
        },
      });
    }
    this.swarm.step(dt);
  }

  write(list: PieceList, spec: BlocksSpec, pose: Pose, now: number, tint: Vec3, calm: boolean) {
    const cell = Math.min(pose.w / Math.max(1, spec.across), pose.h / Math.max(1, spec.down)) * pose.scale;
    if (cell < 0.4) return;
    const color = spec.color ? light(spec.color) : mix3(tint, WHITE, spec.pale ?? 0.55);
    // A wide one (a year of days) turns less: its ends would come out of its glass.
    const sway = calm ? (spec.swing ?? 0) * 0.7 : spec.swing ? Math.sin(now * 0.55) * spec.swing : Math.sin(now * 0.45 + pose.x * 0.002) * 0.035 * Math.min(1, 20 / spec.across);
    const q = turned(around(1, 0, 0, (spec.tilt ?? 0.1) + (calm ? 0 : Math.sin(now * 0.37) * 0.012)), around(0, 1, 0, sway + pose.ry));
    const dim = pose.dim;
    this.swarm.write(list, [pose.x, pose.y, pose.z], q, cell, [color[0] * dim, color[1] * dim, color[2] * dim], { glow: (spec.glow ?? 0.12) * dim, alpha: pose.alpha, size: spec.size ?? 0.46, round: spec.round ?? 0.2, deep: spec.deep ?? 1 });
  }
}
