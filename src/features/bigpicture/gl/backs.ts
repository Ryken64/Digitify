import { logoShapes } from "../../arcade/logos";
import { spineColors } from "../../../lib/color";
import { iconRows } from "./glyphs";
import { hash } from "./math";

/**
 * The back of a game's case, a film's and a series' (D-401), drawn here as the covers for what has none are.
 * Each says what the thing is, and none looks like another: a game's is its console's or its store's, in its
 * colour, the symbol raised on a key of tiles; a film's, a cinema's curtain, a clapperboard and a marquee; a
 * series', a television at night, its episodes and a strip of colour bars.
 */
export type Back =
  | { kind: "game"; /** Its symbol's name in Arcade. */ logo: string; /** The console or store. */ of: string; title: string }
  | { kind: "movie" | "series"; title: string; year?: number | null; /** The disc it's on. */ disc?: string | null };

/** What's on its spine (D-405): a paper of its cover's colour, its name, and what it is. */
export interface Spine {
  kind: "game" | "movie" | "series" | "book";
  title: string;
  /** Its cover's colour. */
  color?: string | null;
  /** A game's console or store: its symbol, and its name. */
  logo?: string;
  of?: string;
  /** What's by its foot: a film's year, a book's author. */
  foot?: string | null;
  disc?: string | null;
}

type Context = CanvasRenderingContext2D;

const COLORS: Record<string, string> = {
  gamecube: "#5b4fb5", wii: "#2aa6d2", wiiu: "#0b86c0", switch: "#d3202c", n64: "#2c7a3b", nes: "#b0262e", snes: "#6c5cab", gb: "#66803a", gbc: "#8240b8", gba: "#4148bd", ds: "#5a6780", "3ds": "#c4212d",
  ps1: "#66718f", ps2: "#2649c4", ps3: "#3a4152", psp: "#3d558f",
  dreamcast: "#e0701f", saturn: "#36559a", segacd: "#2d56ac", genesis: "#1d45a6", sms: "#c2333d", gamegear: "#2170b0", sg1000: "#3d68ae", pico: "#d64c7e", copera: "#8f7030",
  ogxbox: "#2f8a2a", x360: "#5aa62c", pce: "#cf5530", arcade: "#8430b8", atari2600: "#ab542c", other: "#4c5f82", pc: "#3f5273",
  steam: "#1f6db3", epic: "#474b57", xbox: "#138313", gog: "#8142ba", ubisoft: "#2c60da", ea: "#dc3a42", battlenet: "#1587ee", rockstar: "#d9940b", riot: "#c62b31", amazon: "#dd7a14", itch: "#e04b53", heroic: "#4274d4", lutris: "#de8b22",
};

const tone = (hex: string, by: number) => {
  const n = parseInt(hex.slice(1), 16);
  const part = (v: number) => Math.round(by < 0 ? v * (1 + by) : v + (255 - v) * by);
  return `rgb(${part((n >> 16) & 255)}, ${part((n >> 8) & 255)}, ${part(n & 255)})`;
};

/** Sets a font as large as it can be, up to `size`, for the words to fit in `width`. */
function fit(c: Context, words: string, width: number, size: number, font: (size: number) => string, stretch = "normal", spacing = 0): number {
  if ("fontStretch" in c) (c as unknown as { fontStretch: string }).fontStretch = stretch;
  const set = (at: number) => {
    c.font = font(at);
    if ("letterSpacing" in c) (c as unknown as { letterSpacing: string }).letterSpacing = `${at * spacing}px`;
  };
  set(size);
  const wide = c.measureText(words).width;
  const at = wide > width ? (size * width) / wide : size;
  set(at);
  return at;
}
const archivo = (weight: number) => (size: number) => `${weight} ${size}px "Archivo Variable", Archivo, sans-serif`;
const serif = (style: string) => (size: number) => `${style} ${size}px Georgia, "Times New Roman", "Liberation Serif", serif`;

