/**
 * The little maths Big Picture's 3D needs (D-390): 4 × 4 matrices (column-major, as WebGL takes them),
 * springs, easings and colours. World units are CSS pixels, x to the right, y up, z toward you.
 */

export type Mat4 = Float32Array;
export type Vec3 = [number, number, number];

export const mat4 = (): Mat4 => {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
};

/** a × b (b happens first). `out` may be `a` or `b`. */
export function multiply(out: Mat4, a: Mat4, b: Mat4): Mat4 {
  const r = scratch;
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < 4; i++) r[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3];
  }
  out.set(r);
  return out;
}
const scratch = new Float32Array(16);

/** Places, turns (y, then x, then z, in radians) and scales. */
export function compose(out: Mat4, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx): Mat4 {
  const [cx, snx, cy, sny, cz, snz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  // Ry × Rx × Rz
  out[0] = (cy * cz + sny * snx * snz) * sx;
  out[1] = cx * snz * sx;
  out[2] = (-sny * cz + cy * snx * snz) * sx;
  out[3] = 0;
  out[4] = (-cy * snz + sny * snx * cz) * sy;
  out[5] = cx * cz * sy;
  out[6] = (sny * snz + cy * snx * cz) * sy;
  out[7] = 0;
  out[8] = sny * cx * sz;
  out[9] = -snx * sz;
  out[10] = cy * cx * sz;
  out[11] = 0;
  out[12] = x;
  out[13] = y;
  out[14] = z;
  out[15] = 1;
  return out;
}

/**
 * The camera: `distance` pixels from the page and looking through it as through a window, so that what's
 * at z = 0 is drawn exactly where the page has it, a pixel for a pixel, wherever the eye is: only what's
 * in front of it or behind it moves as the eye does. (x, y) from the window's middle.
 */
export function camera(out: Mat4, width: number, height: number, distance: number, eyeX: number, eyeY: number): Mat4 {
  const near = distance * 0.12;
  const far = distance * 5;
  out.fill(0);
  out[0] = (2 * distance) / width;
  out[5] = (2 * distance) / height;
  out[8] = (-2 * eyeX) / width;
  out[9] = (-2 * eyeY) / height;
  out[10] = -(far + near) / (far - near);
  out[11] = -1;
  // The page is `distance` in front of the eye.
  out[14] = (-2 * far * near) / (far - near) + distance * ((far + near) / (far - near));
  out[15] = distance;
  return out;
}

export const clamp = (v: number, low = 0, high = 1) => (v < low ? low : v > high ? high : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));
export const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;
export const easeInOut = (t: number) => ((t = clamp(t)), t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Past the end and back: how the pieces and things land. */
export const easeBack = (t: number, over = 1.45) => ((t = clamp(t)), 1 + (over + 1) * (t - 1) ** 3 + over * (t - 1) ** 2);
/** Toward `to`, the same whatever the frame rate: `rate` is how much of the way each second (e-folds). */
export const approach = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/** A value on a spring. */
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public to = x,
    public stiffness = 180,
    public damping = 22,
  ) {}
  step(dt: number): number {
    // Small steps, so a slow frame doesn't shake it.
    for (let left = dt; left > 1e-5; ) {
      const h = Math.min(left, 1 / 120);
      this.v += (-this.stiffness * (this.x - this.to) - this.damping * this.v) * h;
      this.x += this.v * h;
      left -= h;
    }
    return this.x;
  }
  jump(x: number) {
    this.x = this.to = x;
    this.v = 0;
  }
  get resting() {
    return Math.abs(this.x - this.to) < 0.0005 && Math.abs(this.v) < 0.001;
  }
}

/** A random-looking number from 0 to 1 that's always the same for the same one given. */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** "#rrggbb" as light (linear red, green, blue), as the shaders add it up. */
export function light(hex: string | null | undefined, fallback: Vec3 = [0.2, 0.2, 0.24]): Vec3 {
  const match = hex ? /^#?([0-9a-f]{6})$/i.exec(hex.trim()) : null;
  if (!match) return fallback;
  const n = parseInt(match[1], 16);
  return [linear(((n >> 16) & 255) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)];
}

/** A turn, as a quaternion (x, y, z, w). */
export type Quat = [number, number, number, number];

export const around = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};
/** a, after b. */
export const turned = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const undone = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/** Part of the way from one turn to another, the short way round; past the end when `t` is over 1. */
export function between(a: Quat, b: Quat, t: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot = Math.min(1, dot * sign);
  const angle = Math.acos(dot);
  const s = Math.sin(angle);
  const [p, q] = s < 1e-4 ? [1 - t, t * sign] : [Math.sin((1 - t) * angle) / s, (Math.sin(t * angle) / s) * sign];
  const r: Quat = [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q];
  const l = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
  return [r[0] / l, r[1] / l, r[2] / l, r[3] / l];
}

export function spun(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}

/** Places, turns by a quaternion and scales. */
export function placed(out: Mat4, x: number, y: number, z: number, q: Quat, s: number): Mat4 {
  const [a, b, c] = [spun(q, [s, 0, 0]), spun(q, [0, s, 0]), spun(q, [0, 0, s])];
  out[0] = a[0];
  out[1] = a[1];
  out[2] = a[2];
  out[3] = 0;
  out[4] = b[0];
  out[5] = b[1];
  out[6] = b[2];
  out[7] = 0;
  out[8] = c[0];
  out[9] = c[1];
  out[10] = c[2];
  out[11] = 0;
  out[12] = x;
  out[13] = y;
  out[14] = z;
  out[15] = 1;
  return out;
}

export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
