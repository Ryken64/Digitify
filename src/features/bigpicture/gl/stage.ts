import { pulse, type PulseFrame } from "../../../lib/music/pulse";
import { Blocks, type BlocksSpec } from "./blocks";
import { Cube } from "./cube";
import { icon, type IconName } from "./glyphs";
import { approach, clamp, compose, easeInOut, hash, light, mat4, mix, mix3, smooth, Spring, type Vec3 } from "./math";
import { PieceList } from "./pieces";
import { FRAME_REACH, PaneList, Renderer, type Through } from "./renderer";
import { lightOf, toward, type Face, type Section } from "./sections";
import type { Picture } from "./textures";
import { drawThing, extentOf, fitted, reachOf, reachOut, type Pose, type ThingSpec } from "./things";
import { Visual, type VisualSpec } from "./visual";

/**
 * Big Picture's stage (D-390): one picture behind the whole page, where everything the page shows has
 * its body. The page stays the truth: it lays out real buttons, which the controller, the cursor and the
 * mouse use, and each one that has a body leaves it a place (`add`); every frame the stage looks where
 * those places are and draws the things there, coming, floating, chosen, pressed and leaving on springs
 * of their own. One stage for the app, kept while Big Picture is on (a book read in between, too).
 */

/** A pane of glass under something that's pressed or read. */
export interface PaneSpec {
  color?: string;
  /** How much of its colour it's filled with, 0 to 1. */
  full?: number;
  /** Its corners, in the page's units; `round` for a pill. */
  radius?: number | "round";
  thick?: number;
  /** On: what's switched on, the tab one is in. */
  on?: boolean;
  /** Never lights up, whatever's chosen. */
  quiet?: boolean;
  /** The frame goes around it, though there's a thing on it. */
  frame?: boolean;
  /** Hardly lets anything through: what opens over the page. */
  solid?: boolean;
  alpha?: number;
}

export interface Body {
  thing?: ThingSpec;
  pane?: PaneSpec;
  /** A figure, bars, a calendar: made of little cubes. */
  blocks?: BlocksSpec;
  /** The music's effects, around its place. */
  visual?: VisualSpec;
  /** A video's clip, asked for once it's been chosen a moment (D-179). */
  clip?: () => Promise<string | null>;
}

/** How what's new on the page arrives, and what leaves it goes. */
export type Passage = "cube" | "left" | "right" | "deeper" | "back" | "pop";

type Entrance = Passage | "over" | "none";

class Scroller {
  at = 0;
  to = 0;
  private set = 0;
  box: DOMRect;
  moving = false;
  /** It's elsewhere than a moment ago, or holds more or less: all that's on it has to be looked at again (D-404). */
  shifted = true;
  private was = [0, 0, 0, 0];
  readonly wheel: (event: WheelEvent) => void;
  constructor(
    readonly el: HTMLElement,
    readonly axis: "x" | "y",
  ) {
    this.at = this.to = this.set = this.read();
    this.box = el.getBoundingClientRect();
    this.wheel = (event) => {
      const across = Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey;
      if (event.ctrlKey || (axis === "x") !== across) return;
      const most = this.most();
      if (most <= 1) return;
      const delta = (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? el.clientHeight : 1) * (across ? event.deltaX || event.deltaY : event.deltaY);
      event.preventDefault();
      event.stopPropagation();
      this.to = clamp(this.to + delta, 0, most);
      stage.wake();
    };
    el.addEventListener("wheel", this.wheel, { passive: false });
  }
  private read() {
    return this.axis === "x" ? this.el.scrollLeft : this.el.scrollTop;
  }
  most() {
    return this.axis === "x" ? this.el.scrollWidth - this.el.clientWidth : this.el.scrollHeight - this.el.clientHeight;
  }
  step(dt: number, calm: boolean) {
    const now = this.read();
    // Moved by something else (a key, a finger): it goes on from there.
    if (Math.abs(now - this.set) > 1.5) this.at = this.to = now;
    const before = this.at;
    this.at = calm ? this.to : approach(this.at, this.to, 12.5, dt);
    if (Math.abs(this.at - this.to) < 0.35) this.at = this.to;
    this.moving = Math.abs(this.at - before) > 0.01;
    if (this.moving) {
      if (this.axis === "x") this.el.scrollLeft = this.at;
      else this.el.scrollTop = this.at;
    }
    this.set = this.read();
    this.box = this.el.getBoundingClientRect();
    const is = [this.set, this.most(), this.box.x, this.box.y];
    this.shifted = this.moving || is.some((n, i) => Math.abs(n - this.was[i]) > 0.5);
    this.was = is;
    this.edges();
  }
  /** Faded edges where there's more that way, the same on the page as on the stage. */
  private last = "";
  fadeA = 0;
  fadeB = 0;
  private edges() {
    const fade = Number(this.el.dataset.bpFade ?? 0) * stage.unit;
    this.fadeA = Math.min(fade, Math.max(0, this.set));
    this.fadeB = Math.min(fade, Math.max(0, this.most() - this.set));
    const now = `${this.fadeA.toFixed(0)} ${this.fadeB.toFixed(0)}`;
    if (now === this.last) return;
    this.last = now;
    this.el.style.setProperty("--fade-a", `${this.fadeA.toFixed(0)}px`);
    this.el.style.setProperty("--fade-b", `${this.fadeB.toFixed(0)}px`);
  }
  stop() {
    this.el.removeEventListener("wheel", this.wheel);
  }
}

const poseOf = (): Pose => ({ x: 0, y: 0, z: 0, w: 0, h: 0, rx: 0, ry: 0, rz: 0, scale: 1, alpha: 0, lit: 0, dim: 1, sweep: 0, open: 0, turn: 0, tint: [1, 1, 1] });

export class Anchor {
  /** What's chosen with it: the button it's in. */
  readonly host: HTMLElement | null;
  readonly layer: number;
  readonly down: HTMLElement | null;
  readonly across: HTMLElement | null;
  readonly seed: number;
  near = false;
  seen = false;
  x = 0;
  y = 0;
  w = 0;
  h = 0;
  since = 0;
  delay = 0;
  entrance: Entrance = "none";
  start: Pose | null = null;
  readonly come = new Spring(0, 1, 120, 17.5);
  readonly lit = new Spring(0, 0, 190, 21);
  readonly press = new Spring(0, 0, 330, 19);
  readonly open = new Spring(0, 0, 90, 14);
  readonly twist = new Spring(0, 0, 58, 8.5);
  readonly on = new Spring(0, 0, 220, 26);
  chosenAt = -1;
  turned = 0;
  speed = 0;
  /** Turned by hand on its page. */
  hand = 0;
  /** Turned over, or back, all at once (D-401). */
  readonly over = new Spring(0, 0, 46, 12.5);
  readonly pose = poseOf();
  blocks: Blocks | null = null;
  visual: Visual | null = null;
  video: HTMLVideoElement | null = null;
  private asked = false;
  /** Its marks on the page, kept at its corner as it moves. */
  marks: HTMLElement | null;
  marked = "";

  constructor(
    readonly el: HTMLElement,
    public body: Body,
    seed: number,
  ) {
    this.host = el.closest<HTMLElement>("[data-bp-focus]");
    this.layer = el.closest("[data-bp-layer]") ? 1 : 0;
    this.down = el.closest<HTMLElement>('[data-bp-scroll="y"]');
    this.across = el.closest<HTMLElement>('[data-bp-scroll="x"]');
    this.seed = seed;
    this.marks = el.querySelector<HTMLElement>(".bp-marks");
  }

  update(body: Body) {
    this.body = body;
    const marks = this.el.querySelector<HTMLElement>(".bp-marks");
    if (marks !== this.marks) this.marked = "";
    this.marks = marks;
    stage.wake();
  }

  /** The video's clip while it's chosen (D-179). */
  clip(chosen: boolean, now: number): Picture | null {
    const ask = this.body.clip;
    if (!ask) return null;
    if (!chosen || stage.light) {
      if (this.video) {
        this.video.pause();
        this.video.removeAttribute("src");
        this.video.load();
        this.video = null;
      }
      this.asked = false;
      return null;
    }
    // What's large on its page plays it once it has settled there.
    if (!this.asked && now - (this.chosenAt >= 0 ? this.chosenAt : this.since + 0.5) > 0.45) {
      this.asked = true;
      void ask().then((url) => {
        if (!url || !this.asked) return;
        const video = document.createElement("video");
        Object.assign(video, { crossOrigin: "anonymous", muted: true, loop: true, playsInline: true, src: url });
        this.video = video;
        video.play().catch(() => {});
      });
    }
    return this.video && this.video.readyState >= 2 ? stage.pictureOf(this.video) : null;
  }