/** A title in at most two lines, as large as fits, around a middle; how high it was. */
function titled(c: Context, title: string, x: number, y: number, width: number, size: number, font: (size: number) => string, stretch: string) {
  const words = title.trim().split(/\s+/);
  const whole = words.join(" ");
  let lines = [whole];
  const one = fit(c, whole, width, size, font, stretch);
  if (one < size * 0.72 && words.length > 1) {
    let best = Infinity;
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const wide = Math.max(...pair.map((line) => c.measureText(line).width));
      if (wide < best) [best, lines] = [wide, pair];
    }
  }
  const at = fit(c, lines.reduce((a, b) => (c.measureText(a).width > c.measureText(b).width ? a : b)), width, size, font, stretch);
  lines.forEach((line, i) => c.fillText(line, x, y + (i - (lines.length - 1) / 2) * at * 1.12));
}

export function drawBack(canvas: HTMLCanvasElement, back: Back) {
  const c = canvas.getContext("2d")!;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  if (back.kind === "game") game(c, canvas.width, canvas.height, back);
  else if (back.kind === "movie") movie(c, canvas.width, canvas.height, back);
  else series(c, canvas.width, canvas.height, back);
}

// ------------------------------------------------------------------ the spines

/**
 * A spine, its words going down it as on a shelf. Solid and sharp: its colour is its cover's, dark enough for
 * white words (as Shelf view's, D-023), never a piece of the cover itself.
 */
export function drawSpine(canvas: HTMLCanvasElement, spine: Spine) {
  const c = canvas.getContext("2d")!;
  const [t, l] = [canvas.width, canvas.height];
  const { background } = spineColors(spine.color ?? null);
  // From here on, along it is across, and its head is at the left.
  c.translate(t, 0);
  c.rotate(Math.PI / 2);
  c.textBaseline = "middle";
  const ground = c.createLinearGradient(0, 0, 0, t);
  ground.addColorStop(0, tone(background, 0.1));
  ground.addColorStop(0.35, background);
  ground.addColorStop(1, tone(background, -0.26));
  c.fillStyle = ground;
  c.fillRect(0, 0, l, t);
  const word = (words: string, x: number, width: number, size: number, font: (size: number) => string, stretch: string, align: CanvasTextAlign) => {
    c.textAlign = align;
    fit(c, words, width, size, font, stretch);
    c.fillText(words, x, t * 0.52);
    return c.measureText(words).width;
  };
  let [from, to] = [t * 0.5, l - t * 0.5];
  if (spine.kind === "book") {
    // Cloth, with bands of gold.
    c.fillStyle = "#e9cf94";
    for (const x of [0.045, 0.062, 0.93, 0.947]) c.fillRect(l * x, 0, Math.max(2, l * 0.0045), t);
    [from, to] = [l * 0.095, l * 0.905];
    if (spine.foot) to -= word(spine.foot, to, l * 0.22, t * 0.26, serif("600"), "normal", "right") + t * 0.35;
    c.fillStyle = "#fff6e2";
    word(spine.title, from, to - from, t * 0.46, serif("bold"), "normal", "left");
    return;
  }
  const mark = spine.kind === "game" ? (COLORS[spine.logo ?? ""] ?? COLORS.other) : spine.disc?.startsWith("Blu") ? "#1b56b8" : "#0c0d12";
  if (spine.kind === "game" || spine.disc) {
    // Its head: the console's symbol on its colour, upright; or the disc it's on.
    const long = spine.kind === "game" ? t * 1.5 : t * 2.5;
    c.fillStyle = tone(mark, spine.kind === "game" ? -0.12 : 0);
    c.fillRect(0, 0, long, t);
    c.fillStyle = "rgba(255, 255, 255, 0.72)";
    c.fillRect(long, 0, Math.max(2, t * 0.035), t);
    c.fillStyle = "#fff";
    if (spine.kind === "game") {
      c.save();
      c.translate(long / 2, t / 2);
      c.rotate(-Math.PI / 2);
      symbol(c, spine.logo ?? "other", 0, 0, t * 0.66);
      c.restore();
    } else word(spine.disc!.toUpperCase(), long / 2, long * 0.82, t * 0.4, archivo(850), "semi-expanded", "center");
    from = long + t * 0.5;
  }
  const foot = spine.kind === "game" ? spine.of : spine.foot;
  if (foot) {
    c.fillStyle = "rgba(255, 255, 255, 0.78)";
    to -= word(foot, to, l * 0.2, t * 0.3, archivo(650), "normal", "right") + t * 0.5;
  }
  c.fillStyle = "#fff";
  word(spine.title, from, to - from, t * 0.5, archivo(800), "semi-expanded", "left");
}

