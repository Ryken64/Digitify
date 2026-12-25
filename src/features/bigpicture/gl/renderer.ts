import { disc, Mesh, Program, roundCube, Scene, slab, Target } from "./device";
import { camera, mat4, type Mat4, type Vec3 } from "./math";
import type { PieceList } from "./pieces";
import * as S from "./shaders";
import { Pictures, type Picture } from "./textures";

/**
 * Draws Big Picture's room (D-390): the living grid, panes of glass, things with their covers, pieces,
 * the glass cube and the frame around what's chosen, then the bloom and the way to the screen. It knows
 * how each is drawn; the stage says where.
 */

/** What a thing's part is made of (THING_FS). */
export const Material = { Plastic: 0, Cover: 1, Pages: 2, Disc: 3, Clear: 4, Screen: 5, Photo: 6, Metal: 7, Record: 8, Board: 9 } as const;
export type Material = (typeof Material)[keyof typeof Material];

/** The part of the page a thing is seen through, in CSS pixels, and how far in it fades: left, right, top and bottom. */
export interface Through {
  left: number;
  right: number;
  top: number;
  bottom: number;
  fadeLeft: number;
  fadeRight: number;
  fadeTop: number;
  fadeBottom: number;
}

/** How a whole thing looks this moment. */
export interface Shade {
  alpha: number;
  /** Chosen, 0 to 1. */
  lit: number;
  dim: number;
  /** A band of light crossing it, 0 to 1. */
  sweep: number;
  tint: Vec3;
}

export interface Part {
  material: Material;
  color: Vec3;
  color2?: Vec3;
  gloss?: number;
  radius?: number;
  bevel?: number;
  /** The print's margin. */
  inset?: number;
  print?: Picture | null;
  /** The part of the picture shown: its size, then where it starts; and whether that's all of it, over a card. */
  crop?: [number, number, number, number];
  whole?: boolean;
  /** With that: how far in the picture's own box begins, across and down. */
  box?: [number, number];
  /** The colour of the card around a picture seen whole, instead of the picture out of focus (D-405). */
  mat?: Vec3;
  /** What's on its spine. */
  spine?: Picture | null;
  /** What's on its back. */
  back?: Picture | null;
  bend?: number;
  turn?: number;
}

export interface View {
  width: number;
  height: number;
  distance: number;
  eye: [number, number];
  time: number;
  tint: Vec3;
  lights: [number, number];
}

const PANE_FLOATS = 16;

/** Panes to draw together: four numbers each for their place, size, colour and state. */
export class PaneList {
  data = new Float32Array(PANE_FLOATS * 64);
  count = 0;
  add(x: number, y: number, z: number, thick: number, halfW: number, halfH: number, radius: number, bevel: number, color: Vec3, full: number, chosen: number, on: number, alpha: number, solid: number) {
    if (alpha <= 0.004 || halfW <= 0 || halfH <= 0) return;
    if ((this.count + 1) * PANE_FLOATS > this.data.length) {
      const more = new Float32Array(this.data.length * 2);
      more.set(this.data);
      this.data = more;
    }
    this.data.set([x, y, z, thick, halfW, halfH, radius, bevel, color[0], color[1], color[2], full, chosen, on, alpha, solid], this.count++ * PANE_FLOATS);
  }
  clear() {
    this.count = 0;
  }
}

type Parallel = { COMPLETION_STATUS_KHR: number };

