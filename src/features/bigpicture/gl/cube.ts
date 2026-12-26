import { icon, LOGO, logo, words, wordsWidth, type Cell } from "./glyphs";
import { around, between, clamp, compose, easeBack, easeInOut, easeOut, hash, mat4, mix, mix3, placed, smooth, Spring, spun, turned, undone, type Quat, type Vec3 } from "./math";
import { Flights, PieceList, Swarm } from "./pieces";
import type { Renderer } from "./renderer";
import { faceLights, held, lightOf, SECTIONS, toward, type Face, type Turn } from "./sections";
import type { Picture } from "./textures";

/**
 * The glass cube Big Picture turns around (D-390): its main menu, a section on each side, and inside it
 * the section's icon made of little cubes that wear the library's own covers. On entering a section the
 * cube goes to its corner and its pieces fly out to become what's there; going back they return to it.
 */

const STILL: Quat = [0, 0, 0, 1];
const TURN = 0.46;
/** The startup (D-399), in seconds: the logo is whole and the glass closes round it; it becomes the menu's icon; done. */
const WHOLE = 1.6;
const BECOMES = 3.0;
/** The logo's cubes are as small as fits in the glass. */
const LOGO_FIT = 8.4 / (LOGO / 2);

export interface CubeFrame {
  now: number;
  dt: number;
  width: number;
  height: number;
  /** The page's unit: 1 at 1080 lines. */
  unit: number;
  calm: boolean;
  sheet: Picture | null;
}

export class Cube {
  face: Face = "home";
  /** The side it came to the top or the bottom from. */
  from: Face = "home";
  /** The menu at the room's middle, in its corner, or away. */
  place: "menu" | "corner" | "away" = "away";
  private q: Quat = STILL;
  private q0: Quat = STILL;
  private q1: Quat = STILL;
  private turnAt = -10;
  private readonly lights = faceLights();
  /** 0 in its corner, 1 at the middle. */
  private readonly out = new Spring(0, 0, 90, 16);
  private readonly shown = new Spring(0, 0, 120, 22);
  private readonly press = new Spring(0, 0, 260, 15);
  readonly icon = new Swarm({ stiffness: 120, damping: 14 });
  private readonly title = new Swarm({ stiffness: 170, damping: 17 });
  private titleShown = 0;
  private titleText = "";
  readonly flights = new Flights();
  private readonly model = mat4();
  private readonly plate = mat4();
  private readonly inside = new PieceList();
  private readonly letters = new PieceList();
  /** The specks in the air: here only so there's one list of them. */
  readonly motes = new PieceList();
  /** The startup's own time, while it plays. */
  private bootAt: number | null = null;
  private booted = false;
  /** Since when its sides say where they lead: the logo has the glass for itself until then. */
  private named = -10;
  /** Where the cube's middle is and how big it is now, for what flies in and out of it. */
  readonly at: Vec3 = [0, 0, 0];
  half = 100;
  private tint: Vec3 = lightOf("home");
  /** How far the labels are along: the side shown before, and since when. */
  private before: { face: Face; from: Face } | null = null;

  /** Shows the menu at a side. */
  menu(face: Face, now: number, options: { from?: Face; instant?: boolean; gather?: Vec3[] } = {}) {
    const was = this.place;
    this.place = "menu";
    if (options.from) this.from = options.from;
    if (was !== "menu" || face !== this.face) {
      this.face = face;
      this.q = this.q1 = this.q0 = held(face, this.from);
      this.turnAt = -10;
      this.before = null;
    }
    this.out.to = 1;
    this.shown.to = 1;
    if (options.instant) {
      this.out.jump(1);
      this.shown.jump(1);
    }
    const gather = options.gather;
    const cells = icon(SECTIONS[face].icon);
    if (gather?.length) {
      // From where the things were, back into the cube.
      this.icon.pieces.length = 0;
      const cell = this.cell(1);
      this.icon.shape(cells, { stagger: 0.22, from: (i) => { const g = gather[i % gather.length]; return [(g[0] + (hash(i) - 0.5) * 60) / cell, (g[1] + (hash(i + 0.3) - 0.5) * 60) / cell, (g[2] + 40) / cell]; } });
    } else this.icon.shape(cells, { stagger: 0.2, burst: was === "corner" ? 0 : 8 });
    this.say(SECTIONS[face].name, now);
  }

