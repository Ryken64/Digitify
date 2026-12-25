import { compose, easeBack, light, mat4, mix, multiply, type Mat4, type Vec3 } from "./math";
import { Material, type Part, type Renderer, type Shade } from "./renderer";
import type { Back, Spine } from "./backs";
import { spineColors } from "../../../lib/color";
import type { Picture, Print } from "./textures";

/**
 * What the library's things are made of in Big Picture (D-390): a game in its case, a book that opens,
 * an album with its disc, a photo's print, a video's little screen, a collection's cube. Each is built
 * from a few rounded slabs and discs around its cover, in the size of its place on the page.
 */

export type Kind = "case" | "box" | "film" | "book" | "jewel" | "disc" | "record" | "photo" | "screen" | "cube" | "fan" | "block" | "stand";

export interface ThingSpec {
  /** The same thing wherever it's shown (`item:12`, `game:5`): from one screen to the next it goes on. */
  id: string;
  kind: Kind;
  print: Print;
  /** What its back says it is: a console's game, a film, a series (D-401). Only what's large on the page is seen from there. */
  back?: Back;
  /** What its spine says, on what's large on the page (D-405). */
  spine?: Spine;
  /** More covers, for what holds several (a collection's sides, a playlist's cases). */
  prints?: Print[];
  /** What stands in front of a shortcut's block, three at a time. */
  things?: ThingSpec[];
  /** Its plastic, cloth or frame. */
  color?: string | null;
  /** Width to height; without it, its whole place. */
  aspect?: number;
  /** The light on it, when it isn't the page's own. */
  tint?: string;
  /** Large on the page: its cover at full size. */
  big?: boolean;
  /** Stays as it does when chosen: a book open, a disc out. */
  open?: boolean;
  /** Its disc turns. */
  spinning?: boolean;
  /** Doesn't turn as others do when chosen: what has words over it. */
  flat?: boolean;
  /** Swells on the song's beats (D-383). */
  beat?: boolean;
  /** Large on its own page, over a ring of little cubes going round. */
  plinth?: boolean;
}

/** Where a thing is this moment, and how it holds itself. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  alpha: number;
  lit: number;
  dim: number;
  sweep: number;
  /** A book's cover or a case's disc, 0 closed to 1. */
  open: number;
  /** A disc's angle, a cube's. */
  turn: number;
  tint: Vec3;
}

/** An album's case: how much of it its hinge takes, and what shows around its booklet. */
const HINGE = 0.075;
const MARGIN = 0.012;
/** How much of its width a disc comes out of its sleeve: far where there's room for it (alone on its page), a little in a row of others. */
const OUT = { alone: 0.5, among: 0.27 };
/** The disc's half and the sleeve's, in the sleeve's widths. */
const DISC = 0.44;
/** How far past its right edge a thing goes once it's open, in its widths: the place to leave for it. */
export function reachOf(spec: Pick<ThingSpec, "kind" | "big">): number {
  const out = spec.big ? OUT.alone : OUT.among;
  return spec.kind === "jewel" || spec.kind === "record" ? out + DISC - 0.5 : 0;
}

/** How far its disc's middle goes from the sleeve's, in its widths; none, for what has no disc. */
export const reachOut = (spec: Pick<ThingSpec, "kind" | "big">) => (reachOf(spec) ? (spec.big ? OUT.alone : OUT.among) : 0);

/** The size a thing takes in its place. */
export function fitted(spec: ThingSpec, w: number, h: number): [number, number] {
  const aspect = spec.aspect;
  if (!aspect) return [w, h];
  const width = Math.min(w, h * aspect);
  return [width, width / aspect];
}

/** How far it goes from its middle once it's chosen, in parts of its width (and height): what its frame goes around. */
export function extentOf(spec: ThingSpec): { left: number; right: number; high: number } {
  if (spec.kind === "fan") return { left: 0.55, right: 0.55, high: 0.47 };
  if (spec.kind === "cube") return { left: 0.53, right: 0.53, high: 0.485 };
  if (spec.kind === "stand") return { left: 0.525, right: 0.525, high: 0.5 };
  return { left: 0.5, right: 0.5 + reachOf(spec), high: 0.5 };
}