/** How far the light around what's chosen goes, in its line's thicknesses. */
export const FRAME_REACH = 13;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly pictures: Pictures;
  private readonly programs: Record<"back" | "thing" | "disc" | "piece" | "cube" | "words" | "frame" | "glow" | "pane" | "down" | "up" | "finish" | "copy", Program>;
  private readonly meshes: { slab: Mesh; disc: Mesh; pieces: Mesh; cube: Mesh; panes: Mesh; none: WebGLVertexArrayObject };
  private readonly half: boolean;
  private readonly scene: Scene;
  private readonly flat: Target;
  private readonly glow: Target[] = [];
  private readonly parallel: Parallel | null;
  private built = false;
  private readonly cam = mat4();
  private view!: View;
  private stamp = 0;
  private readonly stamps = new Map<Program, number>();
  /** The picture's size in its own pixels, and how many of them to a CSS pixel. */
  width = 1;
  height = 1;
  ratio = 1;
  private samples = 4;
  private bloom = true;
  private window: [number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 1, 1, 1, 1];

  constructor(
    readonly canvas: HTMLCanvasElement,
    changed: () => void,
  ) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
    if (!gl) throw new Error("no WebGL2");
    this.gl = gl;
    this.half = !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
    gl.getExtension("OES_texture_float_linear");
    this.parallel = gl.getExtension("KHR_parallel_shader_compile") as Parallel | null;
    const make = (vertex: string, fragment: string) => new Program(gl, vertex, fragment);
    this.programs = {
      back: make(S.FULLSCREEN_VS, S.BACK_FS),
      thing: make(S.SLAB_VS, S.THING_FS),
      disc: make(S.DISC_VS, S.THING_FS),
      piece: make(S.PIECE_VS, S.PIECE_FS),
      cube: make(S.CUBE_VS, S.CUBE_FS),
      words: make(S.WORDS_VS, S.WORDS_FS),
      frame: make(S.WORDS_VS, S.FRAME_FS),
      glow: make(S.WORDS_VS, S.GLOW_FS),
      pane: make(S.PANE_VS, S.PANE_FS),
      down: make(S.FULLSCREEN_VS, S.DOWN_FS),
      up: make(S.FULLSCREEN_VS, S.UP_FS),
      finish: make(S.FULLSCREEN_VS, S.FINISH_FS),
      copy: make(S.FULLSCREEN_VS, S.COPY_FS),
    };
    this.meshes = {
      slab: slab(gl, 5, 3),
      disc: disc(gl),
      pieces: roundCube(gl, 1, 4),
      cube: roundCube(gl, 14),
      panes: slab(gl, 7, 3, 4),
      none: gl.createVertexArray()!,
    };
    this.scene = new Scene(gl, this.half);
    this.flat = new Target(gl, this.half);
    this.pictures = new Pictures(gl, changed);
  }

  /** Whether the shaders are ready; asked each frame until they are, so nothing waits on the driver. */
  ready(): boolean {
    if (this.built) return true;
    const { gl, parallel } = this;
    const all = Object.values(this.programs);
    if (parallel && all.some((program) => !gl.getProgramParameter(program.id, parallel.COMPLETION_STATUS_KHR))) return false;
    all.forEach((program) => program.check());
    this.built = true;
    return true;
  }

  size(width: number, height: number, ratio: number, light: boolean) {
    const [w, h] = [Math.max(2, Math.round(width * ratio)), Math.max(2, Math.round(height * ratio))];
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.width = w;
    this.height = h;
    this.ratio = w / width;
    this.samples = light ? 2 : 4;
    this.bloom = !light;
  }

  private use(name: keyof Renderer["programs"]): Program {
    const program = this.programs[name].use();
    if (this.stamps.get(program) !== this.stamp) {
      this.stamps.set(program, this.stamp);
      const { view } = this;
      program
        .m4("uCamera", this.cam)
        .v2("uScreen", view.width, view.height)
        .xyz("uEye", view.eye[0], view.eye[1], view.distance)
        .f("uTime", view.time)
        .v3("uTint", view.tint)
        .v2("uLights", view.lights[0], view.lights[1]);
    }
    return program;
  }

  begin(view: View) {
    const { gl } = this;
    this.view = view;
    this.stamp++;
    camera(this.cam, view.width, view.height, view.distance, view.eye[0], view.eye[1]);
    this.scene.size(this.width, this.height, this.samples);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.frame);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 1);
    // Only what can be written is cleared: the frame before may have ended with depth closed.
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.through(null);
  }

  /** How far what's here drifts from its place on the page for each step nearer, seen from where the eye is. */
  lean(x: number, y: number): [number, number] {
    const { eye, distance } = this.view;
    return [(eye[0] - x) / distance, (eye[1] - y) / distance];
  }

  /**
   * What follows is seen through this part of the page (or all of it). Light goes `past` its edges, softly, on
   * the sides where nothing more is hidden: it's cut nowhere (D-404).
   */
  through(part: Through | null, past = 0) {
    const { ratio, height, width } = this;
    const spare = (fade: number) => past * Math.max(0, 1 - fade / Math.max(1, past));
    const soft = (fade: number) => Math.max(1, fade * ratio, spare(fade) * ratio);
    this.window = part
      ? [(part.left - spare(part.fadeLeft)) * ratio, (part.right + spare(part.fadeRight)) * ratio, height - (part.bottom + spare(part.fadeBottom)) * ratio, height - (part.top - spare(part.fadeTop)) * ratio, soft(part.fadeLeft), soft(part.fadeRight), soft(part.fadeBottom), soft(part.fadeTop)]
      : [-1e4, width + 1e4, -1e4, height + 1e4, 1, 1, 1, 1];
  }

  depth(test: boolean, write = test) {
    const { gl } = this;
    if (test) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    gl.depthMask(write);
  }
  blend(on: boolean) {
    if (on) this.gl.enable(this.gl.BLEND);
    else this.gl.disable(this.gl.BLEND);
  }
  /** What's drawn from here on is in front of all there is. */
  above() {
    this.gl.depthMask(true);
    this.gl.clear(this.gl.DEPTH_BUFFER_BIT);
  }

  back(options: { grid: number; cell: number; drift: [number, number]; rings: Float32Array; music: number; bands: Float32Array; sides: Float32Array; spread: number }) {
    const { gl } = this;
    this.depth(false);
    this.blend(false);
    gl.bindVertexArray(this.meshes.none);
    this.use("back")
      .f("uGrid", options.grid)
      .f("uCell", options.cell)
      .v2("uDrift", options.drift[0], options.drift[1])
      .list("uRings", 4, options.rings)
      .f("uMusic", options.music)
      .list("uBands", 1, options.bands)
      .list("uSides", 3, options.sides)
      .f("uSpread", options.spread);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  panes(list: PaneList) {
    if (!list.count) return;
    this.use("pane").v4("uWindow", ...(this.window.slice(0, 4) as [number, number, number, number])).v4("uSoft", ...(this.window.slice(4) as [number, number, number, number]));
    this.meshes.panes.drawMany(list.data, list.count * PANE_FLOATS, list.count);
  }

  /** One part of a thing: a slab with rounded edges, or a disc (its hole as `radius`). */
  part(shape: "slab" | "disc", model: Mat4, hx: number, hy: number, hz: number, part: Part, shade: Shade) {
    const program = this.use(shape === "slab" ? "thing" : "disc");
    const w = this.window;
    const crop = part.crop ?? WHOLE;
    program
      .m4("uModel", model)
      .xyz("uHalf", hx, hy, hz)
      .f("uRadius", part.radius ?? 2)
      .f("uBevel", part.bevel ?? 1)
      .i("uMaterial", part.material)
      .v3("uColor", part.color)
      .v3("uColor2", part.color2 ?? part.color)
      .f("uGloss", part.gloss ?? 0.4)
      .f("uInset", part.inset ?? 0)
      .v4("uBend", part.bend ?? 0, 0, 0, 0)
      .f("uTurn", part.turn ?? 0)
      .f("uAlpha", shade.alpha)
      .f("uLit", shade.lit)
      .f("uDim", shade.dim)
      .f("uSweep", shade.sweep)
      .v3("uTint", shade.tint)
      .v4("uWindow", w[0], w[1], w[2], w[3])
      .v4("uSoft", w[4], w[5], w[6], w[7])
      .f("uHasPrint", part.print ? 1 : 0)
      .v4("uCrop", crop[0], crop[1], crop[2], crop[3])
      .f("uWhole", part.whole ? 1 : 0)
      .v2("uPrintBox", part.box?.[0] ?? 0, part.box?.[1] ?? 0)
      .v3("uMat", part.mat ?? part.color)
      .f("uHasSpine", part.spine ? 1 : 0)
      .picture("uSpine", 2, part.spine?.texture ?? this.pictures.blank)
      .f("uHasBack", part.back ? 1 : 0)
      .picture("uBack", 1, part.back?.texture ?? this.pictures.blank)
      .picture("uPrint", 0, part.print?.texture ?? this.pictures.blank);
    (shape === "slab" ? this.meshes.slab : this.meshes.disc).draw();
  }

  /** A sheet of 8 × 8 of the library's covers, put together here from the ones that have arrived. */
  sheetOf(id: string, covers: (Picture | null)[]): Picture {
    const { gl, pictures } = this;
    const sheet = pictures.sheet(id, () => {});
    const frame = gl.createFramebuffer();
    const program = this.programs.copy.use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet.texture, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.meshes.none);
    const have = covers.filter((cover): cover is Picture => !!cover);
    for (let i = 0; i < 64 && have.length; i++) {
      const cover = covers[i % covers.length] ?? have[i % have.length];
      const [w, h] = [Math.min(1, cover.height / cover.width), Math.min(1, cover.width / cover.height)];
      gl.viewport((i % 8) * 64, Math.floor(i / 8) * 64, 64, 64);
      program.picture("uFrom", 0, cover.texture).v4("uPart", w, h, (1 - w) / 2, (1 - h) / 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    return sheet;
  }

  pieces(list: PieceList, sheet: Picture | null) {
    if (!list.count) return;
    const w = this.window;
    this.use("piece").v4("uWindow", w[0], w[1], w[2], w[3]).v4("uSoft", w[4], w[5], w[6], w[7]).picture("uAtlas", 0, sheet?.texture ?? this.pictures.blank);
    this.meshes.pieces.drawMany(list.data, list.count * 16, list.count);
  }

  /** The glass cube's inside, and its near sides, which bend what's behind them. */
  cube(inside: boolean, model: Mat4, half: number, radius: number, faces: Float32Array, alpha: number, pulse: number, small = 0) {
    const { gl } = this;
    if (!inside) this.scene.into(this.flat);
    const program = this.use("cube")
      .m4("uModel", model)
      .xyz("uHalf", half, half, half)
      .f("uRadius", radius)
      .i("uInside", inside ? 1 : 0)
      .f("uAlpha", alpha)
      .f("uPulse", pulse)
      .f("uSmall", small)
      .list("uFaces", 3, faces)
      .picture("uBehind", 0, inside ? this.pictures.blank : this.flat.texture);
    void program;
    gl.cullFace(inside ? gl.FRONT : gl.BACK);
    this.meshes.cube.draw();
    gl.cullFace(gl.BACK);
  }

  /** A flat plate in the room: words, a soft light, or the frame around what's chosen. */
  words(model: Mat4, width: number, height: number, picture: Picture, color: Vec3, alpha: number) {
    this.plate("words", model, width, height).v3("uColor", color).f("uAlpha", alpha).picture("uPrint", 0, picture.texture);
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
  }
  light(model: Mat4, width: number, height: number, color: Vec3, alpha: number) {
    this.plate("glow", model, width, height).v3("uColor", color).f("uAlpha", alpha);
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
  }
  frame(model: Mat4, halfW: number, halfH: number, round: number, thick: number, tint: Vec3, alpha: number) {
    const room = thick * FRAME_REACH;
    const w = this.window;
    this.plate("frame", model, (halfW + room) * 2, (halfH + room) * 2)
      .v4("uWindow", w[0], w[1], w[2], w[3])
      .v4("uSoft", w[4], w[5], w[6], w[7])
      .v2("uBox", halfW, halfH)
      .f("uRound", round)
      .f("uThick", thick)
      .v3("uTint", tint)
      .f("uAlpha", alpha);
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
  }
  private plate(name: "words" | "glow" | "frame", model: Mat4, width: number, height: number): Program {
    this.gl.bindVertexArray(this.meshes.none);
    return this.use(name).m4("uModel", model).v2("uSize", width, height);
  }

  /** From the room to the screen. */
  end(options: { fade: number; flash: number; bloom: number }) {
    const { gl } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    this.scene.into(this.flat);
    gl.bindVertexArray(this.meshes.none);
    let amount = 0;
    if (this.bloom && options.bloom > 0) {
      amount = options.bloom;
      const LEVELS = 5;
      while (this.glow.length < LEVELS) this.glow.push(new Target(gl, this.half));
      gl.disable(gl.BLEND);
      const down = this.programs.down.use();
      let from: { texture: WebGLTexture; width: number; height: number } = this.flat;
      for (let i = 0; i < LEVELS; i++) {
        const to = this.glow[i];
        to.size(Math.max(2, this.width >> (i + 1)), Math.max(2, this.height >> (i + 1)));
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
        gl.viewport(0, 0, to.width, to.height);
        down.picture("uFrom", 0, from.texture).v2("uStep", 1 / from.width, 1 / from.height).f("uFirst", i === 0 ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        from = to;
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const up = this.programs.up.use();
      for (let i = LEVELS - 1; i > 0; i--) {
        const to = this.glow[i - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
        gl.viewport(0, 0, to.width, to.height);
        up.picture("uFrom", 0, this.glow[i].texture).v2("uStep", 0.5 / this.glow[i].width, 0.5 / this.glow[i].height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    this.programs.finish
      .use()
      .picture("uFrom", 0, this.flat.texture)
      .picture("uBloom", 1, amount ? this.glow[0].texture : this.pictures.blank)
      .f("uBloomLevel", amount)
      .f("uFade", options.fade)
      .f("uFlash", options.flash)
      .f("uSeed", (this.stamp % 61) * 0.173);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose() {
    this.pictures.clear();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

const WHOLE: [number, number, number, number] = [1, 1, 0, 0];
