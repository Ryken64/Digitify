import type { PulseFrame } from "../../../lib/music/pulse";
import { approach, around, clamp, hash, light, mix3, smooth, type Quat, type Vec3 } from "./math";
import { Flights, type PieceList } from "./pieces";

/**
 * Now playing's effects in Big Picture (D-384, D-390): the same four, in cubes in the room, moved by the
 * song. A ring of rays, waves over a floor, particles thrown off on the beats, and veils of light. All of
 * them are behind what's playing, farther than it reaches as it turns, so nothing goes through it.
 * Paused, they settle to nothing.
 */
export type VisualStyle = "ring" | "waves" | "particles" | "aurora";
export interface VisualSpec {
  style: VisualStyle;
  /** The cover's own colours. */
  colors: string[];
}

export interface VisualRoom {
  /** Its place, as the page has it; everything is drawn inside it, so no effect goes behind the words beside it. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Behind what's playing, however it turns. */
  behind: number;
  /** The eye's distance from the page: what's farther is made as much larger, to be seen where the page has it. */
  distance: number;
  unit: number;
  now: number;
  dt: number;
  calm: boolean;
  tint: Vec3;
  alpha: number;
}

const BANDS = 24;
const STEPS = 48;
const UPWARD: Quat = around(1, 0, 0, -Math.PI / 2);

export class Visual {
  private readonly levels = new Float32Array(BANDS);
  /** The song's last second, for the waves: a row of bands each step, the newest at `at`. */
  private readonly past = new Float32Array(BANDS * STEPS);
  private at = 0;
  private gathered = 0;
  private spin = 0;
  private swell = 0;
  private last = Infinity;
  private readonly thrown = new Flights();

  write(list: PieceList, spec: VisualSpec, frame: PulseFrame | null, room: VisualRoom) {
    const { dt, calm } = room;
    const colors = spec.colors.length ? spec.colors.map((color) => light(color)) : [room.tint, mix3(room.tint, [1, 1, 1], 0.4)];
    const here = calm ? 0 : (frame?.presence ?? 0);
    for (let i = 0; i < BANDS; i++) this.levels[i] = (frame?.bands[i] ?? 0) * here;
    this.swell = calm ? 0 : (frame?.beat ?? 0) * here;
    this.spin += dt * here * 0.16;
    this.gathered += dt;
    while (this.gathered > 1 / 30) {
      this.gathered -= 1 / 30;
      this.at = (this.at + 1) % STEPS;
      this.past.set(this.levels, this.at * BANDS);
    }
    const beat = !!frame?.playing && frame.sinceBeat < this.last && frame.sinceBeat < 0.12;
    this.last = frame?.sinceBeat ?? Infinity;
    if (spec.style === "ring") this.ring(list, colors, room, here);
    else if (spec.style === "waves") this.waves(list, colors, room, here);
    else if (spec.style === "particles") this.particles(list, colors, room, here, beat ? (frame?.beat ?? 0) : 0, frame?.level ?? 0);
    else this.aurora(list, colors, room, here, frame?.level ?? 0);
  }

  /** A band's level, between one and the next, `t` from the lowest to the highest. */
  private level(t: number, back = 0) {
    const at = clamp(t) * (BANDS - 1);
    const i = Math.min(BANDS - 2, Math.floor(at));
    const f = smooth(at - i);
    const row = (((this.at - back) % STEPS) + STEPS) % STEPS;
    return this.past[row * BANDS + i] * (1 - f) + this.past[row * BANDS + i + 1] * f;
  }

  private ring(list: PieceList, colors: Vec3[], room: VisualRoom, here: number) {
    const SPOKES = 96;
    const HIGH = 6;
    // It starts behind what's playing, and its longest rays end where its place does: they never get to the words beside it.
    const k = 1 - room.behind / room.distance;
    const [x, y] = [room.x * k, room.y * k];
    const most = (Math.min(room.w, room.h) / 2) * k;
    const radius = most * (0.735 + this.swell * 0.015);
    const cell = (2 * Math.PI * radius) / SPOKES;
    const high = (most - radius) / HIGH;
    for (let s = 0; s < SPOKES; s++) {
      const angle = (s / SPOKES) * Math.PI * 2;
      // The low notes at the bottom, the high ones at the top, the same on both sides.
      const t = Math.abs(((s / SPOKES) * 2 + 1.5) % 2 - 1);
      const level = this.level(t);
      const [c, n] = [Math.cos(angle + this.spin), Math.sin(angle + this.spin)];
      const tall = 0.35 + level * HIGH;
      const color = this.between(colors, 0.5 + 0.5 * Math.sin(angle * 2 + room.now * 0.2));
      for (let i = 0; i < HIGH; i++) {
        const full = clamp(tall - i);
        if (full <= 0.02) break;
        const far = radius + (i + 0.5) * high;
        const hot = i / HIGH;
        list.add(x + c * far, y + n * far, room.behind - (HIGH - i) * 3 * room.unit, Math.min(cell, high) * 0.42 * (0.35 + 0.65 * full), around(0, 0, 1, angle + this.spin), mix3(color, [1, 1, 1], hot * 0.35), 0.12 + 0.75 * hot * here, -1, room.alpha * (0.35 + 0.65 * full), 1 + hot, 0.2);
      }
    }
  }