  remove() {
    this.clip(false, 0);
    stage.gone(this);
  }
}

interface Ghost {
  id: string;
  spec: ThingSpec | null;
  pane: { spec: PaneSpec; pose: Pose } | null;
  pose: Pose;
  layer: number;
  to: Passage;
  at: number;
  lasts: number;
  delay: number;
}

/** The eye's distance from the page, in screens' heights. */
const FAR = 1.6;
const BANDS = new Float32Array(24);
const M = mat4();

class Stage {
  renderer: Renderer | null = null;
  /** Whether this computer can draw it; without, the page shows its covers flat. */
  ok = true;
  readonly cube = new Cube();
  private host: HTMLElement | null = null;
  private raf = 0;
  private last = 0;
  private anchors = new Set<Anchor>();
  private scrollers = new Map<HTMLElement, Scroller>();
  private ghosts: Ghost[] = [];
  private count = 0;
  width = 1;
  height = 1;
  unit = 1;
  calm = false;
  light = false;
  private scale = 1;
  private slow = 0;
  private lastTouch = 0;
  private skip = 0;

  private chosen: HTMLElement | null = null;
  private frameBox = { x: new Spring(0, 0, 260, 27), y: new Spring(0, 0, 260, 27), w: new Spring(60, 60, 260, 27), h: new Spring(60, 60, 260, 27), r: 10, alpha: 0 };
  private frameSet = false;
  /** Where the page shows what's chosen: the frame stays in there with it. */
  private framed: Through | null = null;
  private moved: [number, number] = [0, 0];

  private section: Section = "home";
  private tint: Vec3 = lightOf("home");
  private own: Vec3 | null = null;
  private arrival: { how: Passage; at: number } = { how: "pop", at: -10 };
  private overlay = new Spring(0, 0, 160, 24);
  private rings = new Float32Array(32);
  private ring = 0;
  private eye: [number, number] = [0, 0];
  private pointer: { x: number; y: number; at: number } = { x: 0, y: 0, at: -99 };
  private fade = 1;
  private flash = 0;
  /** The ring under what's large, thrown out as a game starts: 1 to 0. */
  private flare = 0;
  private grid = 1;
  private there = 1;
  private spread = 0;
  private music = 0;
  private bands: Float32Array = BANDS;
  /** What the song does right now, and how much it swells on its beat. */
  private heard: PulseFrame | null = null;
  private swell = 0;
  private unhear: (() => void) | null = null;
  private sheet: { id: string; keys: string[] } = { id: "none", keys: [] };
  private readonly dust = Array.from({ length: 90 }, (_, i) => [hash(i) - 0.5, hash(i + 0.31) - 0.5, hash(i + 0.67), hash(i + 0.11)]);
  /** How much of each speck there is: none behind words. */
  private readonly free = new Float32Array(90);
  private readonly words: number[] = [];
  private wordsAt = -9;
  private readonly watchers = new Set<() => void>();
  /** Not drawing (a game in front); or stopped at a moment, to look at it (development only). */
  private held: boolean | number = false;
  private listening = false;

  // ------------------------------------------------------------------ on and off the page

  /** Puts the stage behind a page; returns what takes it off. */
  attach(host: HTMLElement): () => void {
    this.host = host;
    if (!this.renderer && this.ok) this.make();
    if (this.renderer) {
      host.prepend(this.renderer.canvas);
      this.settle();
      this.last = performance.now();
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(this.frame);
    } else if (!this.ok) {
      this.last = performance.now();
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(this.plain);
    }
    if (!this.listening) {
      this.listening = true;
      window.addEventListener("pointermove", this.point, { passive: true });
      window.addEventListener("keydown", this.wake, { passive: true });
      window.addEventListener("pointerdown", this.wake, { passive: true });
      document.addEventListener("visibilitychange", this.wake);
    }
    this.unhear ??= pulse.subscribe((frame) => {
      this.heard = frame;
      this.music = frame.presence;
      this.bands = frame.bands;
      if (frame.playing && frame.sinceBeat < 0.05 && frame.beat > 0.55) this.beat = frame.beat;
    });
    return () => {
      if (this.host !== host) return;
      cancelAnimationFrame(this.raf);
      this.unhear?.();
      this.unhear = null;
      this.renderer?.canvas.remove();
      this.host = null;
    };
  }
  private beat = 0;