/** What goes around the print of each kind: its frame, its hinge; in parts of its shorter side, across and down. */
const AROUND: Partial<Record<Kind, [number, number]>> = { case: [0.04, 0.04], film: [0.04, 0.04], photo: [0.09, 0.09], screen: [0.09, 0.09], jewel: [HINGE + MARGIN * 1.5, MARGIN * 2.4] };
/** The shape a thing has for the cover on it to keep its own (D-398): its frame is around it, not over it. */
export function bodyOf(kind: Kind, aspect: number): number {
  const [across, down] = AROUND[kind] ?? [0, 0];
  const wide = aspect * (1 - down) + across;
  return wide >= 1 ? wide : aspect / (1 - across + aspect * down);
}
/** An album's case, around its square cover. */
export const JEWEL = bodyOf("jewel", 1);

/**
 * The part of a picture that shows in a place, framed as the user has it (D-184, D-347) in its own shape. A
 * place of another shape (a collection's square side) has it whole, on a card of its colour (D-398, D-405).
 */
function cropOf(picture: Picture, w: number, h: number, of?: Print | null): Pick<Part, "crop" | "whole" | "box"> {
  const own = of?.box && Math.abs(of.box / (w / h) - 1) > 0.02 ? of.box : w / h;
  // Its box in the place: how much of it, across and down.
  const [bw, bh] = [Math.min(1, own / (w / h)), Math.min(1, w / h / own)];
  const [boxW, boxH] = [w * bw, h * bh];
  const part = (ww: number, hh: number, s: number, zoom: number, x: number, y: number): [number, number, number, number] => {
    const [sx, sy] = [ww / (picture.width * s) / zoom, hh / (picture.height * s) / zoom];
    return [sx, sy, (1 - sx) * x, (1 - sy) * y];
  };
  const view = of?.view;
  const [x, y, zoom] = [(view?.x ?? 50) / 100, (view?.y ?? 50) / 100, view?.zoom ?? 1];
  const [byW, byH] = [boxW / picture.width, boxH / picture.height];
  const fit = view ? view.fit === "fit" : !!of?.whole && Math.abs(picture.width / picture.height / own - 1) > 0.06;
  const crop = part(boxW, boxH, fit ? Math.min(byW, byH) : Math.max(byW, byH), zoom, x, y);
  if (!fit && bw === 1 && bh === 1) return { crop };
  const [ox, oy] = [(1 - bw) / 2, (1 - bh) / 2];
  return {
    crop: [crop[0] / bw, crop[1] / bh, crop[2] - (crop[0] * ox) / bw, crop[3] - (crop[1] * oy) / bh],
    whole: true,
    box: [ox, oy],
  };
}

const [WHOLE, A, B, C, D, K] = [mat4(), mat4(), mat4(), mat4(), mat4(), mat4()];
/** How long a shortcut shows each three of what it holds, in seconds, and how long one takes to turn into the next. */
const CHANGE = 8;
const SWAP = 0.62;
/** How large it is while it does: down to nothing, then up as the next one, a little past and back. Never turning, so it goes through nothing beside it. */
const swapped = (t: number) => (t < 0.38 ? 1 - (t / 0.38) ** 2 : easeBack((t - 0.38) / 0.62, 1.7));
/** The colour of a thing's paper: its cover's, dark enough for white words. */
const papers = new Map<string, Vec3>();
function paperOf(color: string | null | undefined): Vec3 {
  const key = color ?? "";
  let paper = papers.get(key);
  if (!paper) papers.set(key, (paper = light(spineColors(color ?? null).background)));
  return paper;
}
const METAL: Vec3 = [0.62, 0.65, 0.7];
const BLACK: Vec3 = [0.012, 0.012, 0.016];
/** The tiles' picture is square. */
const TILES = { width: 512, height: 512 } as Picture;
const PAPER: Vec3 = [0.80, 0.76, 0.67];

function at(out: Mat4, parent: Mat4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1): Mat4 {
  return multiply(out, parent, compose(B, x, y, z, rx, ry, rz, s));
}

/** Draws a thing: what's solid of it, or (`clear`, once everything solid is there) its clear plastic. */
export function drawThing(r: Renderer, spec: ThingSpec, pose: Pose, clear: boolean, clip?: Picture | null) {
  const [w, h] = fitted(spec, pose.w, pose.h);
  if (w < 2 || h < 2 || pose.alpha <= 0.004) return;
  compose(WHOLE, pose.x, pose.y, pose.z, pose.rx, pose.ry, pose.rz, pose.scale);
  draw(r, WHOLE, spec, w, h, pose, clear, clip);
}

