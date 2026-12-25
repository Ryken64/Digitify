import type { Cell } from "./glyphs";
import { approach, around, clamp, easeInOut, hash, light, mix, mix3, smooth, spun, turned, type Quat, type Vec3 } from "./math";

/**
 * The little cubes Big Picture's pictures are made of (D-390): swarms that gather into an icon or a
 * word and into the next one, and flights that carry them across the room.
 */

const FLOATS = 16;
const ZERO: Vec3 = [0, 0, 0];

/** The cubes to draw this frame, as the shader takes them. */
export class PieceList {
  data = new Float32Array(FLOATS * 512);
  count = 0;

  add(x: number, y: number, z: number, half: number, q: Quat, color: Vec3, glow: number, tile: number, alpha: number, deep = 1, round = 0.18) {
    if (alpha <= 0.004 || half <= 0.02) return;
    if ((this.count + 1) * FLOATS > this.data.length) {
      const more = new Float32Array(this.data.length * 2);
      more.set(this.data);
      this.data = more;
    }
    const d = this.data;
    let i = this.count++ * FLOATS;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = half;
    d[i++] = q[0];
    d[i++] = q[1];
    d[i++] = q[2];
    d[i++] = q[3];
    d[i++] = color[0];
    d[i++] = color[1];
    d[i++] = color[2];
    d[i++] = glow;
    d[i++] = tile;
    d[i++] = alpha;
    d[i++] = deep;
    d[i] = round;
  }
  clear() {
    this.count = 0;
  }
}

interface Piece {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  tx: number;
  ty: number;
  tz: number;
  /** Seconds before it leaves for its new place. */
  wait: number;
  shown: number;
  wanted: number;
  spin: number;
  spinning: number;
  axis: Vec3;
  tile: number;
  shade: number;
  /** Its own look, on its way to the one its place asks for. */
  color: Vec3 | null;
  /** How much of its own colour it has, 0 to 1: with none, it wears a cover. */
  dye: number;
  own: Vec3 | null;
  bright: number;
  glow: number;
  wantGlow: number;
  tall: number;
  wantTall: number;
  size: number;
}

/** Pieces that make a shape together, in the shape's own cubes; each on a spring to its place. */
export class Swarm {
  readonly pieces: Piece[] = [];
  private stiffness: number;
  private damping: number;
  /** How soon they take their colours (e-folds a second). */
  dyeing = 7;
  /** Only once they're this near their places, in cubes. */
  dyedNear = Infinity;
  /** How hard they're pulled to their places from now on. */
  pull(stiffness: number, damping: number) {
    this.stiffness = stiffness;
    this.damping = damping;
  }
  constructor(options: { stiffness?: number; damping?: number } = {}) {
    this.stiffness = options.stiffness ?? 130;
    this.damping = options.damping ?? 15;
  }

  /**
   * Takes a new shape: each piece goes to a place of it, those missing come from `from` (the middle by
   * default) and those left over fade. `burst` throws them apart first; `push`, the way they're thrown.
   */
  shape(cells: readonly Cell[], options: { burst?: number; push?: Vec3; stagger?: number; order?: "mixed" | "same"; at?: "now"; from?: (i: number) => Vec3; late?: (cell: Cell) => number } = {}) {
    const { burst = 0, push = [0, 0, 0], stagger = 0.12 } = options;
    const places = cells.map((cell, i) => ({ cell, i }));
    if (options.order !== "same") places.sort((a, b) => hash(a.i * 3.7 + cells.length) - hash(b.i * 3.7 + cells.length));
    while (this.pieces.length < places.length) {
      const i = this.pieces.length;
      const from = options.from?.(i) ?? [(hash(i) - 0.5) * 3, (hash(i + 0.5) - 0.5) * 3, (hash(i + 0.25) - 0.5) * 3];
      const axis: Vec3 = [hash(i * 1.3) - 0.5, hash(i * 2.1) - 0.5, hash(i * 3.3) - 0.5];
      const l = Math.hypot(...axis) || 1;
      this.pieces.push({
        x: from[0],
        y: from[1],
        z: from[2],
        vx: 0,
        vy: 0,
        vz: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        wait: 0,
        shown: 0,
        wanted: 0,
        spin: 0,
        spinning: 0,
        axis: [axis[0] / l, axis[1] / l, axis[2] / l],
        tile: i % 64,
        shade: 0.82 + 0.36 * hash(i * 7.7),
        color: null,
        dye: 0,
        own: null,
        bright: 1,
        glow: 0,
        wantGlow: 0,
        tall: 1,
        wantTall: 1,
        size: 0,
      });
    }
    this.pieces.forEach((piece, i) => {
      const place = places[i];
      if (place) {
        piece.tx = place.cell.x;
        piece.ty = place.cell.y;
        piece.tz = place.cell.z;
        piece.wanted = 1;
        piece.own = place.cell.color ? light(place.cell.color) : null;
        if (piece.own && (!piece.color || piece.shown < 0.05 || piece.dye < 0.02)) piece.color = [...piece.own];
        if (piece.shown < 0.05) piece.dye = piece.own ? 1 : 0;
        piece.bright = place.cell.shade ?? 1;
        piece.wantGlow = place.cell.glow ?? 0;
        piece.wantTall = place.cell.tall ?? 1;
        if (piece.shown < 0.05) piece.tall = Math.min(1, piece.wantTall);
        piece.size = place.cell.size ?? 0;
      } else piece.wanted = 0;
      piece.wait = options.late && place ? options.late(place.cell) : hash(i * 5.1) * stagger;
      if (options.at === "now") {
        piece.x = piece.tx;
        piece.y = piece.ty;
        piece.z = piece.tz;
        piece.vx = piece.vy = piece.vz = piece.spin = piece.spinning = 0;
        piece.wait = 0;
        piece.shown = piece.wanted;
        piece.color = piece.own;
        piece.dye = piece.own ? 1 : 0;
        piece.glow = piece.wantGlow;
        piece.tall = piece.wantTall;
        return;
      }
      if (burst || push[0] || push[1] || push[2]) {
        const l = Math.hypot(piece.x, piece.y, piece.z) + 0.6;
        const k = burst * (0.6 + 0.8 * hash(i * 9.1));
        piece.vx += (piece.x / l) * k + push[0] * (0.5 + hash(i * 1.9));
        piece.vy += (piece.y / l) * k + push[1] * (0.5 + hash(i * 2.9));
        piece.vz += (piece.z / l + 0.3) * k + push[2] * (0.5 + hash(i * 3.9));
        piece.spinning += (hash(i * 4.4) - 0.5) * (10 + burst * 0.5);
      }
    });
  }