  /** Turns to the side that way, and says which it is. */
  turn(way: Turn, now: number): Face {
    const next = toward(this.face, way, this.from);
    this.go(next, now, way);
    return next;
  }

  go(next: Face, now: number, way?: Turn) {
    if (next === this.face) return;
    this.before = { face: this.face, from: this.from };
    if (next === "profile" || next === "options") {
      if (this.face !== "profile" && this.face !== "options") this.from = this.face;
    } else this.from = next;
    this.face = next;
    this.q0 = this.q;
    this.q1 = held(next, this.from);
    this.turnAt = now;
    const push: Vec3 = way === "right" ? [-26, 0, 0] : way === "left" ? [26, 0, 0] : way === "up" ? [0, -26, 0] : way === "down" ? [0, 26, 0] : [0, 0, 20];
    this.icon.shape(icon(SECTIONS[next].icon), { burst: 26, push, stagger: 0.16 });
    this.say(SECTIONS[next].name, now, push);
  }

  /** Can't go there: a nudge that way. */
  nudge(way: Vec3) {
    this.icon.kick(4, way);
    this.press.v += 3;
  }

  /** Into the section: the cube to its corner, its pieces out to the places given (or just away). */
  enter() {
    this.place = "corner";
    this.out.to = 0;
    this.shown.to = 1;
    this.press.v += 6;
  }

  away() {
    this.place = "away";
    this.shown.to = 0;
  }

  /** Straight to a section without the menu. */
  corner(instant: boolean) {
    this.place = "corner";
    this.out.to = 0;
    this.shown.to = 1;
    if (instant) {
      this.out.jump(0);
      this.shown.jump(1);
    }
  }

  /** In its corner, the side it shows is the section's. */
  side(face: Face, now: number) {
    if (face === this.face) return;
    if (face === "profile" || face === "options") {
      if (this.face !== "profile" && this.face !== "options") this.from = this.face;
    } else this.from = face;
    this.face = face;
    this.q0 = this.q;
    this.q1 = held(face, this.from);
    this.turnAt = now;
    this.titleText = "";
  }

  /** Whether the startup has got to where the menu can be used. */
  bootDone(now: number) {
    return this.bootAt === null || now - this.bootAt > BECOMES;
  }

  private say(text: string, now: number, push: Vec3 = [0, 0, 0]) {
    if (text === this.titleText) return;
    this.titleText = text;
    const cells = words(text);
    // The first one rises, each cube under its own place, one letter after another.
    if (!this.title.pieces.length) this.title.shape(cells, { order: "same", from: (i) => [cells[i].x, cells[i].y - 5, -3], late: (cell) => 0.012 * (cell.x + 24) });
    else this.title.shape(cells, { burst: 10, push: [push[0] * 0.5, push[1] * 0.5, 0], stagger: 0.1 });
    void now;
  }

  /** Where the icon's cubes are in the room: what flies out on entering starts there. */
  starts(): Vec3[] {
    const cell = this.cell(this.out.x);
    return this.icon.pieces.filter((p) => p.wanted).map((p) => [this.at[0] + p.x * cell, this.at[1] + p.y * cell, this.at[2] + p.z * cell]);
  }

  private cell(out: number) {
    return this.unit * mix(1.5, 15.5 * this.fit, out);
  }
  private unit = 1;
  /** A wide icon's cubes are smaller, so that as the cube sways it never reaches the words along its edges. */
  private fit = 1;
  private readonly fits = new Map<Face, number>();
  private fitOf(face: Face): number {
    let fit = this.fits.get(face);
    if (!fit) {
      let most = 1;
      for (const p of icon(SECTIONS[face].icon, 1)) most = Math.max(most, Math.abs(p.x) + 0.5, Math.abs(p.y) + 0.5);
      this.fits.set(face, (fit = Math.min(1, 6.6 / most)));
    }
    return fit;
  }

  // ---------------------------------------------------------------- the startup