// ------------------------------------------------------------------ a game's

/** A symbol of Arcade's, `size` across around a middle, in what's set to fill with. */
function symbol(c: Context, name: string, x: number, y: number, size: number) {
  const shapes = logoShapes(name);
  c.save();
  c.translate(x - size / 2, y - size / 2);
  if (shapes) {
    c.scale(size / 24, size / 24);
    if (shapes.faint) {
      c.globalAlpha *= 0.55;
      c.fill(new Path2D(shapes.faint));
      c.globalAlpha /= 0.55;
    }
    c.fill(new Path2D(shapes.path), shapes.evenOdd ? "evenodd" : "nonzero");
    if (shapes.bolder && !shapes.bolder.cut) c.fill(new Path2D(shapes.bolder.d));
  } else {
    // A console without a symbol: a controller, in tiles.
    const rows = iconRows("arcade");
    const cell = size / rows[0].length;
    rows.forEach((row, j) => [...row].forEach((on, i) => on === "#" && c.fillRect(i * cell, (j + (rows[0].length - rows.length) / 2) * cell, cell * 0.88, cell * 0.88)));
  }
  c.restore();
}

/** "A GameCube game", "An Xbox 360 game", "A game from Epic Games". */
function said(of: string): string {
  if (/ Games$/.test(of)) return `A game from ${of}`;
  if (of === "EA app") return "A game from the EA app";
  return `${/^([aeio]|[AEIO]|Xbox|NES|SG-)/.test(of) ? "An" : "A"} ${of} game`;
}