  private waves(list: PieceList, colors: Vec3[], room: VisualRoom, here: number) {
    const [COLUMNS, ROWS] = [52, 12];
    const k = 1 - room.behind / room.distance;
    const wide = room.w * k;
    const cell = wide / COLUMNS;
    // Clear of what's along the bottom of the page.
    const floor = (room.y - room.h / 2 + 34 * room.unit) * k;
    for (let r = ROWS - 1; r >= 0; r--) {
      const z = room.behind - r * cell * 1.02;
      const fade = clamp(1.15 - r / ROWS) * room.alpha;
      for (let c = 0; c < COLUMNS; c++) {
        const x = (c + 0.5) / COLUMNS - 0.5;
        const t = Math.abs(x) * 2;
        const swell = this.level(t, r * 2);
        const idle = 0.10 + 0.06 * Math.sin(room.now * 0.9 + c * 0.5 + r * 0.8) * here;
        const tall = idle + swell * (9 - r * 0.35);
        const color = this.between(colors, clamp(t * 0.8 + r / ROWS * 0.4));
        list.add(room.x * k + x * wide, floor + (tall * cell) / 2 - cell / 2, z, cell * 0.43, UPWARD, mix3(color, [1, 1, 1], swell * 0.16), 0.04 + 0.26 * swell * here, -1, fade * (0.18 + 0.82 * clamp(swell * 2.5 + 0.25 * here)), Math.max(0.08, tall), 0.16);
      }
    }
  }

  private particles(list: PieceList, colors: Vec3[], room: VisualRoom, here: number, beat: number, level: number) {
    const { unit: u, now } = room;
    const k = 1 - room.behind / room.distance;
    const [x, y, w, h] = [room.x * k, room.y * k, room.w * k, room.h * k];
    const rim = h * 0.2;
    const send = (count: number, force: number) => {
      for (let i = 0; i < count; i++) {
        const n = now * 61.7 + i * 3.3;
        const angle = hash(n) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        // Out through the room, but gone before the words beside it, over it and under it.
        const end = Math.min(c > 0 ? w / 2 / c : Infinity, h / 2 / Math.max(0.01, Math.abs(s)));
        const far = Math.min(h * 0.3 + (240 + 620 * hash(n + 0.2)) * force * u, end) - rim;
        this.thrown.send({
          from: [x + c * rim, y + s * rim, room.behind],
          to: [x + c * (rim + far), y + s * (rim + far), room.behind - 120 * hash(n + 0.5) * u],
          at: now,
          lasts: 0.9 + 1.1 * hash(n + 0.7),
          size: [(4 + 9 * hash(n + 0.4)) * u, 1.5 * u],
          color: this.between(colors, hash(n + 0.9)),
          glow: 0.55,
          tile: hash(n + 0.6) > 0.72 ? Math.floor(hash(n + 0.8) * 64) : -1,
          spin: 8,
          fade: "both",
          out: true,
        });
      }
    };
    if (beat > 0.2 && here > 0.3) send(Math.round(16 + 34 * beat), 0.7 + 0.5 * beat);
    else if (here > 0.3 && hash(now * 17) < level * 0.9) send(2, 0.55);
    this.thrown.write(list, now);
    // A quiet halo of them behind it, breathing with the song.
    for (let i = 0; i < 44; i++) {
      const angle = (i / 44) * Math.PI * 2 + this.spin * 0.8;
      const own = this.level(Math.abs((i / 22) % 2 - 1));
      const far = Math.min(w, h) * (0.4 + own * 0.09);
      list.add(x + Math.cos(angle) * far, y + Math.sin(angle) * far, room.behind, (3 + 5 * own) * u, around(0.6, 0.6, 0.5, now * 0.6 * here + i), this.between(colors, i / 44), 0.2 + 0.6 * own, -1, room.alpha * (0.25 + 0.75 * here), 1, 0.2);
    }
  }

  private aurora(list: PieceList, colors: Vec3[], room: VisualRoom, here: number, level: number) {
    const u = room.unit;
    const COLUMNS = 44;
    const t = room.now * 0.16;
    for (let v = 2; v >= 0; v--) {
      const z = room.behind - (90 + v * 170) * u;
      const k = 1 - z / room.distance;
      const [wide, tall] = [room.w * k, room.h * k];
      const color = this.between(colors, v / 2);
      for (let c = 0; c < COLUMNS; c++) {
        const x = (c + 0.5) / COLUMNS - 0.5;
        const own = this.level(Math.abs(x * 2), v * 4);
        const wave = Math.sin(x * 5 + t * (2.1 + v) + v * 2) * 0.6 + Math.sin(x * 11 - t * 3.3 + v) * 0.3;
        const high = tall * (0.2 + 0.3 * own + 0.1 * level * here) * (0.6 + 0.4 * Math.sin(x * 8 + t * 4 + v * 1.7) ** 2);
        const y = room.y * k + tall * (0.2 - 0.17 * v + wave * 0.1);
        const half = (wide / COLUMNS) * 0.36;
        const bend = Math.cos(x * 5 + t * (2.1 + v) + v * 2) * 70 * u;
        list.add(room.x * k + x * wide, y, z + bend, half, UPWARD, mix3(color, [1, 1, 1], own * 0.12), 0.18 + 0.4 * own, -1, room.alpha * here * (0.05 + 0.26 * own + 0.1 * level) * smooth((0.5 - Math.abs(x)) * 5), high / half / 2, 0.3);
      }
    }
  }

  private between(colors: Vec3[], t: number): Vec3 {
    const at = clamp(t) * (colors.length - 1);
    const i = Math.min(colors.length - 1, Math.floor(at));
    const j = Math.min(colors.length - 1, i + 1);
    return mix3(colors[i], colors[j], at - i);
  }
  /** Gone from the page: nothing of it is left flying. */
  clear() {
    this.thrown.clear();
    this.swell = approach(this.swell, 0, 1, 1);
  }
}