  boot(face: Face, now: number) {
    this.place = "menu";
    // Held with that side in front, however it was left last time (D-408).
    this.face = this.from = face;
    this.q = this.q0 = this.q1 = held(face, face);
    this.turnAt = -10;
    this.before = null;
    this.bootAt = now;
    this.booted = false;
    this.out.jump(1);
    this.shown.jump(0);
    this.title.pieces.length = 0;
    this.titleText = "";
    this.fit = LOGO_FIT;
    // From all around the room, wearing the library's covers; each takes the logo's colour as it gets there.
    // It's the same cubes all along, the logo's and then the icon's: none is ever where another is.
    this.icon.pieces.length = 0;
    this.icon.pull(48, 11.6);
    this.icon.dyeing = 6;
    this.icon.dyedNear = 40;
    this.icon.shape(logo(), {
      stagger: 0.55,
      order: "same",
      from: (i) => {
        const a = hash(i) * Math.PI * 2;
        const far = 150 + 190 * hash(i + 0.4);
        return [Math.cos(a) * far, Math.sin(a) * far * 0.7, (hash(i + 0.7) - 0.75) * 200];
      },
    });
    this.icon.pieces.forEach((p, i) => {
      // Around as they come in, not straight.
      p.vx = -p.y * 1.7;
      p.vy = p.x * 1.7;
      p.spinning = (hash(i) - 0.5) * 22;
      p.shown = 0.4;
      p.dye = p.glow = 0;
      p.tall = 1;
    });
  }
  get booting() {
    return this.bootAt !== null;
  }
  /** To its end at once: any button does. */
  skipBoot(now: number) {
    if (this.bootAt !== null) this.bootAt = Math.min(this.bootAt, now - BECOMES);
  }