/** One thing, as `M` places it, `w` by `h`. */
function draw(r: Renderer, M: Mat4, spec: ThingSpec, w: number, h: number, pose: Pose, clear: boolean, clip?: Picture | null) {
  const shade: Shade = { alpha: pose.alpha, lit: pose.lit, dim: pose.dim, sweep: pose.sweep, tint: pose.tint };
  const big = !!spec.big || w * r.ratio * pose.scale > 420;
  const print = (of: Print | undefined, pw: number, ph: number) => {
    // Drawn sharp however much closer it's framed (D-257).
    const picture = clip ?? r.pictures.of(of, big || pw * r.ratio * pose.scale * (of?.view?.zoom ?? 1) > 420, of?.box ?? pw / ph);
    return picture ? { print: picture, mat: paperOf(r.pictures.colorOf(of) ?? spec.color), ...cropOf(picture, pw, ph, clip ? null : of) } : { print: null };
  };
  const own = r.pictures.colorOf(spec.print) ?? spec.color;
  const paper = paperOf(own);
  const spineOf = (thick: number) => (big && spec.spine ? r.pictures.spine({ ...spec.spine, color: own }, h / thick) : null);
  const back = big && spec.back ? r.pictures.back(spec.back, w / h) : null;
  const small = Math.min(w, h);
  const color = light(spec.color, [0.03, 0.035, 0.05]);
  switch (spec.kind) {
    case "case":
    case "film":
    case "box": {
      if (clear) return;
      const card = spec.kind === "box";
      const d = small * (card ? 0.15 : spec.kind === "film" ? 0.085 : 0.105);
      const inset = card ? 0 : Math.max(1.2, small * 0.02);
      r.part(
        "slab",
        M,
        w / 2,
        h / 2,
        d / 2,
        { material: card ? Material.Board : Material.Cover, color: card ? paper : color, color2: paper, spine: spineOf(card ? d : d * 0.8), gloss: card ? 0.16 : 0.5, radius: Math.max(2, small * (card ? 0.012 : 0.026)), bevel: Math.max(1.3, small * (card ? 0.009 : 0.013)), inset, back, ...print(spec.print, w - 2 * inset, h - 2 * inset) },
        shade,
      );
      return;
    }
    case "book": {
      if (clear) return;
      const t = Math.min(small * 0.17, 90);
      const board = Math.max(1.1, small * 0.013);
      // Its spring goes a little past shut: the cover stays on the pages, not into them.
      const open = Math.max(0, pose.open) * 0.62;
      const bevel = board * 0.45;
      const cover = print(spec.print, w, h);
      const cloth = paper;
      r.part("slab", at(A, M, 0, 0, -t / 2 + board / 2), w / 2, h / 2, board / 2, { material: Material.Board, color: cloth, gloss: 0.14, radius: small * 0.012, bevel }, shade);
      r.part("slab", at(A, M, -w * 0.008, 0, 0), w / 2 - w * 0.018, h / 2 - small * 0.018, t / 2 - board, { material: Material.Pages, color: PAPER, color2: PAPER, radius: 1, bevel: 0.5 }, shade);
      // The spine, then the front board on its hinge.
      r.part("slab", at(A, M, -w / 2 + board * 0.4, 0, 0), board * 0.9, h / 2, t / 2, { material: Material.Board, color: cloth, gloss: 0.18, radius: board * 0.8, bevel: board * 0.7, spine: spineOf(t) }, shade);
      compose(C, -w / 2, 0, t / 2 - board / 2, 0, -open, 0, 1);
      multiply(D, M, C);
      r.part("slab", at(A, D, w / 2, 0, 0), w / 2, h / 2, board / 2, { material: Material.Board, color: cloth, color2: cloth, gloss: 0.2, radius: small * 0.012, bevel, bend: open * 0.05, ...cover }, shade);
      return;
    }
    case "jewel":
      return jewel(r, M, spec.print, w, h, pose, shade, clear, print, spec.big ? OUT.alone : OUT.among, back);
    case "fan": {
      const list = [spec.print, ...(spec.prints ?? [])].slice(0, 3);
      const size = 0.8;
      const spread = 1 + pose.lit * 0.3;
      for (let i = list.length - 1; i >= 0; i--) {
        compose(D, (i - (list.length - 1) / 2) * w * 0.07 * spread, -i * h * 0.012 + h * 0.012, -i * small * 0.1, 0, 0, -(i - (list.length - 1) / 2) * 0.075 * spread, size);
        multiply(D, M, D);
        jewel(r, D, list[i], w, h / JEWEL, { ...pose, open: i === 0 ? pose.open : 0 }, shade, clear, print, OUT.among);
      }
      return;
    }
    case "disc": {
      if (clear) return;
      // With nothing printed on it, it's all metal, of its colour: a disc in the drive (D-406).
      const bare = !spec.print.key && !spec.print.title && !clip;
      r.part("disc", M, small / 2, small / 2, small * 0.009, { material: Material.Disc, color: color, color2: bare ? color : METAL, gloss: 0.6, radius: small * 0.06, turn: pose.turn, ...(bare ? {} : print(spec.print, small, small)) }, shade);
      return;
    }
    case "record": {
      if (clear) return;
      const d = Math.max(2, small * 0.035);
      const out = 0.1 + ((spec.big ? OUT.alone : OUT.among) - 0.1) * pose.open;
      r.part("disc", at(A, M, out * w, 0, -d * 0.7), small * DISC, small * DISC, 1.1, { material: Material.Record, color: BLACK, color2: color, radius: small * 0.016, turn: pose.turn, ...print(spec.print, 1, 1) }, shade);
      r.part("slab", M, w / 2, h / 2, d / 2, { material: Material.Board, color: paper, color2: paper, gloss: 0.22, radius: 2, bevel: 0.9, ...print(spec.print, w, h) }, shade);
      return;
    }
    case "photo": {
      if (clear) return;
      const inset = Math.max(3, small * 0.045);
      r.part("slab", M, w / 2, h / 2, Math.max(1.4, small * 0.012), { material: Material.Photo, color: [0.82, 0.81, 0.78], gloss: 0.06, radius: Math.max(1.5, small * 0.012), bevel: 0.8, inset, ...print(spec.print, w - 2 * inset, h - 2 * inset) }, shade);
      return;
    }
    case "screen": {
      if (clear) return;
      const inset = Math.max(3, small * 0.045);
      const d = small * 0.13;
      r.part("slab", M, w / 2, h / 2, d / 2, { material: Material.Screen, color: [0.022, 0.024, 0.032], gloss: 0.55, radius: small * 0.07, bevel: small * 0.03, inset, ...print(spec.print, w - 2 * inset, h - 2 * inset) }, shade);
      return;
    }
    case "cube": {
      if (clear) return;
      // Turning, its corners stay in its own room.
      const s = small * 0.33;
      compose(C, 0, -small * 0.01, 0, 0.42, 0.62 + pose.turn, 0, 1);
      multiply(D, M, C);
      const list = [spec.print, ...(spec.prints ?? [])];
      r.part("slab", D, s, s, s, { material: Material.Plastic, color: mixed(color, pose.tint, 0.4), gloss: 0.6, radius: s * 0.13, bevel: s * 0.13 }, shade);
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        // Only the sides turned this way.
        if (Math.cos(angle + 0.62 + pose.turn + pose.ry) < -0.05) continue;
        compose(C, Math.sin(angle) * (s + 0.3), 0, Math.cos(angle) * (s + 0.3), 0, angle, 0, 1);
        multiply(A, D, C);
        r.part("slab", A, s * 0.87, s * 0.87, 0.8, { material: Material.Board, color: color, gloss: 0.4, radius: s * 0.06, bevel: 0.4, ...print(list[i % list.length], s, s) }, shade);
      }
      compose(C, 0, s + 0.3, 0, -Math.PI / 2, 0, 0, 1);
      multiply(A, D, C);
      r.part("slab", A, s * 0.87, s * 0.87, 0.8, { material: Material.Board, color: color, gloss: 0.4, radius: s * 0.06, bevel: 0.4, ...print(list[(list.length > 4 ? 4 : list.length - 1) % list.length], s, s) }, shade);
      return;
    }
    case "stand": {
      const d = small * 0.11;
      const face = spec.print.key ? print(spec.print, w, h) : { print: r.pictures.tiles(spec.color ?? "#5b62d6"), ...cropOf(TILES, w, h, null) };
      if (!clear) r.part("slab", at(A, M, 0, 0, -d * 0.5 - small * 0.06), w / 2, h / 2, d / 2, { material: Material.Board, color: [color[0] * 0.55, color[1] * 0.55, color[2] * 0.55], gloss: 0.55, radius: small * 0.1, bevel: Math.max(2, small * 0.03), ...face }, shade);
      const all = spec.things ?? [];
      const n = Math.min(3, all.length);
      if (!n) return;
      const lean = r.lean(M[12], M[13]);
      // The three move on through what there is, each turning into its next one, a touch after the one on its left.
      for (const i of n === 3 ? [0, 2, 1] : n === 2 ? [0, 1] : [0]) {
        const side = i - (n - 1) / 2;
        const t = pose.turn - i * 0.11;
        const set = Math.floor(t / CHANGE);
        const swap = all.length > 3 && t > 0 ? Math.min(1, (t - set * CHANGE) / SWAP) : 1;
        // The next one's cover is asked for in time to be there by its turn.
        if (all.length > 3 && !clear && t - set * CHANGE > CHANGE - 3) r.pictures.of(all[((set + 1) * 3 + i) % all.length].print, false);
        const grown = swapped(swap);
        if (grown < 0.02) continue;
        const shown = all[(((swap < 0.38 ? set - 1 : set) * 3 + i) % all.length + all.length) % all.length];
        const [tw, th] = fitted(shown, w * (n === 1 ? 0.62 : 0.47), h * ((shown.aspect ?? 1) > 1.2 ? 0.5 : (shown.aspect ?? 1) > 0.9 ? 0.58 : 0.72) * (n > 1 && side === 0 ? 1.07 : 1));
        const spread = 1 + 0.3 * pose.lit;
        const tilt = -side * 0.11 * spread;
        // Coming straight toward the eye, and never past their stand's own edges: what's beside it is another's.
        const near = small * ((side === 0 ? 0.16 : 0.05) + 0.12 * pose.lit);
        const aside = Math.min(w * 0.215 * spread, Math.max(0, w * 0.488 - (tw / 2) * Math.cos(tilt) - (th / 2) * Math.abs(Math.sin(tilt))));
        compose(K, side * aside + lean[0] * near, h * (side === 0 || n < 3 ? 0.015 : -0.025) + h * 0.045 * pose.lit + lean[1] * near, near, 0.03, -side * 0.12, tilt, grown);
        multiply(K, M, K);
        draw(r, K, shown, tw, th, { ...pose, open: 0, turn: 0 }, clear);
      }
      return;
    }
    case "block": {
      if (clear) return;
      const d = Math.min(small * 0.2, 46);
      r.part("slab", at(A, M, 0, 0, -d / 2), w / 2, h / 2, d / 2, { material: Material.Board, color: color, color2: color, gloss: 0.42, radius: small * 0.1, bevel: Math.max(2, small * 0.035), ...print(spec.print, w, h) }, shade);
      return;
    }
  }
}