  /** Throws them all a little, where they are: a press, a beat. */
  kick(out: number, push: Vec3 = [0, 0, 0]) {
    this.pieces.forEach((piece, i) => {
      const l = Math.hypot(piece.tx, piece.ty, piece.tz) + 0.6;
      const k = out * (0.5 + hash(i * 6.1));
      piece.vx += (piece.tx / l) * k + push[0] * (0.4 + 0.9 * hash(i * 1.9));
      piece.vy += (piece.ty / l) * k + push[1] * (0.4 + 0.9 * hash(i * 2.9));
      piece.vz += (piece.tz / l + 0.2) * k + push[2] * (0.4 + 0.9 * hash(i * 3.9));
      piece.spinning += (hash(i * 8.3) - 0.5) * out * 0.6;
    });
  }

  /** `true` once they've all arrived. */
  step(dt: number): boolean {
    let still = true;
    const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
    const h = dt / steps;
    for (const p of this.pieces) {
      if (p.wait > 0) p.wait -= dt;
      const pull = p.wait > 0 ? 0 : this.stiffness;
      for (let i = 0; i < steps; i++) {
        p.vx += (pull * (p.tx - p.x) - this.damping * p.vx) * h;
        p.vy += (pull * (p.ty - p.y) - this.damping * p.vy) * h;
        p.vz += (pull * (p.tz - p.z) - this.damping * p.vz) * h;
        p.spinning += (-this.stiffness * 0.5 * p.spin - this.damping * 0.7 * p.spinning) * h;
        p.x += p.vx * h;
        p.y += p.vy * h;
        p.z += p.vz * h;
        p.spin += p.spinning * h;
      }
      if (p.wait <= 0) {
        p.shown += (p.wanted - p.shown) * (1 - Math.exp(-dt * 9));
        p.tall = approach(p.tall, p.wantTall, 6, dt);
        p.glow = approach(p.glow, p.wantGlow, 6, dt);
        if (this.dyedNear === Infinity || Math.hypot(p.x - p.tx, p.y - p.ty, p.z - p.tz) < this.dyedNear) p.dye = approach(p.dye, p.own ? 1 : 0, this.dyeing, dt);
        if (p.own && p.color) for (let c = 0; c < 3; c++) p.color[c] = approach(p.color[c], p.own[c], 7, dt);
      }
      if (Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.vz) > 0.02 || Math.abs(p.wanted - p.shown) > 0.01) still = false;
    }
    while (this.pieces.length && this.pieces[this.pieces.length - 1].wanted === 0 && this.pieces[this.pieces.length - 1].shown < 0.02) this.pieces.pop();
    return still;
  }

  /** How far the nearest other one is, in cubes, along the side they'd touch by: larger, two of them never go through each other. */
  private room(p: Piece) {
    let least = Infinity;
    for (const o of this.pieces) if (o !== p) least = Math.min(least, Math.max(Math.abs(o.x - p.x), Math.abs(o.y - p.y), Math.abs(o.z - p.z)));
    return least;
  }

  /** Puts them in the frame's list: the shape's middle, how it's turned, how big a cube is. */
  write(list: PieceList, at: Vec3, q: Quat, cell: number, color: Vec3, options: { glow?: number; cover?: boolean; alpha?: number; size?: number; deep?: number; round?: number; solid?: boolean; far?: number; wave?: (piece: { x: number; y: number }) => number } = {}) {
    // `solid`: they come and go by growing, never see-through, so those behind don't flicker through them.
    // `far`: how much larger they are, on their way from far.
    const { solid = false, far = 0, glow = 0, cover = false, alpha = 1, size = 0.46, deep = 1, round = 0.2 } = options;
    for (const p of this.pieces) {
      if (p.shown <= 0.01) continue;
      const lift = options.wave?.(p) ?? 0;
      const v = spun(q, [p.x * cell, p.y * cell, (p.z + lift) * cell]);
      const own = Math.abs(p.spin) > 0.002 ? turned(q, around(p.axis[0], p.axis[1], p.axis[2], p.spin)) : q;
      const s = mix(p.shade, 1, 0.65 * p.dye) * p.bright * (1 + lift * 0.25);
      const c = p.color && p.dye > 0.01 ? mix3(color, p.color, p.dye) : color;
      const away = far ? far * clamp((Math.hypot(p.x - p.tx, p.y - p.ty, p.z - p.tz) - 4) / 45) : 0;
      const plain = cell * (p.size || size) * (solid ? p.shown : 0.35 + 0.65 * p.shown);
      const half = away ? Math.max(plain, Math.min(plain * (1 + away), this.room(p) * 0.48 * cell * p.shown)) : plain;
      // One that stands deeper grows toward you from where the rest lie.
      const rise = (p.tall - 1) * half;
      const up = rise ? spun(own, [0, 0, rise]) : ZERO;
      list.add(at[0] + v[0] + up[0], at[1] + v[1] + up[1], at[2] + v[2] + up[2], half, own, [c[0] * s, c[1] * s, c[2] * s], glow + p.glow, cover && p.dye < 0.98 ? p.tile + 0.9 * p.dye : -1, solid ? alpha : alpha * p.shown, deep * p.tall, round);
    }
  }
}