  /** Draws it; `true` while anything of it moves by itself beyond its sway. */
  draw(r: Renderer, f: CubeFrame) {
    const { now, dt, unit, width, height, calm } = f;
    this.unit = unit;
    const boot = this.bootAt === null ? 9 : now - this.bootAt;
    if (this.bootAt !== null && boot > WHOLE && !this.booted) {
      // The logo is whole: the glass closes round it.
      this.booted = true;
      this.shown.to = 1;
      this.shown.v = 8;
      this.press.v = 9;
      this.icon.pull(120, 14);
      this.icon.dyeing = 7;
      this.icon.dyedNear = Infinity;
      this.say("Digitify", now);
    }
    if (this.bootAt !== null && boot > BECOMES) {
      // And its cubes go on to be the icon of the side it's at.
      this.bootAt = null;
      this.named = now;
      this.icon.shape(icon(SECTIONS[this.face].icon), { burst: 12, stagger: 0.18 });
      this.say(SECTIONS[this.face].name, now);
    }
    if (calm) {
      this.out.jump(this.out.to);
      this.shown.jump(this.bootAt === null || this.booted ? this.shown.to : 0);
      this.press.jump(0);
    }
    const out = this.out.step(dt);
    const shown = clamp(this.shown.step(dt), 0, 1.1);
    const press = this.press.step(dt);
    this.icon.step(dt);
    this.title.step(dt);
    const wantTitle = this.place === "menu" && (this.bootAt === null || this.booted) ? 1 : 0;
    this.titleShown += (wantTitle - this.titleShown) * (1 - Math.exp(-dt * (wantTitle ? 10 : 16)));

    // Its turn: quickly round, a little past, and back.
    const t = calm ? 1 : clamp((now - this.turnAt) / TURN);
    this.q = between(this.q0, this.q1, t < 1 ? easeBack(easeOut(t) * 0.35 + easeInOut(t) * 0.65, 1.1) : 1);
    const moving = Math.sin(Math.PI * clamp((now - this.turnAt) / TURN));

    // Where it is: floating at the middle, or small in the corner.
    const big = 214 * unit;
    const small = 25 * unit;
    this.half = mix(small, big, clamp(out, -0.05, 1.2)) * (1 - 0.06 * moving) * (1 - press * 0.02);
    const bob = calm ? 0 : Math.sin(now * 0.8) * 7 * unit * clamp(out);
    const corner: Vec3 = [-width / 2 + 74 * unit, height / 2 - 62 * unit, 0];
    const o = clamp(out, 0, 1.15);
    this.at[0] = mix(corner[0], 0, o);
    this.at[1] = mix(corner[1], 46 * unit, o) + bob + Math.sin(Math.PI * clamp(out)) * 60 * unit * (this.place === "corner" ? 1 : -0.3);
    this.at[2] = mix(corner[2], -120 * unit, o);
    const at = this.at;

    const sway: Quat = calm
      ? turned(around(1, 0, 0, 0.12 * o), around(0, 1, 0, -0.16 * o))
      : turned(around(1, 0, 0, mix(0.35, 0.10 + Math.sin(now * 0.53) * 0.075, o)), around(0, 1, 0, mix(now * 0.55, Math.sin(now * 0.41) * 0.17, o)));
    const hold = turned(sway, this.q);
    const tint = lightOf(this.face);
    this.fit += ((this.bootAt === null ? this.fitOf(this.face) : LOGO_FIT) - this.fit) * (this.icon.pieces.length ? 1 - Math.exp(-dt * 9) : 1);
    this.tint = mix3(this.tint, tint, 1 - Math.exp(-dt * 9));

    // The icon, turned a little less than the glass; as the startup's cubes come together, swinging round to face you.
    const come = this.bootAt === null ? 0 : 1 - easeOut(clamp((boot - 0.1) / 1.9));
    const lean = turned(turned(around(0.2, 0.98, 0, come * 2.6), around(1, 0, 0, come * 0.6)), turned(around(1, 0, 0, 0.06 + (calm ? 0 : Math.sin(now * 0.53 - 0.5) * 0.10)), around(0, 1, 0, calm ? -0.22 : Math.sin(now * 0.41 - 0.6) * 0.34)));
    const pieces = (glow: number) => {
      this.inside.clear();
      this.icon.write(this.inside, at, lean, this.cell(clamp(out)), mix3(this.tint, [0.85, 0.87, 0.95], 0.3), { cover: true, glow, alpha: clamp(o * 1.6), size: 0.47, solid: true, far: this.bootAt === null ? 0 : 1.6 });
      r.depth(true);
      r.pieces(this.inside, f.sheet);
    };
    // The startup's, before there's glass.
    if (this.bootAt !== null && shown <= 0.004) pieces(0.04 + 0.3 * smooth((boot - WHOLE + 0.35) / 0.35));
    if (shown <= 0.004) {
      this.drawFlights(r, now, f.sheet);
      return;
    }

    // ---------- the cube
    placed(this.model, at[0], at[1], at[2], hold, 1);
    const radius = this.half * mix(0.24, 0.17, clamp(o));
    const tiny = 1 - smooth(o * 2.5);
    const pulse = clamp(moving * 0.8 + Math.abs(press) * 0.5 + (this.bootAt !== null ? 1.2 * (1 - smooth((boot - WHOLE) / 0.9)) : 0), 0, 2);
    r.depth(true, false);
    r.blend(true);
    r.cube(true, this.model, this.half, radius, this.lights, clamp(shown), pulse, tiny);
    // The light within.
    compose(this.plate, at[0], at[1], at[2], 0, 0, 0, 1);
    r.depth(false);
    r.light(this.plate, this.half * 3.1, this.half * 3.1, this.tint, (0.16 + 0.10 * pulse) * clamp(shown) * o);

    if (o > 0.02) pieces(0.10 + 0.2 * pulse);
    r.depth(true, false);
    r.blend(false);
    r.cube(false, this.model, this.half, radius, this.lights, clamp(shown), pulse, tiny);
    r.blend(true);
    if (o > 0.35) this.labels(r, sway, clamp((o - 0.35) / 0.5) * clamp(shown) * (this.bootAt !== null ? 0 : smooth((now - this.named - 0.1) / 0.4)), t);

    // ---------- its name, in tiles below
    if (this.titleShown > 0.01 || this.title.pieces.length) {
      this.letters.clear();
      const cell = Math.min(11.5 * unit, (width * 0.8) / Math.max(20, wordsWidth(this.titleText)));
      const lift = (p: { x: number }) => (calm ? 0 : 0.5 * Math.max(0, Math.sin(now * 2.2 - p.x * 0.16)) ** 12);
      this.title.write(this.letters, [0, -height / 2 + 186 * unit, 20 * unit], turned(around(1, 0, 0, 0.16), around(0, 1, 0, calm ? 0 : Math.sin(now * 0.5) * 0.05)), cell, mix3(this.tint, [1, 1, 1], 0.42), { glow: 0.16, alpha: this.titleShown, size: 0.47, deep: 1.5, wave: lift });
      r.depth(true);
      r.pieces(this.letters, null);
    }
    this.drawFlights(r, now, f.sheet);
  }