function game(c: Context, w: number, h: number, { logo, of, title }: Extract<Back, { kind: "game" }>) {
  const color = COLORS[logo] ?? COLORS.other;
  const name = logo === "other" ? "Retro" : logo === "ogxbox" ? "Xbox" : of;
  const ground = c.createLinearGradient(0, 0, w * 0.35, h);
  ground.addColorStop(0, tone(color, -0.18));
  ground.addColorStop(1, tone(color, -0.82));
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);
  // Digitify's tiles come in from two corners, and thin out toward the middle.
  const cell = Math.min(w, h) / 15;
  for (let j = 0; j * cell < h; j++)
    for (let i = 0; i * cell < w; i++) {
      const [x, y] = [(i + 0.5) * cell, (j + 0.5) * cell];
      const near = Math.max(1 - Math.hypot(w - x, y) / (Math.min(w, h) * 0.85), 1 - Math.hypot(x, h - y) / (Math.min(w, h) * 0.95));
      if (near <= hash(i * 3.7 + j * 19.1) * 0.75) continue;
      c.fillStyle = tone(color, 0.1 + 0.45 * hash(i * 11.3 + j * 5.9));
      c.globalAlpha = 0.16 + 0.5 * near;
      c.beginPath();
      c.roundRect(i * cell + cell * 0.07, j * cell + cell * 0.07, cell * 0.86, cell * 0.86, cell * 0.14);
      c.fill();
    }
  c.globalAlpha = 1;

  const wide = w / h > 1.2;
  const square = !wide && w / h > 0.82;
  const key = wide ? Math.min(w * 0.4, h * 0.6) : square ? h * 0.35 : Math.min(w * 0.64, h * 0.42);
  const [kx, ky] = wide ? [w * 0.27, h * 0.42] : [w / 2, h * (square ? 0.235 : 0.325)];
  const glow = c.createRadialGradient(kx, ky, key * 0.2, kx, ky, key * 1.15);
  glow.addColorStop(0, tone(color, 0.35));
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  c.globalAlpha = 0.75;
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);
  c.globalAlpha = 1;
  // The key it's on, as a button of the console's, seen a little from above.
  const [x, y, r, deep] = [kx - key / 2, ky - key / 2, key * 0.21, key * 0.075];
  c.fillStyle = "rgba(0, 0, 0, 0.42)";
  c.beginPath();
  c.roundRect(x + key * 0.02, y + deep * 2.1, key * 0.96, key, r);
  c.fill();
  c.fillStyle = tone(color, -0.66);
  c.beginPath();
  c.roundRect(x, y + deep, key, key, r);
  c.fill();
  const face = c.createLinearGradient(x, y, x + key * 0.3, y + key);
  face.addColorStop(0, tone(color, 0.34));
  face.addColorStop(0.5, color);
  face.addColorStop(1, tone(color, -0.3));
  c.fillStyle = face;
  c.beginPath();
  c.roundRect(x, y, key, key, r);
  c.fill();
  c.strokeStyle = "rgba(255, 255, 255, 0.42)";
  c.lineWidth = key * 0.012;
  c.beginPath();
  c.roundRect(x + key * 0.03, y + key * 0.03, key * 0.94, key * 0.94, r * 0.88);
  c.stroke();
  // Its symbol, standing out of the key.
  const size = key * 0.6;
  c.fillStyle = tone(color, -0.72);
  for (let i = 10; i > 0; i--) symbol(c, logo, kx, ky + (i / 10) * key * 0.036, size);
  c.fillStyle = "#fff";
  symbol(c, logo, kx, ky, size);

  const [tx, tw] = wide ? [w * 0.735, w * 0.44] : [w / 2, w * 0.86];
  const ty = h * (wide ? 0.36 : square ? 0.53 : 0.655);
  const large = fit(c, name.toUpperCase(), tw, Math.min(w, h) * (square ? 0.12 : 0.15), archivo(900), "expanded");
  c.fillStyle = "rgba(0, 0, 0, 0.45)";
  c.fillText(name.toUpperCase(), tx, ty + large * 0.07);
  c.fillStyle = "#fff";
  c.fillText(name.toUpperCase(), tx, ty);
  // What it is, in so many words.
  const words = said(logo === "other" || logo === "arcade" ? name.toLowerCase() : name);
  const small = fit(c, words, tw * 0.82, Math.min(w, h) * 0.058, archivo(750), "semi-expanded");
  const [pw, ph] = [c.measureText(words).width + small * 1.7, small * 1.9];
  const py = ty + Math.max(large * 0.62, small * 0.9) + ph * 0.72;
  c.fillStyle = "#fff";
  c.beginPath();
  c.roundRect(tx - pw / 2, py - ph / 2, pw, ph, ph / 2);
  c.fill();
  c.fillStyle = tone(color, -0.55);
  c.fillText(words, tx, py + small * 0.05);

  // Along the bottom, the game, between a pad's cross and its four buttons.
  const bh = Math.min(w, h) * 0.15;
  const by = h - bh - Math.min(w, h) * 0.055;
  const bx = Math.min(w, h) * 0.055;
  c.fillStyle = "rgba(0, 0, 0, 0.46)";
  c.beginPath();
  c.roundRect(bx, by, w - 2 * bx, bh, bh * 0.3);
  c.fill();
  const arm = bh * 0.2;
  const [cx, cy] = [bx + bh * 0.58, by + bh / 2];
  c.fillStyle = tone(color, 0.5);
  c.beginPath();
  c.roundRect(cx - arm * 1.5, cy - arm / 2, arm * 3, arm, arm * 0.2);
  c.roundRect(cx - arm / 2, cy - arm * 1.5, arm, arm * 3, arm * 0.2);
  c.fill();
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    c.beginPath();
    c.arc(w - bx - bh * 0.58 + dx * arm * 1.1, cy + dy * arm * 1.1, arm * 0.52, 0, 7);
    c.fill();
  }
  c.fillStyle = "#fff";
  titled(c, title, w / 2, cy, w - 2 * bx - bh * 2.5, bh * 0.36, archivo(700), "normal");
}

// ------------------------------------------------------------------ a film's

const CREAM = "#f7e8c4";
const facts = (year?: number | null, disc?: string | null) => [year ? String(year) : null, disc].filter(Boolean).join("  ·  ");

