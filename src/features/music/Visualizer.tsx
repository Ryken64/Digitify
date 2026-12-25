import { useEffect, useRef, type RefObject } from "react";
import { artworkUrl } from "../../lib/api";
import { pulse, type PulseFrame } from "../../lib/music/pulse";
import type { VisualizerStyle } from "../../lib/preferences";

/**
 * Now playing's visualizer (D-384): the song's colors moving with it, around and behind its cover,
 * from the song heard once by the core (D-382). Four styles: Ring (bars hugging the cover), Waves
 * (lines across the page), Particles (thrown off the cover on the beats) and Aurora (soft veils of
 * light). Drawn on one canvas under the page's contents; still when the music is paused, or has
 * no analysis (a song only online), or motion is turned off.
 */

export const VISUALIZER_NAMES: Record<VisualizerStyle, string> = {
  ring: "Ring",
  waves: "Waves",
  particles: "Particles",
  aurora: "Aurora",
  off: "Off",
};

type Rgb = [number, number, number];

/** The cover's liveliest colors, three of them (cached by artwork). */
const palettes = new Map<string, Promise<Rgb[]>>();

export function coverPalette(coverKey: string | null | undefined): Promise<Rgb[]> {
  if (!coverKey) return Promise.resolve([]);
  const known = palettes.get(coverKey);
  if (known) return known;
  const promise = new Promise<Rgb[]>((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const c = canvas.getContext("2d", { willReadFrequently: true });
        if (!c) return resolve([]);
        c.drawImage(img, 0, 0, size, size);
        const pixels = c.getImageData(0, 0, size, size).data;
        // Hues in 12 bins, each weighted by how vivid its pixels are.
        const bins = Array.from({ length: 12 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < pixels.length; i += 4) {
          const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const chroma = (max - min) / 255;
          const light = (max + min) / 510;
          if (light < 0.08 || light > 0.95) continue;
          let hue = 0;
          if (max !== min) {
            if (max === r) hue = ((g - b) / (max - min) + 6) % 6;
            else if (max === g) hue = (b - r) / (max - min) + 2;
            else hue = (r - g) / (max - min) + 4;
          }
          const bin = bins[Math.floor(hue * 2) % 12];
          const weight = 0.05 + chroma * chroma;
          bin.weight += weight;
          bin.r += r * weight;
          bin.g += g * weight;
          bin.b += b * weight;
        }
        const chosen = bins
          .filter((bin) => bin.weight > 0)
          .sort((a, b) => b.weight - a.weight)
          .slice(0, 3)
          .map((bin) => lively([bin.r / bin.weight, bin.g / bin.weight, bin.b / bin.weight]));
        resolve(chosen);
      } catch {
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = artworkUrl(coverKey);
  });
  palettes.set(coverKey, promise);
  return promise;
}

/** A color brought up to glow: its hue kept, its lightness and saturation lifted where they're low. */
function lively([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b, 1);
  const lift = Math.max(1, 200 / max);
  const mean = (r + g + b) / 3;
  const spread = 1.35;
  return [r, g, b].map((v) => Math.max(0, Math.min(255, (mean + (v - mean) * spread) * lift))) as Rgb;
}

const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${a})`;

/** A band's value at any point from 0 (lowest) to 1 (highest), between the bands. */
function bandAt(bands: Float32Array, x: number): number {
  const at = Math.max(0, Math.min(1, x)) * (bands.length - 1);
  const i = Math.floor(at);
  const j = Math.min(bands.length - 1, i + 1);
  return bands[i] + (bands[j] - bands[i]) * (at - i);
}

/** The average of the bands between two points (0 to 1). */
function bandRange(bands: Float32Array, from: number, to: number): number {
  const a = Math.floor(from * (bands.length - 1));
  const b = Math.max(a, Math.ceil(to * (bands.length - 1)));
  let sum = 0;
  for (let i = a; i <= b; i++) sum += bands[i];
  return sum / (b - a + 1);
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: number;
}

/** A point on a rounded rectangle's edge (t from 0 to 1, from the bottom middle, clockwise), and its outward normal. */
function edgePoint(t: number, w: number, h: number, r: number, round: boolean): [number, number, number, number] {
  if (round) {
    const angle = Math.PI / 2 + t * Math.PI * 2;
    const radius = w / 2;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, Math.cos(angle), Math.sin(angle)];
  }
  r = Math.min(r, w / 2, h / 2);
  const straightW = w - 2 * r;
  const straightH = h - 2 * r;
  const arc = (Math.PI / 2) * r;
  const perimeter = 2 * straightW + 2 * straightH + 4 * arc;
  // From the bottom's middle, going left: the bottom, up the left, along the top, down the right.
  let d = (t * perimeter + straightW / 2) % perimeter;
  const hw = w / 2;
  const hh = h / 2;
  const segments: [number, (s: number) => [number, number, number, number]][] = [
    [straightW, (s) => [hw - r - s, hh, 0, 1]],
    [arc, (s) => { const a = Math.PI / 2 + s / r; return [-hw + r + Math.cos(a) * r, hh - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }],
    [straightH, (s) => [-hw, hh - r - s, -1, 0]],
    [arc, (s) => { const a = Math.PI + s / r; return [-hw + r + Math.cos(a) * r, -hh + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }],
    [straightW, (s) => [-hw + r + s, -hh, 0, -1]],
    [arc, (s) => { const a = (Math.PI * 3) / 2 + s / r; return [hw - r + Math.cos(a) * r, -hh + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }],
    [straightH, (s) => [hw, -hh + r + s, 1, 0]],
    [arc, (s) => { const a = s / r; return [hw - r + Math.cos(a) * r, hh - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }],
  ];
  for (const [length, at] of segments) {
    if (d <= length) return at(d);
    d -= length;
  }
  return [0, hh, 0, 1];
}

/**
 * The visualizer's canvas, filling its positioned parent; `art` is the cover it centres on.
 * `round` for a cover shown as a CD.
 */
export function Visualizer({ style, art, coverKey, round = false, radius = 24, className }: { style: VisualizerStyle; art: RefObject<HTMLElement | null>; coverKey?: string | null; round?: boolean; radius?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useRef<Rgb[]>([]);
  useEffect(() => {
    let live = true;
    colors.current = [];
    void coverPalette(coverKey).then((found) => {
      if (live) colors.current = found;
    });
    return () => {
      live = false;
    };
  }, [coverKey]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || style === "off") return;
    const c = el.getContext("2d");
    if (!c) return;
    const particles: Particle[] = [];
    let lastBeat = Infinity;
    let drift = 0;
    let smoothLevel = 0;
    const palette = (): Rgb[] => {
      if (colors.current.length) return colors.current;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      const m = /^#?([0-9a-f]{6})$/i.exec(accent);
      const base: Rgb = m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : [90, 160, 230];
      return [base];
    };
    const draw = (f: PulseFrame, dt: number) => {
      const box = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(box.width * dpr);
      const height = Math.round(box.height * dpr);
      if (!width || !height) return;
      if (el.width !== width || el.height !== height) {
        el.width = width;
        el.height = height;
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, box.width, box.height);
      // Paused, it slows down and dissolves, still moving, until nothing's left; played, it comes back.
      const shown = f.presence * f.presence * (3 - 2 * f.presence);
      if (shown <= 0) {
        particles.length = 0;
        smoothLevel = 0;
        return;
      }
      c.globalAlpha = shown;
      const cover = art.current?.getBoundingClientRect();
      if (!cover || !cover.width) return;
      const cx = cover.left - box.left + cover.width / 2;
      const cy = cover.top - box.top + cover.height / 2;
      const cols = palette();
      const col = (i: number) => cols[i % cols.length];
      drift += dt * (0.25 + (f.bpm || 100) / 400) * f.presence;
      smoothLevel += (f.level - smoothLevel) * Math.min(1, dt * 6);
      const bass = bandRange(f.bands, 0, 0.3);
      const mid = bandRange(f.bands, 0.3, 0.65);
      const treble = bandRange(f.bands, 0.65, 1);

      if (style === "ring") {
        const bars = round ? 120 : 132;
        // As far out as there's room for, so a cover near the page's edge keeps its whole ring.
        const room = Math.min(cx - cover.width / 2, box.width - cx - cover.width / 2, cy - cover.height / 2, box.height - cy - cover.height / 2) - 18;
        const reach = Math.max(10, Math.min(Math.min(cover.width, cover.height) * 0.3, room));
        c.lineCap = "round";
        c.lineWidth = Math.max(2, cover.width / 110);
        for (let i = 0; i < bars; i++) {
          const t = i / bars;
          // Mirrored: the bass at the bottom, the treble at the top, on both sides.
          const side = t < 0.5 ? t * 2 : (1 - t) * 2;
          const v = bandAt(f.bands, side);
          const [x, y, nx, ny] = edgePoint(t, cover.width, cover.height, radius, round);
          const gap = 8 + f.beat * 4;
          const length = 3 * shown + v * v * reach * (1 + f.beat * 0.25);
          const from = [cx + x + nx * gap, cy + y + ny * gap];
          const to = [cx + x + nx * (gap + length), cy + y + ny * (gap + length)];
          const color = col(Math.floor(side * cols.length * 0.999));
          c.strokeStyle = rgba(color, 0.35 + v * 0.6);
          c.beginPath();
          c.moveTo(from[0], from[1]);
          c.lineTo(to[0], to[1]);
          c.stroke();
        }
        // A glow behind the cover on the beats.
        const glow = c.createRadialGradient(cx, cy, cover.width * 0.3, cx, cy, cover.width * (0.9 + f.beat * 0.25));
        glow.addColorStop(0, rgba(col(0), 0.22 * f.beat + 0.06 * smoothLevel));
        glow.addColorStop(1, rgba(col(0), 0));
        c.fillStyle = glow;
        c.fillRect(0, 0, box.width, box.height);
      } else if (style === "waves") {
        const lines = 4;
        for (let l = 0; l < lines; l++) {
          const amount = [bass, mid, treble, smoothLevel][l];
          const amp = (cover.height * 0.06 * shown + cover.height * 0.32 * amount) * (1 + f.beat * (l === 0 ? 0.5 : 0.15));
          const wavelength = box.width / (1.2 + l * 0.7);
          const phase = drift * (1 + l * 0.6) + l * 1.7;
          c.beginPath();
          for (let x = 0; x <= box.width; x += 6) {
            const fade = Math.sin((x / box.width) * Math.PI);
            const y = cy + Math.sin((x / wavelength) * Math.PI * 2 + phase) * amp * fade + Math.sin((x / wavelength) * Math.PI * 5.3 - phase * 1.3) * amp * 0.18 * fade;
            if (x === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
          }
          c.lineWidth = 2 + amount * 3 + (l === 0 ? f.beat * 3 : 0);
          c.strokeStyle = rgba(col(l), 0.16 + amount * 0.4);
          c.shadowColor = rgba(col(l), 0.6);
          c.shadowBlur = 12 + amount * 18;
          c.stroke();
        }
        c.shadowBlur = 0;
      } else if (style === "particles") {
        // A burst on each beat, a trickle with the level.
        if (f.playing && f.sinceBeat < lastBeat - 1e-3 && f.sinceBeat < 0.06) {
          const count = Math.round(14 + f.beat * 40);
          for (let i = 0; i < count; i++) spawn(particles, cover.width, cover.height, radius, round, 1.4 + f.beat * 2.2, cols.length);
        }
        lastBeat = f.sinceBeat;
        if (f.playing && Math.random() < smoothLevel * dt * 40) spawn(particles, cover.width, cover.height, radius, round, 0.6 + treble, cols.length);
        const speed = cover.width * 0.9;
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx * speed * dt * (0.6 + bass) * f.presence;
          p.y += p.vy * speed * dt * (0.6 + bass) * f.presence;
          p.life -= dt * 0.55;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          const color = col(p.color);
          c.fillStyle = rgba(color, Math.min(1, p.life) * 0.85);
          c.shadowColor = rgba(color, 0.8);
          c.shadowBlur = 8;
          c.beginPath();
          c.arc(cx + p.x, cy + p.y, p.size * (0.6 + p.life * 0.6) * (1 + f.beat * 0.4), 0, Math.PI * 2);
          c.fill();
        }
        c.shadowBlur = 0;
        if (particles.length > 420) particles.splice(0, particles.length - 420);
      } else if (style === "aurora") {
        c.globalCompositeOperation = "lighter";
        const veils = 5;
        for (let v = 0; v < veils; v++) {
          const amount = bandRange(f.bands, v / veils, (v + 1) / veils);
          const x = box.width * (0.12 + 0.76 * ((Math.sin(drift * 0.35 + v * 2.1) + 1) / 2));
          const y = cy - cover.height * 0.15 + Math.sin(drift * 0.5 + v) * cover.height * 0.25;
          const rx = box.width * (0.22 + amount * 0.2);
          const ry = cover.height * (0.5 + amount * 0.7 + (v === 0 ? f.beat * 0.35 : 0));
          c.save();
          c.translate(x, y);
          c.rotate(Math.sin(drift * 0.2 + v) * 0.5);
          c.scale(1, ry / rx);
          const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
          g.addColorStop(0, rgba(col(v), 0.08 + amount * 0.24));
          g.addColorStop(1, rgba(col(v), 0));
          c.fillStyle = g;
          c.beginPath();
          c.arc(0, 0, rx, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        c.globalCompositeOperation = "source-over";
      }
    };
    return pulse.subscribe(draw);
  }, [style, art, round, radius]);

  if (style === "off") return null;
  return <canvas ref={canvas} className={`visualizer${className ? ` ${className}` : ""}`} data-style={style} aria-hidden />;
}

function spawn(list: Particle[], w: number, h: number, radius: number, round: boolean, force: number, colors: number) {
  const [x, y, nx, ny] = edgePoint(Math.random(), w, h, radius, round);
  const spread = (Math.random() - 0.5) * 0.9;
  const vx = nx * Math.cos(spread) - ny * Math.sin(spread);
  const vy = nx * Math.sin(spread) + ny * Math.cos(spread);
  const speed = (0.2 + Math.random() * 0.5) * force;
  list.push({ x: x + nx * 6, y: y + ny * 6, vx: vx * speed, vy: vy * speed, life: 0.7 + Math.random() * 0.6, size: 1.5 + Math.random() * 3.5, color: Math.floor(Math.random() * Math.max(1, colors)) });
}