  private drawFlights(r: Renderer, now: number, sheet: Picture | null) {
    if (!this.flights.flying) return;
    this.letters.clear();
    this.flights.write(this.letters, now);
    r.depth(true);
    r.pieces(this.letters, sheet);
  }

  /** What's on each side of the one in front, along its edges, as it's turned. */
  private labels(r: Renderer, sway: Quat, alpha: number, t: number) {
    r.depth(false);
    const draw = (face: Face, from: Face, level: number) => {
      if (level <= 0.01) return;
      // How far that side is from facing you.
      const off = turned(sway, turned(this.q, undone(held(face, from))));
      const z = this.half * 1.004;
      const edge = this.half * 0.80;
      for (const way of ["up", "right", "down", "left"] as const) {
        const next = toward(face, way, from);
        const picture = r.pictures.words(SECTIONS[next].name);
        const high = this.half * 0.205;
        const wide = (high * picture.width) / picture.height;
        const [x, y, roll] = way === "up" ? [0, edge, 0] : way === "down" ? [0, -edge, 0] : way === "right" ? [edge, 0, -Math.PI / 2] : [-edge, 0, Math.PI / 2];
        const p = spun(off, [x, y, z]);
        const facing = spun(off, [0, 0, 1])[2];
        placed(this.plate, this.at[0] + p[0], this.at[1] + p[1], this.at[2] + p[2], turned(off, around(0, 0, 1, roll)), 1);
        r.words(this.plate, wide, high, picture, mix3(lightOf(next), [1, 1, 1], 0.86), level * smooth((facing - 0.25) / 0.5));
      }
    };
    if (this.before && t < 1) draw(this.before.face, this.before.from, alpha * (1 - smooth(t * 1.8)));
    draw(this.face, this.from, alpha * smooth(t * 1.8 - 0.55));
    if (t >= 1) this.before = null;
  }

  /** Where the menu's sides are on the page, for its buttons: the cube's middle and how far its face reaches. */
  static layout(unit: number, height: number, distance: number) {
    // As drawn: a cube 214 units to each side, its front nearer than the page by what sticks out of it.
    const near = distance / (distance - (214 - 120) * unit);
    return { x: 0, y: height / 2 - 46 * unit * near, half: 214 * unit * near };
  }

  /** The pieces that fly from the cube to where the section's things are. */
  scatter(now: number, to: { x: number; y: number; z: number }[], calm: boolean) {
    if (calm || !to.length) return;
    const starts = this.starts();
    const count = Math.min(starts.length, 260);
    for (let i = 0; i < count; i++) {
      const target = to[i % to.length];
      const from = starts[i];
      const late = hash(i * 2.3) * 0.12;
      this.flights.send({
        from,
        to: [target.x + (hash(i) - 0.5) * 50 * this.unit, target.y + (hash(i + 0.2) - 0.5) * 60 * this.unit, target.z + 10],
        at: now + late,
        lasts: 0.36 + 0.14 * hash(i * 1.9),
        arc: [(hash(i * 3.3) - 0.5) * 260 * this.unit, (hash(i * 4.3) - 0.5) * 260 * this.unit, (120 + 260 * hash(i * 5.3)) * this.unit],
        size: [7.2 * this.unit, 3 * this.unit],
        color: mix3(this.tint, [0.9, 0.9, 1], 0.3),
        glow: 0.35,
        tile: i % 64,
        spin: 9,
        fade: "arriving",
      });
    }
  }
}

export type { Cell };