function movie(c: Context, w: number, h: number, { title, year, disc }: Exclude<Back, { kind: "game" }>) {
  const s = Math.min(w, h * 0.8);
  // The curtain, in folds.
  const folds = Math.round((w / s) * 11);
  const steps = 260;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const fold = 0.5 + 0.5 * Math.sin(t * folds * Math.PI * 2 + Math.sin(t * 9) * 0.9);
    const lit = 0.14 + 0.86 * fold ** 1.6;
    c.fillStyle = `rgb(${Math.round(38 + 128 * lit)}, ${Math.round(4 + 15 * lit)}, ${Math.round(12 + 24 * lit)})`;
    c.fillRect(t * w, 0, w / steps + 1, h);
  }
  const night = c.createLinearGradient(0, 0, 0, h);
  night.addColorStop(0, "rgba(12, 0, 4, 0.35)");
  night.addColorStop(0.35, "rgba(12, 0, 4, 0)");
  night.addColorStop(1, "rgba(12, 0, 4, 0.82)");
  c.fillStyle = night;
  c.fillRect(0, 0, w, h);
  const wide = w / h > 1.2;
  const [lx, ly] = wide ? [w * 0.27, h * 0.52] : [w / 2, h * 0.37];
  // Two lights from above meet on what stands there.
  c.globalCompositeOperation = "lighter";
  for (const from of [-0.06, 1.06]) {
    const beam = c.createLinearGradient(w * from, 0, lx, ly);
    beam.addColorStop(0, "rgba(255, 214, 140, 0.42)");
    beam.addColorStop(1, "rgba(255, 190, 110, 0.03)");
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(w * from, -h * 0.02);
    c.lineTo(lx - s * 0.36, ly + s * 0.3);
    c.lineTo(lx + s * 0.36, ly + s * 0.3);
    c.fill();
  }
  c.globalCompositeOperation = "source-over";
  // The valance: its scallops, edged with gold.
  const scallops = Math.max(5, Math.round((w / s) * 5));
  const across = w / scallops;
  const drop = s * 0.05;
  for (const [shift, fill] of [[s * 0.016, "#e2ae4d"], [0, "#7d1020"]] as const) {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 0; i < scallops; i++) c.ellipse((i + 0.5) * across, drop, across / 2, drop * 1.15 + shift, 0, Math.PI, 0, true);
    c.lineTo(w, 0);
    c.fill();
  }

  clapper(c, lx, ly, s * (wide ? 0.62 : 0.66));

  // The marquee says what it is, in the letters cinemas hang on theirs.
  const [mx, my] = wide ? [w * 0.735, h * 0.46] : [w / 2, h * 0.73];
  const [mw, mh] = wide ? [w * 0.42, h * 0.3] : [w * 0.74, Math.min(h * 0.15, w * 0.24)];
  c.shadowColor = "rgba(0, 0, 0, 0.6)";
  c.shadowBlur = s * 0.05;
  c.shadowOffsetY = s * 0.015;
  c.fillStyle = "#b57d25";
  c.fillRect(mx - mw / 2, my - mh / 2, mw, mh);
  c.shadowColor = "transparent";
  c.shadowBlur = c.shadowOffsetY = 0;
  const rim = mh * 0.15;
  const paper = c.createLinearGradient(0, my - mh / 2, 0, my + mh / 2);
  paper.addColorStop(0, "#fff8e2");
  paper.addColorStop(1, "#f0d9a4");
  c.fillStyle = paper;
  c.fillRect(mx - mw / 2 + rim, my - mh / 2 + rim, mw - 2 * rim, mh - 2 * rim);
  // Its bulbs, all lit.
  const bulb = (x: number, y: number) => {
    const light = c.createRadialGradient(x, y, 0, x, y, rim * 0.62);
    light.addColorStop(0, "#fffdf0");
    light.addColorStop(0.42, "#ffe28a");
    light.addColorStop(1, "rgba(255, 190, 70, 0)");
    c.fillStyle = light;
    c.fillRect(x - rim, y - rim, rim * 2, rim * 2);
  };
  const [nx, ny] = [Math.round(mw / (rim * 1.25)), Math.max(3, Math.round(mh / (rim * 1.25)))];
  for (let i = 0; i <= nx; i++) for (const side of [-1, 1]) bulb(mx - mw / 2 + rim / 2 + ((mw - rim) * i) / nx, my + side * (mh / 2 - rim / 2));
  for (let j = 1; j < ny; j++) for (const side of [-1, 1]) bulb(mx + side * (mw / 2 - rim / 2), my - mh / 2 + rim / 2 + ((mh - rim) * j) / ny);
  c.fillStyle = "#1c1210";
  fit(c, "MOVIE", (mw - 2 * rim) * 0.86, (mh - 2 * rim) * 1.02, archivo(850), "condensed", 0.12);
  c.fillText("MOVIE", mx + mh * 0.03, my + mh * 0.035);

  // Under it, the film, as its poster would.
  c.fillStyle = CREAM;
  const under = facts(year, disc);
  const top = my + mh / 2;
  const room = h - top;
  titled(c, title, mx, top + room * (under ? 0.42 : 0.5), wide ? w * 0.42 : w * 0.84, Math.min(s * (wide ? 0.105 : 0.064), room * 0.26), serif("italic bold"), "normal");
  if (!under) return;
  c.fillStyle = "#e2ae4d";
  fit(c, under, w * 0.6, Math.min(s * (wide ? 0.068 : 0.036), room * (wide ? 0.18 : 0.15)), serif("normal"), "normal", 0.06);
  c.fillText(under, mx, top + room * 0.76);
}