export interface Flight {
  from: Vec3;
  to: Vec3;
  /** When it leaves, and how long it takes, in seconds. */
  at: number;
  lasts: number;
  /** How far out of the straight line it swings. */
  arc?: Vec3;
  size: [number, number];
  color: Vec3;
  glow?: number;
  tile?: number;
  spin?: number;
  /** Fades as it leaves, as it arrives, or neither. */
  fade?: "leaving" | "arriving" | "both";
  /** Falls, in pixels a second squared, instead of arriving. */
  falls?: number;
  /** Thrown: quick at first, slower and slower. */
  out?: boolean;
}

/** Pieces on their way across the room. */
export class Flights {
  private list: Flight[] = [];
  send(flight: Flight) {
    this.list.push(flight);
  }
  get flying() {
    return this.list.length > 0;
  }
  clear() {
    this.list = [];
  }
  write(pieces: PieceList, now: number) {
    if (!this.list.length) return;
    this.list = this.list.filter((f) => now < f.at + f.lasts);
    this.list.forEach((f, i) => {
      const t = clamp((now - f.at) / f.lasts);
      if (now < f.at) return;
      const along = f.falls ? t : f.out ? 1 - (1 - t) ** 3 : easeInOut(t);
      const swing = Math.sin(Math.PI * t);
      const arc = f.arc ?? [0, 0, 0];
      const s = t * f.lasts;
      const x = f.from[0] + (f.to[0] - f.from[0]) * along + arc[0] * swing;
      const y = f.from[1] + (f.to[1] - f.from[1]) * along + arc[1] * swing - (f.falls ? 0.5 * f.falls * s * s : 0);
      const z = f.from[2] + (f.to[2] - f.from[2]) * along + arc[2] * swing;
      const size = f.size[0] + (f.size[1] - f.size[0]) * along;
      const spin = (f.spin ?? 4) * (1 - easeInOut(t));
      const q = around(hash(i * 1.7) * 0.8 + 0.1, 0.7, hash(i * 2.7) * 0.6, spin);
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      let alpha = 1;
      if (f.fade === "arriving" || f.fade === "both") alpha *= smooth((1 - t) * 4);
      if (f.fade === "leaving" || f.fade === "both") alpha *= smooth(t * 5);
      pieces.add(x, y, z, size, [q[0] / l, q[1] / l, q[2] / l, q[3] / l], f.color, f.glow ?? 0.1, f.tile ?? -1, alpha);
    });
  }
}