  private make() {
    const canvas = document.createElement("canvas");
    canvas.className = "bp-stage";
    canvas.setAttribute("aria-hidden", "true");
    try {
      this.renderer = new Renderer(canvas, this.wake);
    } catch (error) {
      console.warn("Big Picture can't draw in 3D here:", error);
      this.ok = false;
      this.booting?.ready();
      this.booting = null;
      document.documentElement.classList.add("bp-flat");
      this.watchers.forEach((watcher) => watcher());
      return;
    }
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      if (this.renderer?.canvas !== canvas) return;
      // The graphics card started over: so does the stage, with what the page has.
      this.renderer = null;
      canvas.remove();
      window.setTimeout(() => {
        if (this.host) this.attach(this.host);
      }, 400);
    });
  }

  /** Big Picture is left: lets go of everything. */
  close() {
    cancelAnimationFrame(this.raf);
    this.unhear?.();
    this.unhear = null;
    this.renderer?.canvas.remove();
    this.renderer?.dispose();
    this.renderer = null;
    this.ghosts = [];
    this.cube.place = "away";
    this.scale = 1;
    if (this.listening) {
      this.listening = false;
      window.removeEventListener("pointermove", this.point);
      window.removeEventListener("keydown", this.wake);
      window.removeEventListener("pointerdown", this.wake);
      document.removeEventListener("visibilitychange", this.wake);
    }
  }

  /** Told when it turns out this computer can't draw it. */
  onChange(watcher: () => void) {
    this.watchers.add(watcher);
    return () => {
      this.watchers.delete(watcher);
    };
  }

  /** The stage's clock, in seconds. */
  now(): number {
    return typeof this.held === "number" ? this.held : performance.now() / 1000;
  }
  readonly wake = () => {
    this.lastTouch = this.now();
  };
  private readonly point = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || (!event.movementX && !event.movementY)) return;
    this.pointer = { x: event.clientX, y: event.clientY, at: this.now() };
    this.wake();
  };

  /** Stops drawing while there's nothing to see (a game in front). */
  hold(on: boolean) {
    this.held = on;
    if (!on) this.wake();
  }

  /** Moves it on by hand, frame by frame, to look at an animation (development only). */
  step(seconds: number, dt = 1 / 60) {
    if (!this.renderer?.ready()) return;
    if (typeof this.held !== "number") this.held = this.now();
    for (let left = seconds; left > 1e-4; left -= dt) {
      this.held += Math.min(dt, left);
      this.settle();
      this.draw(this.renderer, this.held, Math.min(dt, left));
    }
  }

  /** How it should look and move, as set in the app. */
  private look() {
    const root = document.documentElement;
    const choice = root.dataset.motion;
    this.calm = choice === "off" || choice === "reduced" || (choice !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    this.light = root.dataset.perf === "light";
  }

  private settle() {
    this.look();
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.unit = Math.min(this.height / 1080, this.width / 1600);
    const own = window.devicePixelRatio || 1;
    // Never more than about 2560 × 1440 points, or 1920 × 1080 with Lighter effects.
    const most = Math.sqrt((this.light ? 2.1e6 : 4.2e6) / (this.width * this.height));
    this.renderer?.size(this.width, this.height, Math.max(0.4, Math.min(own, most, 2) * this.scale), this.light);
  }

  // ------------------------------------------------------------------ what the page says

  add(el: HTMLElement, body: Body): Anchor {
    const anchor = new Anchor(el, body, this.count++);
    this.anchors.add(anchor);
    for (const [scroll, axis] of [
      [anchor.down, "y"],
      [anchor.across, "x"],
    ] as const)
      if (scroll) this.scroller(scroll, axis);
    this.wake();
    return anchor;
  }

  private scroller(el: HTMLElement, axis: "x" | "y"): Scroller {
    let scroller = this.scrollers.get(el);
    if (!scroller) {
      scroller = new Scroller(el, axis);
      this.scrollers.set(el, scroller);
    }
    return scroller;
  }

  /** Something left the page: it goes on for a moment, on its way out or to where it's shown next. */
  gone(anchor: Anchor) {
    this.anchors.delete(anchor);
    const { thing, pane } = anchor.body;
    if (this.calm || !anchor.seen || !anchor.near || anchor.pose.alpha < 0.05 || !this.renderer || (!thing && !pane)) return;
    const now = this.now();
    const to = now - this.arrival.at < 0.2 ? this.arrival.how : "pop";
    this.ghosts.push({
      id: thing?.id ?? "",
      spec: thing ?? null,
      pane: pane ? { spec: pane, pose: { ...anchor.pose } } : null,
      pose: { ...anchor.pose },
      layer: anchor.layer,
      to,
      at: now,
      lasts: pane ? 0.16 : to === "cube" ? 0.44 : to === "pop" ? 0.2 : 0.32,
      delay: to === "cube" ? 0.09 * hash(anchor.seed) : 0,
    });
  }

  /** The next things to appear, and those leaving, move this way. */
  pass(how: Passage) {
    this.arrival = { how, at: this.now() };
    // The page's words wait for the things, as long as that takes.
    if (this.host) this.host.dataset.pass = how;
    this.wake();
  }

  /** What's chosen now, as the page marks it, and the way the selection came. */
  private choose() {
    const el = this.host?.querySelector<HTMLElement>(".bp-selected") ?? null;
    if (el === this.chosen) return;
    if (el && this.chosen?.isConnected) {
      const [a, b] = [this.chosen.getBoundingClientRect(), el.getBoundingClientRect()];
      const [x, y] = [b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2];
      this.moved = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
    } else this.moved = [0, 0];
    this.chosen = el;
    this.wake();
  }

  /** Pressed: it gives, and a ring goes through the room from it. */
  pressed(el: HTMLElement | null) {
    this.wake();
    if (!el) return;
    for (const anchor of this.anchors) if (anchor.host === el || el.contains(anchor.el)) anchor.press.v = -13;
    const box = el.getBoundingClientRect();
    this.ripple(box.x + box.width / 2, box.y + box.height / 2, 1);
  }

  /** A ring through the grid, from a place of the page. */
  ripple(x: number, y: number, strength: number) {
    const i = this.ring++ % 8;
    this.rings.set([x - this.width / 2, this.height / 2 - y, 0.0001, strength], i * 4);
    this.wake();
  }

  /** Sparks from something: a favourite's hearts. */
  sparks(el: HTMLElement | null, shape: IconName | null, color: string) {
    const from = el ? el.getBoundingClientRect() : null;
    const now = this.now();
    if (!from || this.calm) return;
    const at: Vec3 = [from.x + from.width / 2 - this.width / 2, this.height / 2 - from.y - from.height / 2, 90 * this.unit];
    const cells = shape ? icon(shape, 1) : Array.from({ length: 40 }, (_, i) => ({ x: (hash(i) - 0.5) * 8, y: (hash(i + 0.4) - 0.5) * 8, z: 0 }));
    const cell = 9 * this.unit;
    const tint = light(color);
    cells.forEach((c, i) => {
      const [x, y] = [at[0] + c.x * cell, at[1] + c.y * cell];
      this.cube.flights.send({ from: at, to: [x, y, at[2] + 60 * this.unit], at: now, lasts: 0.26, size: [1, cell * 0.46], color: tint, glow: 0.7, spin: 5 });
      this.cube.flights.send({
        from: [x, y, at[2] + 60 * this.unit],
        to: [x + c.x * cell * (1.5 + hash(i)), y + (c.y + 3) * cell * (1 + hash(i + 0.2)), at[2] + 200 * this.unit * hash(i + 0.8)],
        at: now + 0.26 + 0.18,
        lasts: 0.75,
        size: [cell * 0.46, cell * 0.2],
        color: tint,
        glow: 0.7,
        spin: 8,
        fade: "arriving",
        falls: 700 * this.unit,
      });
      this.cube.flights.send({ from: [x, y, at[2] + 60 * this.unit], to: [x, y, at[2] + 60 * this.unit], at: now + 0.26, lasts: 0.18, size: [cell * 0.46, cell * 0.46], color: tint, glow: 0.9, spin: 0 });
    });
    this.wake();
  }

  /** The section one is in: its light over everything. `own`, an item's or a profile's own colour instead. */
  enter(section: Section, own?: string | null) {
    this.section = section;
    this.own = own ? light(own) : null;
    this.wake();
  }

  // ------------------------------------------------------------------ the cube

  private booting: { face: Face; ready: () => void } | null = null;
  private bootReady: (() => void) | null = null;
  /** Plays the startup's chime as it begins. */
  onBoot: (() => void) | null = null;
  /** The startup: the pieces come together into the cube. It begins once there's something to draw it with. */
  boot(face: Face, ready: () => void) {
    this.look();
    if (!this.ok || this.calm) {
      this.cube.menu(face, this.now(), { instant: true });
      ready();
      return;
    }
    // The page's parts are there before the stage is (it's what they're in).
    this.cube.place = "away";
    this.booting = { face, ready };
    this.wake();
  }
  /** Back to the cube, on a side: what was on the page goes into it. */
  gather(face: Face) {
    const now = this.now();
    const leaving = this.ghosts.filter((g) => now - g.at < 0.1 && g.spec).map((g): Vec3 => [g.pose.x, g.pose.y, g.pose.z]);
    const instant = this.cube.place === "away";
    this.cube.menu(face, now, { gather: this.calm ? undefined : leaving, instant: instant && this.calm });
    this.wake();
  }
  /** In a section: the cube waits in its corner. */
  corner(section: Section) {
    this.section = section;
    const face = faceOf(section);
    const instant = this.cube.place === "away";
    if (this.cube.place !== "corner") this.cube.corner(instant);
    this.cube.side(face, this.now());
    this.wake();
  }

  /** A menu over the page: what's behind steps back. */
  over(on: boolean) {
    this.overlay.to = on ? 1 : 0;
    this.wake();
  }

  /** The covers the pieces wear. */
  wear(keys: string[]) {
    const list = keys.slice(0, 64);
    const id = list.join(",");
    if (id !== this.sheet.id) this.sheet = { id, keys: list };
  }
  private drawnSheet: { id: string; got: number; picture: Picture | null } = { id: "", got: -1, picture: null };
  private sheetPicture(r: Renderer): Picture | null {
    const { keys, id } = this.sheet;
    if (!keys.length) return this.plainSheet(r);
    const have = keys.map((key) => r.pictures.of({ key }, false));
    const got = have.filter(Boolean).length;
    // Made again as more of them arrive.
    if (this.drawnSheet.id !== id || (got > this.drawnSheet.got && (got === keys.length || got >= this.drawnSheet.got + 12))) {
      this.drawnSheet = { id, got, picture: r.sheetOf(`${id.length}:${id.slice(0, 40)}:${got}`, have) };
    }
    return got ? this.drawnSheet.picture : this.plainSheet(r);
  }
  private plainSheet(r: Renderer): Picture {
    return r.pictures.sheet("plain", (canvas) => {
      const context = canvas.getContext("2d")!;
      for (let i = 0; i < 64; i++) {
        context.fillStyle = `hsl(${(i * 47) % 360} 55% ${42 + (i % 5) * 7}%)`;
        context.fillRect((i % 8) * 64, Math.floor(i / 8) * 64, 64, 64);
      }
    });
  }

  pictureOf(video: HTMLVideoElement) {
    return this.renderer?.pictures.clip(video) ?? null;
  }

  /** Brings something into view, moving what scrolls around it. */
  bring(el: HTMLElement, options: { instant?: boolean } = {}) {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      const axis = parent.dataset.bpScroll as "x" | "y" | undefined;
      if (!axis) continue;
      const scroller = this.scroller(parent, axis);
      const [box, own] = [parent.getBoundingClientRect(), el.getBoundingClientRect()];
      const [start, size, room] = axis === "x" ? [own.left - box.left + scroller.el.scrollLeft, own.width, box.width] : [own.top - box.top + scroller.el.scrollTop, own.height, box.height];
      // Away from the edges, so what comes next shows; whole if it fits.
      const margin = Math.min((room - size) / 2, room * (axis === "x" ? 0.14 : 0.2));
      const from = scroller.to;
      let to = from;
      if (size > room * 0.9) to = start - room * 0.05;
      else if (start - margin < from) to = start - margin;
      else if (start + size + margin > from + room) to = start + size + margin - room;
      // With nothing else to choose over it, all the way up, so the page's top shows.
      if (axis === "y" && to > 0 && start + size + margin / 2 < room && ![...parent.querySelectorAll("[data-bp-focus]")].some((other) => other.getBoundingClientRect().bottom <= own.top + 1)) to = 0;
      scroller.to = clamp(to, 0, Math.max(0, scroller.most()));
      if (options.instant) {
        scroller.at = scroller.to;
        if (axis === "x") parent.scrollLeft = scroller.to;
        else parent.scrollTop = scroller.to;
      }
    }
    this.wake();
  }

  /** Scrolls by so many pixels; `false` when there's no further to go that way. */
  scroll(el: HTMLElement, by: number, options: { instant?: boolean } = {}): boolean {
    const axis = (el.dataset.bpScroll as "x" | "y" | undefined) ?? "y";
    const scroller = this.scroller(el, axis);
    const to = clamp(scroller.to + by, 0, Math.max(0, scroller.most()));
    if (Math.abs(to - scroller.to) < 0.5) return false;
    scroller.to = to;
    if (options.instant) {
      scroller.at = to;
      if (axis === "x") el.scrollLeft = to;
      else el.scrollTop = to;
    }
    this.wake();
    return true;
  }

  /** Scrolls to a place of what scrolls. */
  follow(el: HTMLElement, to: number) {
    const scroller = this.scroller(el, (el.dataset.bpScroll as "x" | "y" | undefined) ?? "y");
    this.scroll(el, to - scroller.to);
  }

  /** Something begins (a game, a film): the room moves around it and the ring under it goes up behind it and once round. */
  launch(el: HTMLElement | null) {
    this.flare = 1;
    const box = el?.getBoundingClientRect();
    if (box) this.ripple(box.x + box.width / 2, box.y + box.height / 2, 2.2);
    this.wake();
  }

  /** Turns the large thing on the page by hand. */
  turn(by: number) {
    for (const anchor of this.anchors) if (anchor.body.thing?.big) anchor.hand += by;
    this.wake();
  }

  /** Turns it over, to see its back, and back again. What has nothing there goes all the way round. */
  turnOver() {
    for (const anchor of this.anchors) if (anchor.body.thing?.big) anchor.over.to += anchor.body.thing.back ? Math.PI : Math.PI * 2;
    this.wake();
  }

  // ------------------------------------------------------------------ every frame

  private readonly frame = () => {
    this.raf = requestAnimationFrame(this.frame);
    const r = this.renderer;
    if (!r || !this.host || document.hidden || this.held) {
      this.last = performance.now();
      return;
    }
    if (!r.ready()) return;
    const ms = performance.now();
    const now = ms / 1000;
    const gap = (ms - this.last) / 1000;
    // At rest there's no need for more than sixty a second, and less after a while.
    const rest = now - this.lastTouch;
    const least = rest > 90 ? 1 / 31 : rest > 6 ? 1 / 63 : 0;
    if (gap < least - 0.002) return;
    this.last = ms;
    const dt = Math.min(0.05, gap);
    this.pace(gap, rest);
    this.settle();
    if (this.calm && rest > 1.2 && !r.pictures.busy && !this.ghosts.length && !this.cube.flights.flying) {
      // Without motion, only what changes is drawn.
      if (this.skip++ > 20 && this.skip % 60) return;
    } else this.skip = 0;
    this.draw(r, now, dt);
  };

  /** Without 3D, only the page moves: what scrolls on it still goes where it's taken. */
  private readonly plain = () => {
    if (this.ok || !this.host) return;
    this.raf = requestAnimationFrame(this.plain);
    const ms = performance.now();
    const dt = Math.min(0.05, (ms - this.last) / 1000);
    this.last = ms;
    this.look();
    for (const [el, scroller] of this.scrollers) {
      if (el.isConnected) scroller.step(dt, this.calm);
      else {
        scroller.stop();
        this.scrollers.delete(el);
      }
    }
  };

  /** A computer that can't keep up gets a smaller picture, until it can. */
  private pace(gap: number, rest: number) {
    if (rest > 5 || gap > 0.2) return;
    this.slow = gap > 0.0235 ? this.slow + gap : Math.max(0, this.slow - gap * 1.6);
    if (this.slow > 1.4 && this.scale > 0.5) {
      this.scale *= 0.84;
      this.slow = 0;
    }
  }

  private measure(now: number) {
    const all = [...this.anchors];
    const turn = Math.floor(now * 12) % 6;
    const [w, h] = [this.width, this.height];
    all.forEach((anchor, i) => {
      const moving = (anchor.down && this.scrollers.get(anchor.down)?.shifted) || (anchor.across && this.scrollers.get(anchor.across)?.shifted);
      if (anchor.seen && !anchor.near && !moving && i % 6 !== turn) return;
      const box = anchor.el.getBoundingClientRect();
      const near = box.width > 0 && box.right > -w * 0.35 && box.left < w * 1.35 && box.bottom > -h * 0.45 && box.top < h * 1.45;
      anchor.near = near;
      if (!near) {
        anchor.seen = anchor.seen || box.width > 0;
        return;
      }
      anchor.x = box.x + box.width / 2 - w / 2;
      anchor.y = h / 2 - box.y - box.height / 2;
      anchor.w = box.width;
      anchor.h = box.height;
    });
    const fresh = all.filter((anchor) => anchor.near && !anchor.since);
    if (fresh.length) this.arrive(fresh, now);
    for (const [el, scroller] of this.scrollers) {
      if (el.isConnected) continue;
      scroller.stop();
      this.scrollers.delete(el);
    }
  }

  /** What has just appeared: how it comes, and when. */
  private arrive(fresh: Anchor[], now: number) {
    const passing = now - this.arrival.at < 0.7;
    const inside = (a: Anchor) => Math.abs(a.x) < this.width * 0.62 && Math.abs(a.y) < this.height * 0.66;
    const to: { x: number; y: number; z: number }[] = [];
    // The one that was chosen goes to where it's shown next.
    const taken = new Set<Ghost>();
    for (const anchor of fresh) {
      anchor.since = now;
      anchor.seen = true;
      const thing = anchor.body.thing;
      const ghost = thing && this.ghosts.filter((g) => g.id === thing.id && g.spec && !taken.has(g) && now - g.at < 0.3).sort((a, b) => b.pose.lit - a.pose.lit)[0];
      if (ghost && !this.calm && (ghost.pose.lit > 0.3 || thing.big || !passing)) {
        taken.add(ghost);
        anchor.entrance = "over";
        anchor.start = ghost.pose;
        anchor.turned = ghost.pose.turn;
        anchor.lit.jump(ghost.pose.lit);
        // As far out as it was, whatever each place has room for.
        const [had, has] = [reachOut(ghost.spec!), reachOut(thing!)];
        anchor.open.jump(had && has ? (ghost.pose.open * had) / has : ghost.pose.open);
        continue;
      }
      const still = anchor.el.closest("[data-bp-still]");
      // Only things travel; the glass under words comes in where it is, with them.
      anchor.entrance = this.calm ? "none" : passing && anchor.layer === 0 && !still && thing ? this.arrival.how : "pop";
      const u = this.unit;
      if (anchor.entrance === "cube") {
        const far = Math.hypot(anchor.x, anchor.y - 46 * u) / (900 * u);
        anchor.delay = 0.16 + far * 0.16 + 0.05 * hash(anchor.seed);
        if (thing && inside(anchor)) to.push({ x: anchor.x, y: anchor.y, z: 0 });
      } else if (anchor.entrance === "right" || anchor.entrance === "left") {
        const along = (anchor.x / this.width) * (anchor.entrance === "right" ? 1 : -1) + 0.5;
        anchor.delay = clamp(along) * 0.12 + 0.02 * hash(anchor.seed);
      } else if (anchor.entrance === "deeper" || anchor.entrance === "back") anchor.delay = 0.03 + 0.07 * hash(anchor.seed);
      else if (anchor.entrance === "pop") anchor.delay = thing ? 0.03 * hash(anchor.seed) : passing && !still && this.arrival.how === "cube" ? 0.3 : 0;
      if (!inside(anchor)) anchor.delay = 0;
      if (anchor.body.pane && !thing) anchor.come.stiffness = 240;
      if (anchor.body.pane && !thing) anchor.come.damping = 27;
      if (anchor.entrance === "none") anchor.come.jump(1);
    }
    this.ghosts = this.ghosts.filter((g) => !taken.has(g));
    if (to.length) this.cube.scatter(now, to, this.calm);
  }

  private startOf(anchor: Anchor, target: Pose, out: Pose) {
    const u = this.unit;
    Object.assign(out, target);
    switch (anchor.entrance) {
      case "over":
        if (anchor.start) {
          Object.assign(out, anchor.start);
          out.tint = target.tint;
          // The same width as it had, in its new size.
          const [aw] = fitted(anchor.body.thing!, anchor.start.w, anchor.start.h);
          const [bw] = fitted(anchor.body.thing!, target.w, target.h);
          out.w = target.w;
          out.h = target.h;
          out.scale = (anchor.start.scale * aw) / Math.max(1, bw);
        }
        return;
      case "cube":
        out.x = this.cube.place === "corner" ? target.x * 0.12 : target.x;
        out.y = target.y * 0.12 + 40 * u;
        out.z = -260 * u;
        out.scale = 0.08;
        out.ry = target.x > 0 ? 2.8 : -2.8;
        out.rx = 0.9;
        out.alpha = 0;
        return;
      case "right":
      case "left": {
        const s = anchor.entrance === "right" ? 1 : -1;
        out.x = target.x + s * this.width * 0.42;
        out.z = target.z - 420 * u;
        out.ry = -s * 1.25;
        out.alpha = 0;
        return;
      }
      case "deeper":
        out.z = target.z - 620 * u;
        out.ry = target.ry + 0.7;
        out.alpha = 0;
        return;
      case "back":
        out.z = target.z + 320 * u;
        out.alpha = 0;
        return;
      default:
        out.z = target.z - 130 * u;
        out.scale = target.scale * 0.9;
        out.alpha = 0;
    }
  }

  private throughOf(anchor: Anchor): Through | null {
    const [y, x] = [anchor.down && this.scrollers.get(anchor.down), anchor.across && this.scrollers.get(anchor.across)];
    if (!x && !y) return null;
    return {
      left: x ? x.box.left : -9999,
      right: x ? x.box.right : 9999 + this.width,
      top: y ? y.box.top : -9999,
      bottom: y ? y.box.bottom : 9999 + this.height,
      fadeLeft: x?.fadeA ?? 0,
      fadeRight: x?.fadeB ?? 0,
      fadeTop: y?.fadeA ?? 0,
      fadeBottom: y?.fadeB ?? 0,
    };
  }

  private readonly from = poseOf();
  private readonly target = poseOf();

  /** Wide things grow and turn less when they're chosen, so those beside them keep their room: 1, down to 0. */
  private readonly wide = (width: number) => Math.min(1, (260 * this.unit) / Math.max(1, width));

  /** Where a thing (or a pane) is this moment. */
  private pose(anchor: Anchor, now: number, dt: number, back: number): Pose {
    const { thing, pane } = anchor.body;
    const u = this.unit;
    const chosen = !!anchor.host && anchor.host === this.chosen && !pane?.quiet && (anchor.layer === 1 || this.overlay.to === 0);
    if (chosen && anchor.chosenAt < 0) {
      anchor.chosenAt = now;
      if (!this.calm && thing && !thing.flat) anchor.twist.v = clamp(this.moved[0], -1, 1) * 5.4 || (anchor.seed % 2 ? 1.6 : -1.6);
      // A medal turns once around.
      if (!this.calm && anchor.body.blocks?.coin) anchor.twist.x -= Math.PI * 2;
    } else if (!chosen) anchor.chosenAt = -1;
    anchor.lit.to = chosen ? 1 : 0;
    anchor.on.to = pane?.on ? 1 : 0;
    const big = thing?.big ?? false;
    anchor.open.to = thing?.open || (chosen && !thing?.flat) || (big && !thing?.flat) ? (big && !thing?.open ? 0.42 : 1) : 0;
    if (this.calm) {
      anchor.lit.jump(anchor.lit.to);
      anchor.on.jump(anchor.on.to);
      anchor.open.jump(anchor.open.to);
      anchor.press.jump(0);
      anchor.twist.jump(0);
      anchor.come.jump(1);
    }
    const lit = anchor.lit.step(dt);
    const press = anchor.press.step(dt);
    const open = anchor.open.step(dt);
    const twist = anchor.twist.step(dt);
    const on = anchor.on.step(dt);
    if (now - anchor.since >= anchor.delay) anchor.come.step(dt);
    const come = anchor.come.x;
    // Discs turn while they're out, or while the music does.
    const want = thing?.spinning ? 3.4 : chosen && !this.calm ? 1.9 : 0;
    anchor.speed = approach(anchor.speed, want, 2.2, dt);
    if (thing?.kind === "stand") anchor.turned += this.calm ? 0 : dt;
    else if (thing?.kind === "cube") anchor.turned += this.calm ? 0 : dt * (0.16 + 0.75 * lit + 0.6 * Math.abs(twist));
    else anchor.turned += anchor.speed * dt;
    // Let go of, it comes round to its front; with something on its back, to the side nearer (D-401).
    anchor.hand = approach(anchor.hand, thing?.back ? Math.round(anchor.hand / Math.PI) * Math.PI : 0, thing?.back ? 1.1 : 0.5, dt);
    if (this.calm) anchor.over.jump(anchor.over.to);
    const over = anchor.over.step(dt);

    const t = this.target;
    const s = anchor.chosenAt < 0 ? 0 : now - anchor.chosenAt;
    const float = this.calm || pane ? 0 : 1;
    const seed = anchor.seed * 1.7;
    t.x = anchor.x;
    t.y = anchor.y + float * lit * Math.sin(now * 1.5 + seed) * 2.5 * u;
    t.w = anchor.w;
    t.h = anchor.h;
    if (thing) {
      const flat = thing.flat ? 0.25 : 1;
      const live = big ? 1 : lit;
      const width = fitted(thing, anchor.w, anchor.h)[0];
      const wide = this.wide(width);
      // A disc out of its case comes nearer, so as it turns it clears what's beside it.
      const out = reachOf(thing) ? Math.max(0, width * (0.5 + reachOf(thing)) * 0.3 - 26 * u) : 0;
      t.z = (big ? 0 : (58 * u * (0.5 + 0.5 * wide) + out) * lit) + press * 46 * u;
      t.rx = float * flat * (0.012 * Math.sin(now * 0.7 + seed) + live * 0.045 * Math.sin(now * 0.93 + seed));
      t.ry = float * flat * (0.02 * Math.sin(now * 0.55 + seed) + (big ? 0.30 * Math.sin(now * 0.55) - 0.16 : lit * wide * 0.30 * Math.sin(s * 1.15))) + twist * flat * (big ? 1 : wide) + anchor.hand + over;
      if (thing.kind === "book" && !thing.flat) t.ry += (big ? 0.30 : 0.16) * open * (this.calm ? 0.6 : 1);
      t.rz = 0;
      t.scale = 1 + (big ? 0 : 0.055 * wide * lit) + press * 0.05 + (thing.beat ? this.swell * 0.045 : 0);
    } else {
      t.z = press * 26 * u + lit * 6 * u;
      t.rx = t.rz = 0;
      t.ry = anchor.body.blocks?.coin ? twist : 0;
      t.scale = 1 + press * 0.03;
    }
    t.alpha = (pane?.alpha ?? 1) * this.there;
    t.lit = lit;
    t.open = open;
    t.turn = anchor.turned;
    t.tint = thing?.tint ? light(thing.tint) : pane?.color ? light(pane.color) : this.tint;
    // A band of light as it's chosen, and now and then after.
    const cycle = s % 5.5;
    t.sweep = !this.calm && thing && anchor.chosenAt >= 0 && cycle > 0.12 && cycle < 1.0 ? (cycle - 0.12) / 0.88 : 0;
    t.dim = anchor.layer === 1 ? 1 : 1 - 0.74 * back;
    if (anchor.layer === 0) t.z -= back * 170 * u;
    // Nearer or farther, it's still seen where the page has it, wherever the eye is: it comes straight toward it.
    const nearer = t.z / (this.height * FAR);
    t.x += (this.eye[0] - t.x) * nearer;
    t.y += (this.eye[1] - t.y) * nearer;

    const p = anchor.pose;
    if (come >= 0.999 && anchor.come.resting) {
      const tint = t.tint;
      Object.assign(p, t);
      p.tint = tint;
      anchor.start = null;
    } else {
      this.startOf(anchor, t, this.from);
      const f = this.from;
      p.x = mix(f.x, t.x, come);
      p.y = mix(f.y, t.y, come) + (anchor.entrance === "over" || anchor.entrance === "cube" ? Math.sin(Math.PI * clamp(come)) * 30 * u : 0);
      p.z = mix(f.z, t.z, come) + (anchor.entrance === "over" ? Math.sin(Math.PI * clamp(come)) * 190 * u : 0);
      p.w = t.w;
      p.h = t.h;
      p.rx = mix(f.rx, t.rx, come);
      p.ry = mix(f.ry, t.ry, come);
      p.rz = mix(f.rz, t.rz, come);
      p.scale = Math.max(0.01, mix(f.scale, t.scale, come));
      p.alpha = anchor.entrance === "over" ? t.alpha : t.alpha * clamp(come * (anchor.entrance === "cube" ? 3.5 : 1.7));
      p.lit = lit;
      p.dim = t.dim;
      p.open = t.open;
      p.turn = t.turn;
      p.sweep = t.sweep;
      p.tint = t.tint;
    }
    // Turned, with its cover open toward the eye, one far to a side would lean out over what's beside it: it
    // stays in the middle of its place.
    if (thing && !big && lit > 0.01 && thing.kind !== "cube" && thing.kind !== "fan" && thing.kind !== "stand") {
      const [w, h] = fitted(thing, anchor.w, anchor.h);
      const box = { left: Infinity, right: -Infinity, high: 0 };
      this.reached(anchor, w, h, box);
      const near = 1 / (1 - p.z / (this.height * FAR));
      p.x -= ((box.left + box.right) / 2 / near - (w * reachOf(thing) * p.open * p.scale) / 2) * clamp(lit);
    }
    // A new picture comes in softly from the drawn one.
    void on;
    return p;
  }

  private ghostPose(g: Ghost, now: number): Pose | null {
    const t = (now - g.at - g.delay) / g.lasts;
    if (t >= 1) return null;
    const k = clamp(t);
    const u = this.unit;
    const p = { ...g.pose };
    p.sweep = 0;
    if (g.to === "cube") {
      const e = easeInOut(k);
      const at = this.cube.at;
      p.x = mix(p.x, at[0], e);
      p.y = mix(p.y, at[1], e);
      p.z = mix(p.z, 40 * u, e) + Math.sin(Math.PI * k) * 160 * u;
      p.scale *= mix(1, 0.06, e);
      p.ry += e * 3.2 * (p.x > 0 ? -1 : 1);
      p.alpha *= smooth((1 - k) * 4);
    } else if (g.to === "left" || g.to === "right") {
      const s = g.to === "right" ? -1 : 1;
      const e = k * k;
      p.x += s * e * this.width * 0.36;
      p.z -= e * 420 * u;
      p.ry += s * e * 1.1;
      p.alpha *= 1 - smooth(k * 1.25);
    } else if (g.to === "deeper") {
      p.z += k * k * 460 * u;
      p.alpha *= 1 - smooth(k * 1.35);
    } else if (g.to === "back") {
      p.z -= k * k * 620 * u;
      p.alpha *= 1 - smooth(k * 1.25);
    } else {
      p.z -= k * 90 * u;
      p.scale *= 1 - 0.1 * k;
      p.alpha *= 1 - smooth(k);
    }
    return p;
  }

  private readonly panes = new PaneList();

  private pane(list: PaneList, spec: PaneSpec, p: Pose, on: number) {
    const u = this.unit;
    const [hw, hh] = [(p.w / 2) * p.scale, (p.h / 2) * p.scale];
    const radius = spec.radius === "round" ? Math.min(hw, hh) : (spec.radius ?? 14) * u;
    const thick = (spec.thick ?? 14) * u;
    list.add(p.x, p.y, p.z - thick / 2, thick, hw, hh, radius, Math.min(4.5 * u, radius * 0.6), p.tint, spec.full ?? 0.25, p.lit, on, p.alpha * (0.25 + 0.75 * p.dim), spec.solid ? 1 : 0);
  }

  private draw(r: Renderer, now: number, dt: number) {
    const u = this.unit;
    if (this.booting) {
      const { face, ready } = this.booting;
      this.booting = null;
      this.cube.boot(face, now);
      this.onBoot?.();
      this.bootReady = ready;
    } else if (this.bootReady && this.cube.bootDone(now)) {
      this.bootReady();
      this.bootReady = null;
    }
    const { width, height, cube, calm } = this;
    this.scrollers.forEach((scroller) => scroller.step(dt, calm));
    this.choose();
    this.measure(now);
    r.pictures.step(now);
    const back = clamp(calm ? (this.overlay.jump(this.overlay.to), this.overlay.x) : this.overlay.step(dt), 0, 1.05);

    // The room's light goes to the section's.
    const want = this.own ?? lightOf(cube.place === "menu" ? cube.face : this.section);
    this.tint = mix3(this.tint, want, calm ? 1 : 1 - Math.exp(-dt * 7));

    // The eye leans toward what's chosen, or the mouse.
    let [ex, ey] = [0, 0];
    if (!calm) {
      const box = this.frameBox;
      const mouse = now - this.pointer.at < 4;
      const front = cube.place === "menu";
      const [px, py] = mouse ? [this.pointer.x - width / 2, height / 2 - this.pointer.y] : [this.frameSet && !front ? box.x.to : 0, this.frameSet && !front ? box.y.to : 0];
      // Before the cube it moves less, or its sides' names would leave their edges.
      ex = px * (front ? 0.12 : 0.3) + Math.sin(now * 0.31) * 26 * u;
      ey = py * (front ? 0.1 : 0.24) + Math.sin(now * 0.23 + 1) * 18 * u;
    }
    this.eye[0] = approach(this.eye[0], ex, 2.6, dt);
    this.eye[1] = approach(this.eye[1], ey, 2.6, dt);

    this.swell = calm || !this.heard ? 0 : this.heard.beat * this.heard.presence;
    for (let i = 0; i < 8; i++) if (this.rings[i * 4 + 3] > 0 && (this.rings[i * 4 + 2] += dt) > 2.4) this.rings[i * 4 + 3] = 0;
    if (this.beat > 0) {
      if (cube.place !== "menu") this.ripple(width / 2, height * 1.05, this.beat * 0.30);
      this.beat = 0;
    }
    // Nothing but the pieces while it starts up.
    this.there = calm ? 1 : approach(this.there, cube.booting && !cube.bootDone(now) ? 0 : 1, cube.booting ? 30 : 5, dt);
    const menu = cube.place === "menu" ? 1 : 0;
    this.spread = approach(this.spread, menu && !cube.booting ? 1 : 0, 4, dt);
    this.flash = approach(this.flash, 0, 5, dt);
    this.flare = calm ? 0 : approach(this.flare, 0, 1.5, dt);

    const sheet = this.sheetPicture(r);
    const distance = height * FAR;
    r.begin({ width, height, distance, eye: this.eye, time: calm ? 12 : now % 4096, tint: this.tint, lights: calm ? [0, 0] : [Math.sin(now * 0.33) * 0.13, Math.cos(now * 0.27) * 0.07] });
    const sides = new Float32Array(12);
    (["right", "left", "up", "down"] as const).forEach((way, i) => sides.set(lightOf(toward(cube.face, way, cube.from)), i * 3));
    r.back({
      grid: this.grid * (1 - 0.35 * back),
      cell: 92 * u,
      drift: calm ? [0, 0] : [this.eye[0] * -0.35 + now * 3.2 * u, this.eye[1] * -0.35 - now * 2.1 * u],
      rings: this.rings,
      music: this.music,
      bands: this.bands,
      sides,
      spread: this.spread,
    });
    r.blend(true);
    this.motes(r, now, dt, sheet);

    const near = [...this.anchors].filter((anchor) => anchor.near && anchor.since);
    this.layer(r, 0, near, now, dt, back, sheet);
    cube.draw(r, { now, dt, width, height, unit: u, calm, sheet });
    if (back > 0.01 || near.some((anchor) => anchor.layer === 1) || this.ghosts.some((g) => g.layer === 1)) {
      r.above();
      this.layer(r, 1, near, now, dt, back, sheet);
    }
    this.ghosts = this.ghosts.filter((g) => now < g.at + g.delay + g.lasts);
    r.end({ fade: this.fade, flash: this.flash, bloom: calm ? 0.05 : 0.075 });
  }

  /** Where the page's words are now, a few times a second: left, top, right and bottom of each. */
  private readWords(now: number) {
    if (now - this.wordsAt < 0.3 || !this.host) return;
    this.wordsAt = now;
    this.words.length = 0;
    const walk = document.createTreeWalker(this.host, NodeFilter.SHOW_TEXT);
    let last: Element | null = null;
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const el = node.parentElement;
      if (!el || el === last || !node.nodeValue?.trim()) continue;
      last = el;
      const box = el.getBoundingClientRect();
      if (box.width > 1 && box.bottom > 0 && box.top < this.height && box.right > 0 && box.left < this.width) this.words.push(box.left, box.top, box.right, box.bottom);
    }
  }

  /** Specks in the air, nearer and farther. They're gone by the time they'd pass behind words. */
  private motes(r: Renderer, now: number, dt: number, sheet: Picture | null) {
    if (this.light) return;
    const list = this.cube.motes;
    list.clear();
    this.readWords(now);
    const { words, unit: u } = this;
    const [w, h] = [this.width * 1.9, this.height * 1.9];
    const t = this.calm ? 0 : now;
    const far = this.height * FAR;
    this.dust.forEach(([a, b, c, d], i) => {
      const deep = 240 + c * 1300;
      const x = ((((a + 0.5) * w + t * (6 + 9 * d) * u) % w) + w) % w - w / 2;
      const y = ((((b + 0.5) * h + t * (4 + 7 * c) * u) % h) + h) % h - h / 2;
      const k = far / (far + deep * u);
      const sx = this.width / 2 + this.eye[0] + (x - this.eye[0]) * k;
      const sy = this.height / 2 - this.eye[1] - (y - this.eye[1]) * k;
      // The nearest words; along the top and the bottom there always are.
      let clear = Math.min(sy - 96 * u, this.height - 78 * u - sy);
      for (let j = 0; j < words.length && clear > 0; j += 4) clear = Math.min(clear, Math.max(words[j] - sx, sx - words[j + 2], words[j + 1] - sy, sy - words[j + 3]));
      const free = (this.free[i] = approach(this.free[i], clear > 12 * u ? 1 : 0, this.calm ? 1e3 : 7, dt));
      if (free < 0.03) return;
      const spin = t * (0.2 + 0.5 * d) + i;
      const s = Math.sin(spin / 2);
      list.add(x, y, -deep * u, (1.6 + 4.4 * d * d) * u * free, [s * 0.57, s * 0.68, s * 0.46, Math.cos(spin / 2)], mix3(this.tint, [0.6, 0.62, 0.7], 0.25), 0.06 + 0.2 * Math.max(0, Math.sin(t * 0.8 + i)) ** 6, i % 3 ? -1 : i % 64, 0.4 - 0.24 * c);
    });
    r.depth(false);
    r.pieces(list, sheet);
  }

  private readonly cubes = new PieceList();

  private layer(r: Renderer, layer: number, near: Anchor[], now: number, dt: number, back: number, sheet: Picture | null) {
    const mine = near.filter((anchor) => anchor.layer === layer);
    const groups = new Map<string, { through: Through | null; panes: Anchor[]; things: Anchor[]; blocks: Anchor[] }>();
    const ids = new Map<HTMLElement, number>();
    const idOf = (el: HTMLElement | null) => {
      if (!el) return 0;
      let id = ids.get(el);
      if (!id) ids.set(el, (id = ids.size + 1));
      return id;
    };
    for (const anchor of mine) {
      this.pose(anchor, now, dt, back);
      if (anchor.marks) this.pin(anchor);
      const key = `${idOf(anchor.down)} ${idOf(anchor.across)}`;
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { through: this.throughOf(anchor), panes: [], things: [], blocks: [] }));
      if (anchor.body.visual) this.effects(r, anchor, now, dt, sheet);
      else (anchor.body.thing ? group.things : anchor.body.blocks ? group.blocks : group.panes).push(anchor);
    }
    const ghosts = this.ghosts.filter((g) => g.layer === layer).map((g) => ({ g, p: this.ghostPose(g, now) }));

    // Panes first: glass under what's on it.
    r.depth(false);
    this.panes.clear();
    for (const { g, p } of ghosts) if (g.pane && p) this.pane(this.panes, g.pane.spec, p, g.pane.spec.on ? 1 : 0);
    r.through(null);
    r.panes(this.panes);
    for (const group of groups.values()) {
      if (!group.panes.length) continue;
      this.panes.clear();
      // What's lit (or was, a moment ago) is over what's beside it; the rest as they come in the page, a panel under
      // its buttons. A light that's as good as out doesn't count: it settles around nothing, now above and now below,
      // and would send its button behind its panel and back (D-400).
      const lit = (anchor: Anchor) => (anchor.lit.x > 0.02 ? anchor.lit.x : 0);
      group.panes.sort((a, b) => lit(a) - lit(b) || a.seed - b.seed);
      for (const anchor of group.panes) this.pane(this.panes, anchor.body.pane!, anchor.pose, anchor.on.x);
      r.through(group.through);
      r.panes(this.panes);
    }

    // What's large stands over a ring of little cubes, going round it.
    for (const group of groups.values())
      for (const anchor of group.things) {
        if (!anchor.body.thing!.plinth) continue;
        r.through(group.through);
        this.plinth(r, anchor, now, sheet);
      }

    // Figures in cubes, on their glass.
    r.depth(true);
    for (const group of groups.values()) {
      if (!group.blocks.length) continue;
      this.cubes.clear();
      for (const anchor of group.blocks) {
        const spec = anchor.body.blocks!;
        anchor.blocks ??= new Blocks();
        if (now - anchor.since >= anchor.delay) anchor.blocks.step(spec, dt, this.calm);
        anchor.blocks.write(this.cubes, spec, anchor.pose, now, this.tint, this.calm);
      }
      r.through(group.through);
      r.pieces(this.cubes, sheet);
    }

    // The things, then their clear plastic, the nearest last. What leaves and what comes don't share the
    // room: those going past the eye are in front of all that's new, the others behind it.
    const leaving = () => {
      r.through(null);
      for (const clear of [false, true]) {
        r.depth(true, !clear);
        for (const { g, p } of ghosts) if (g.spec && p) drawThing(r, g.spec, p, clear);
      }
    };
    const before = ghosts.some(({ g, p }) => g.spec && p);
    const past = before && ghosts.some(({ g }) => g.to === "deeper" || g.to === "cube");
    if (before && !past) {
      leaving();
      r.above();
    }
    r.depth(true);
    for (const group of groups.values()) {
      if (!group.things.length) continue;
      r.through(group.through);
      for (const anchor of group.things) {
        r.pictures.first = Math.abs(anchor.y) < (this.height + anchor.h) / 2 && Math.abs(anchor.x) < (this.width + anchor.w) / 2;
        drawThing(r, anchor.body.thing!, anchor.pose, false, anchor.clip(anchor.chosenAt >= 0 || !!anchor.body.thing!.big, now));
      }
      r.pictures.first = false;
    }
    r.depth(true, false);
    for (const group of groups.values()) {
      if (!group.things.length) continue;
      r.through(group.through);
      group.things.sort((a, b) => a.pose.z - b.pose.z);
      for (const anchor of group.things) drawThing(r, anchor.body.thing!, anchor.pose, true);
    }
    if (past) {
      r.above();
      leaving();
    }
    r.through(null);
    this.frameAround(r, layer, mine, dt);
  }

  private plinth(r: Renderer, anchor: Anchor, now: number, sheet: Picture | null) {
    const thing = anchor.body.thing!;
    const u = this.unit;
    const p = anchor.pose;
    const [w, h] = fitted(thing, anchor.w, anchor.h);
    const come = clamp(anchor.come.x);
    const out = this.flare;
    const disc = w * reachOf(thing);
    const middle = p.x + disc / 2;
    const wide = Math.max((w + disc) * 0.53, 190 * u) * (0.6 + 0.4 * come);
    // Clear of what stands over it, an open book's cover too, which comes nearer and so lower.
    const floor = anchor.y - h / 2 - (thing.kind === "book" ? 88 : 52) * u;
    const N = 48;
    // Up while something begins, and down again; it never goes over the words beside it, or before its cover.
    const rise = 4 * out * (1 - out);
    this.cubes.clear();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + (this.calm ? 0.2 : now * 0.16) - Math.PI * 2 * out;
      const far = wide * (1 + 0.16 * rise * (0.5 + hash(i)));
      const wave = this.calm ? 0 : Math.sin(a * 3 + now * 1.5) * 0.5 + 0.5;
      const high = floor + wave * 9 * u + rise * smooth((0.05 - Math.sin(a)) / 0.8) * (h + 80 * u) * (0.3 + 0.7 * hash(i + 0.4));
      const spin = a + out * 6;
      const s = Math.sin(spin / 2);
      this.cubes.add(middle + Math.cos(a) * far, high, p.z + Math.sin(a) * far, (5.4 + 2.6 * wave) * u, [0, -s, 0, Math.cos(spin / 2)], mix3(p.tint, [0.9, 0.92, 1], 0.18 + 0.3 * wave), 0.12 + 0.5 * wave * wave + out, i % 6 ? -1 : i, p.alpha * Math.min(1, 0.55 + 0.45 * wave + rise), 1, 0.2);
    }
    r.depth(true);
    r.pieces(this.cubes, sheet);
  }

  /** The music's effects, behind and around what's playing. */
  private effects(r: Renderer, anchor: Anchor, now: number, dt: number, sheet: Picture | null) {
    const spec = anchor.body.visual!;
    anchor.visual ??= new Visual();
    this.cubes.clear();
    // Farther than what's playing reaches as it turns.
    anchor.visual.write(this.cubes, spec, this.heard, { x: anchor.pose.x, y: anchor.pose.y, w: anchor.w, h: anchor.h, behind: -260 * this.unit, distance: this.height * FAR, unit: this.unit, now, dt, calm: this.calm, tint: this.tint, alpha: anchor.pose.alpha * anchor.pose.dim });
    r.through(null);
    r.depth(spec.style !== "aurora");
    r.pieces(this.cubes, sheet);
  }

  /** Widens a box around a thing's place to all it takes on the page as it is turned this moment. */
  private reached(anchor: Anchor, w: number, h: number, box: { left: number; right: number; high: number }) {
    const p = anchor.pose;
    const thing = anchor.body.thing!;
    const far = this.height * FAR;
    const [c, s] = [Math.cos(p.ry), Math.sin(p.ry)];
    const thick = Math.min(w, h) * (thing.kind === "book" ? 0.085 : 0.055);
    const lid = Math.max(0, p.open) * 0.62;
    const edges: [number, number][] = [-w / 2, w / 2 + w * reachOf(thing) * p.open].flatMap((x): [number, number][] => [[x, -thick], [x, thick]]);
    if (thing.kind === "book") edges.push([w * (Math.cos(lid) - 0.5), thick + w * Math.sin(lid)]);
    for (const [x, z] of edges) {
      const near = far / (far - p.z - (z * c - x * s) * p.scale);
      const across = this.eye[0] + (p.x + (x * c + z * s) * p.scale - this.eye[0]) * near - anchor.x;
      box.left = Math.min(box.left, across);
      box.right = Math.max(box.right, across);
      for (const y of [-h / 2, h / 2]) box.high = Math.max(box.high, Math.abs(this.eye[1] + (p.y + y * p.scale - this.eye[1]) * near - anchor.y));
    }
  }

  /** Keeps a thing's marks on its top right corner, wherever it is this moment: a book's on its cover, as it opens. */
  private pin(anchor: Anchor) {
    const thing = anchor.body.thing;
    if (!thing) return;
    const p = anchor.pose;
    const [w, h] = fitted(thing, anchor.w, anchor.h);
    const far = this.height * FAR;
    // Inside a disc's round edge.
    const [out, up] = thing.kind === "disc" ? [0.36, 0.36] : [0.5, 0.5];
    let [x, z] = [w * out, Math.min(w, h) * (thing.kind === "book" ? 0.085 : 0.05)];
    if (thing.kind === "book") {
      const lid = Math.max(0, p.open) * 0.62;
      [x, z] = [w * (Math.cos(lid) - 0.5), z + w * Math.sin(lid)];
    }
    const [c, s] = [Math.cos(p.ry), Math.sin(p.ry)];
    const [cx, sx] = [Math.cos(p.rx), Math.sin(p.rx)];
    const deep = z * c - x * s;
    const near = far / (far - p.z - (deep * cx + h * up * sx) * p.scale);
    const left = this.eye[0] + (p.x + (x * c + z * s) * p.scale - this.eye[0]) * near - (anchor.x + anchor.w / 2);
    const top = anchor.y + anchor.h / 2 - (this.eye[1] + (p.y + (h * up * cx - deep * sx) * p.scale - this.eye[1]) * near);
    const set = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${(near * p.scale).toFixed(3)})`;
    // They come in with it.
    const seen = p.alpha.toFixed(2);
    if (set + seen === anchor.marked) return;
    anchor.marked = set + seen;
    anchor.marks!.style.transform = set;
    anchor.marks!.style.opacity = seen;
  }

  /** The frame around what's chosen, gliding from one to the next. */
  private frameAround(r: Renderer, layer: number, mine: Anchor[], dt: number) {
    const own = mine.filter((anchor) => anchor.host && anchor.host === this.chosen && !anchor.body.pane?.quiet);
    const anchor = own.find((a) => a.body.pane?.frame) ?? own.find((a) => a.body.thing && !a.body.thing.big) ?? own.find((a) => a.body.pane);
    const f = this.frameBox;
    const top = this.overlay.to > 0 ? 1 : 0;
    if (layer !== top) return;
    const u = this.unit;
    if (anchor && anchor.come.x > 0.3) {
      const thing = anchor.body.thing;
      this.framed = this.throughOf(anchor);
      const [w, h] = thing ? fitted(thing, anchor.w, anchor.h) : [anchor.w, anchor.h];
      const room = (thing ? 10 : 4) * u;
      // As large as it looks once it's come nearer, with its disc in it; and more while it turns past that.
      const grown = thing ? (1 + 0.055 * this.wide(w)) * (1 + anchor.pose.z / (this.height * FAR)) : 1;
      const to = thing ? extentOf(thing) : { left: 0.5, right: 0.5, high: 0.5 };
      const box = { left: -w * to.left * grown, right: w * to.right * grown, high: h * to.high * grown };
      if (thing && thing.kind !== "cube" && thing.kind !== "fan" && thing.kind !== "stand") this.reached(anchor, w, h, box);
      f.x.to = anchor.x + (box.left + box.right) / 2;
      f.y.to = anchor.y;
      f.w.to = (box.right - box.left) / 2 + room;
      f.h.to = box.high + room;
      const pane = anchor.body.pane;
      f.r = thing ? 16 * u : pane?.radius === "round" ? Math.min(f.w.to, f.h.to) : (pane?.radius ?? 14) * u + room;
      if (!this.frameSet || this.calm || f.alpha < 0.05) {
        f.x.jump(f.x.to);
        f.y.jump(f.y.to);
        f.w.jump(f.w.to * (this.calm ? 1 : 1.12));
        f.h.jump(f.h.to * (this.calm ? 1 : 1.12));
        f.w.to /= this.calm ? 1 : 1.12;
        f.h.to /= this.calm ? 1 : 1.12;
        this.frameSet = true;
      }
      f.alpha = approach(f.alpha, 1, 16, dt);
    } else f.alpha = approach(f.alpha, 0, 18, dt);
    if (f.alpha < 0.01) return;
    const [x, y, w, h] = [f.x.step(dt), f.y.step(dt), f.w.step(dt), f.h.step(dt)];
    r.depth(false);
    const thick = 2.6 * u;
    r.through(this.framed, thick * FRAME_REACH);
    compose(M, x, y, 0, 0, 0, 0, 1);
    r.frame(M, Math.max(4, w), Math.max(4, h), Math.min(f.r, w, h), thick, anchor?.pose.tint ?? this.tint, f.alpha);
    r.through(null);
  }
}

export const stage = new Stage();
if (import.meta.env.DEV) Object.assign(window, { __bpStage: stage });

/** Which side of the cube a section is on. */
export const faceOf = (section: Section): Face => (section === "search" ? "library" : section);