/** A clapperboard, open. */
function clapper(c: Context, x: number, y: number, size: number) {
  const [w, h] = [size, size * 0.6];
  const bar = size * 0.145;
  const stripes = (width: number) => {
    c.save();
    c.beginPath();
    c.roundRect(0, 0, width, bar, bar * 0.14);
    c.fillStyle = "#17120f";
    c.fill();
    c.clip();
    c.fillStyle = CREAM;
    const step = width / 6;
    for (let i = -1; i < 7; i++) {
      c.beginPath();
      c.moveTo(i * step, bar);
      c.lineTo(i * step + step * 0.5, bar);
      c.lineTo(i * step + step * 0.5 + bar * 0.8, 0);
      c.lineTo(i * step + bar * 0.8, 0);
      c.fill();
    }
    c.restore();
    c.strokeStyle = "#e2ae4d";
    c.lineWidth = size * 0.012;
    c.beginPath();
    c.roundRect(0, 0, width, bar, bar * 0.14);
    c.stroke();
  };
  c.save();
  c.translate(x, y + size * 0.1);
  c.rotate(-0.07);
  c.translate(-w / 2, -h / 2);
  c.shadowColor = "rgba(0, 0, 0, 0.55)";
  c.shadowBlur = size * 0.09;
  c.shadowOffsetY = size * 0.035;
  c.fillStyle = "#17120f";
  c.beginPath();
  c.roundRect(0, 0, w, h, size * 0.035);
  c.fill();
  c.shadowColor = "transparent";
  c.shadowBlur = c.shadowOffsetY = 0;
  const slate = c.createLinearGradient(0, bar, w * 0.4, h);
  slate.addColorStop(0, "#3a312b");
  slate.addColorStop(1, "#1d1714");
  c.fillStyle = slate;
  c.beginPath();
  c.roundRect(0, 0, w, h, size * 0.035);
  c.fill();
  c.strokeStyle = "#e2ae4d";
  c.lineWidth = size * 0.014;
  c.stroke();
  stripes(w);
  // A star where the scene and the take go.
  c.fillStyle = "#e9b754";
  c.beginPath();
  const [sx, sy, sr] = [w / 2, bar + (h - bar) * 0.51, (h - bar) * 0.36];
  for (let i = 0; i < 10; i++) {
    const [a, r] = [-Math.PI / 2 + (i * Math.PI) / 5, i % 2 ? sr * 0.42 : sr];
    c.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
  }
  c.closePath();
  c.fill();
  c.strokeStyle = "rgba(247, 232, 196, 0.55)";
  c.lineWidth = size * 0.007;
  for (const side of [0, 1])
    for (const part of [0.3, 0.53, 0.76]) {
      c.beginPath();
      c.moveTo(w * (side ? 0.72 : 0.07), bar + (h - bar) * part);
      c.lineTo(w * (side ? 0.93 : 0.28), bar + (h - bar) * part);
      c.stroke();
    }
  c.rotate(-0.3);
  c.translate(0, -bar * 1.06);
  stripes(w);
  c.fillStyle = "#e9b754";
  c.beginPath();
  c.arc(bar * 0.42, bar * 0.98, bar * 0.17, 0, 7);
  c.fill();
  c.restore();
}