const mixed = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** An album's case: its dark tray, the booklet, the clear lid, and the disc that slides out of it. */
function jewel(r: Renderer, m: Mat4, of: Print, w: number, h: number, pose: Pose, shade: Shade, clear: boolean, print: (of: Print | undefined, w: number, h: number) => Pick<Part, "print" | "mat" | "crop" | "whole" | "box">, out: number, back: Picture | null = null) {
  const small = Math.min(w, h);
  const d = small * 0.075;
  const hinge = small * HINGE;
  const margin = Math.max(1, small * MARGIN);
  if (clear) {
    r.part("slab", m, w / 2, h / 2, d / 2, { material: Material.Clear, color: [0.6, 0.7, 0.8], radius: small * 0.012, bevel: Math.max(0.8, small * 0.01) }, shade);
    return;
  }
  // Put away, it's all behind the booklet, clear of the hinge: nothing of it shows as it goes, and it never
  // springs past there.
  const slid = Math.max(0, pose.open);
  if (slid > 0.002) {
    const cover = print(of, 1, 1);
    r.part("disc", at(A, m, mix(hinge / 2, w * out, slid), 0, 0), small * DISC, small * DISC, small * 0.005, { material: Material.Disc, color: [0.6, 0.62, 0.68], color2: METAL, gloss: 0.6, radius: small * 0.062, turn: pose.turn, ...cover }, shade);
  }
  r.part("slab", at(A, m, 0, 0, -d * 0.27), w / 2 - margin, h / 2 - margin, d * 0.2, { material: back ? Material.Board : Material.Plastic, color: BLACK, gloss: 0.5, radius: 2, bevel: 0.8, back }, shade);
  r.part("slab", at(A, m, -w / 2 + hinge / 2, 0, d * 0.05), hinge / 2 - margin, h / 2 - margin * 1.5, d * 0.3, { material: Material.Plastic, color: [0.02, 0.02, 0.026], gloss: 0.6, radius: 1.5, bevel: 0.8 }, shade);
  const [pw, ph] = [w - hinge - margin * 1.5, h - margin * 2.4];
  r.part("slab", at(A, m, hinge / 2, 0, d * 0.3), pw / 2, ph / 2, 0.7, { material: Material.Board, color: BLACK, color2: BLACK, gloss: 0.26, radius: 1, bevel: 0.4, ...print(of, pw, ph) }, shade);
}