// ------------------------------------------------------------------ a series'

const BARS = ["#f4f1e6", "#f7c948", "#37d3c6", "#43c465", "#d95bc7", "#ef5148", "#3d6ff0"];

function series(c: Context, w: number, h: number, { title, year, disc }: Exclude<Back, { kind: "game" }>) {
  const s = Math.min(w, h * 0.8);
  const night = c.createLinearGradient(0, 0, 0, h);
  night.addColorStop(0, "#081a33");
  night.addColorStop(0.6, "#0d3550");
  night.addColorStop(1, "#06121f");
  c.fillStyle = night;
  c.fillRect(0, 0, w, h);
  const wide = w / h > 1.2;
  const square = !wide && w / h > 0.82;
  const [x, y] = wide ? [w * 0.27, h * 0.44] : [w / 2, h * (square ? 0.28 : 0.32)];
  const set = s * (wide ? 0.58 : square ? 0.52 : 0.62);
  // What it lights, in rings, as a signal goes out.
  c.lineWidth = s * 0.012;
  for (let i = 1; i < 9; i++) {
    c.strokeStyle = `rgba(88, 226, 214, ${0.26 * (1 - i / 9)})`;
    c.beginPath();
    c.arc(x, y - set * 0.05, set * (0.36 + i * 0.15), 0, 7);
    c.stroke();
  }
  // Its legs and aerials, then the set.
  c.strokeStyle = "#d8c7a2";
  c.lineCap = "round";
  c.lineWidth = set * 0.026;
  const [tw, th] = [set, set * 0.7];
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(x + side * set * 0.03, y - th / 2);
    c.lineTo(x + side * set * 0.27, y - th / 2 - set * 0.25);
    c.stroke();
    c.beginPath();
    c.arc(x + side * set * 0.27, y - th / 2 - set * 0.25, set * 0.02, 0, 7);
    c.stroke();
    c.beginPath();
    c.moveTo(x + side * set * 0.27, y + th / 2);
    c.lineTo(x + side * set * 0.34, y + th / 2 + set * 0.1);
    c.stroke();
  }
  c.lineCap = "butt";
  c.shadowColor = "rgba(40, 230, 215, 0.55)";
  c.shadowBlur = set * 0.16;
  const wood = c.createLinearGradient(0, y - th / 2, 0, y + th / 2);
  wood.addColorStop(0, "#f7a04b");
  wood.addColorStop(1, "#c4552a");
  c.fillStyle = wood;
  c.beginPath();
  c.roundRect(x - tw / 2, y - th / 2, tw, th, set * 0.11);
  c.fill();
  c.shadowColor = "transparent";
  c.shadowBlur = 0;
  const [sx, sy, sw, sh] = [x - tw * 0.44, y - th * 0.4, tw * 0.68, th * 0.8];
  const glass = c.createRadialGradient(sx + sw / 2, sy + sh / 2, 0, sx + sw / 2, sy + sh / 2, sw * 0.62);
  glass.addColorStop(0, "#d5fff8");
  glass.addColorStop(0.55, "#4fd8cb");
  glass.addColorStop(1, "#157f8c");
  c.fillStyle = "#2a1410";
  c.beginPath();
  c.roundRect(sx - set * 0.018, sy - set * 0.018, sw + set * 0.036, sh + set * 0.036, set * 0.1);
  c.fill();
  c.save();
  c.fillStyle = glass;
  c.beginPath();
  c.roundRect(sx, sy, sw, sh, set * 0.085);
  c.fill();
  c.clip();
  c.fillStyle = "rgba(4, 50, 60, 0.13)";
  for (let line = sy; line < sy + sh; line += set * 0.02) c.fillRect(sx, line, sw, set * 0.009);
  c.fillStyle = "#0a3b49";
  c.beginPath();
  const [px, py, pr] = [sx + sw / 2, sy + sh / 2, sh * 0.25];
  c.moveTo(px - pr * 0.72, py - pr);
  c.lineTo(px + pr, py);
  c.lineTo(px - pr * 0.72, py + pr);
  c.closePath();
  c.lineWidth = pr * 0.3;
  c.strokeStyle = "#0a3b49";
  c.stroke();
  c.fill();
  c.restore();
  const panel = x + tw * 0.37;
  for (const [at, r] of [[-0.24, 0.058], [-0.02, 0.058]] as const) {
    c.fillStyle = "#fbe7c6";
    c.beginPath();
    c.arc(panel, y + th * at, set * r, 0, 7);
    c.fill();
    c.strokeStyle = "#6b2c14";
    c.lineWidth = set * 0.016;
    c.beginPath();
    c.moveTo(panel, y + th * at);
    c.lineTo(panel + set * r * 0.55, y + th * at - set * r * 0.6);
    c.stroke();
  }
  c.fillStyle = "#6b2c14";
  for (let i = 0; i < 4; i++) c.fillRect(panel - set * 0.055, y + th * (0.17 + i * 0.06), set * 0.11, set * 0.016);

  // Its name, printed as a test card out of step.
  const [tx, tr] = wide ? [w * 0.735, w * 0.44] : [w / 2, Math.min(w * 0.84, h * 0.62)];
  const ty = h * (wide ? 0.26 : square ? 0.59 : 0.645);
  const size = fit(c, "SERIES", tr, s * 0.21, archivo(900), "normal", 0.02);
  c.globalCompositeOperation = "lighter";
  for (const [dx, color] of [[-0.035, "#ff2d63"], [0, "#19d18f"], [0.035, "#2f6bff"]] as const) {
    c.fillStyle = color;
    c.fillText("SERIES", tx + dx * size, ty);
  }
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#fff";
  c.fillText("SERIES", tx, ty);

  // Episode after episode: little frames, one behind another in time.
  const frames = 5;
  const gap = tr / frames;
  const ey = ty + size * 0.62 + gap * 0.36;
  for (let i = 0; i < frames; i++) {
    const [fx, fw, fh] = [tx - tr / 2 + gap * (i + 0.5), gap * 0.84, gap * 0.5];
    c.fillStyle = i ? "rgba(120, 235, 225, 0.16)" : "#4fd8cb";
    c.strokeStyle = "rgba(140, 245, 235, 0.75)";
    c.lineWidth = s * 0.005;
    c.beginPath();
    c.roundRect(fx - fw / 2, ey - fh / 2, fw, fh, fh * 0.2);
    c.fill();
    c.stroke();
    c.fillStyle = i ? "#c9fbf5" : "#06262f";
    fit(c, `E${i + 1}`, fw * 0.8, fh * 0.52, archivo(800));
    c.fillText(`E${i + 1}`, fx, ey + fh * 0.04);
  }

  // Colour bars along the bottom, and the series over them.
  const strip = Math.min(w, h) * 0.05;
  BARS.forEach((color, i) => {
    c.fillStyle = color;
    c.fillRect((w * i) / BARS.length, h - strip, w / BARS.length + 1, strip);
  });
  const top = ey + gap * 0.3;
  const room = Math.min(h - strip - top, s * (wide ? 0.56 : 0.42));
  const under = facts(year, disc);
  c.fillStyle = "#fff";
  titled(c, title, tx, top + room * (under ? 0.4 : 0.5), tr, Math.min(s * (wide ? 0.115 : 0.066), room * 0.27), archivo(750), "normal");
  if (!under) return;
  c.fillStyle = "#7ee9df";
  fit(c, under, tr, Math.min(s * (wide ? 0.07 : 0.038), room * (wide ? 0.2 : 0.16)), archivo(600), "normal", 0.04);
  c.fillText(under, tx, top + room * 0.78);
}
