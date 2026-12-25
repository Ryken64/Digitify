import { artworkUrl } from "../../../lib/api";
import { drawBack, drawSpine, type Back, type Spine } from "./backs";
import { iconRows, type IconName } from "./glyphs";
import { hash } from "./math";

/**
 * The library's covers as pictures the graphics card holds (D-390): brought as they're needed, the
 * small ones first, a few handed over a frame so nothing stutters, and the ones not seen lately let go
 * when there are too many. Also the pictures drawn here: covers for what has none, and words.
 */

export interface Picture {
  texture: WebGLTexture;
  width: number;
  height: number;
  /** When it arrived, so it can come in softly. */
  since: number;
  used: number;
  bytes: number;
  /** Stops what keeps changing it (a moving cover, a clip). */
  stop?: () => void;
}

/** What's printed on a thing: a cover of the library, or one drawn for what has none. */
export interface Print {
  key: string | null;
  /** A whole address instead of a cover's key: a photo itself, a cover online. */
  url?: string;
  /** Without artwork. */
  title?: string;
  color?: string | null;
  icon?: IconName;
  /** How the user framed it (D-184): zoomed, moved, or whole. */
  view?: { zoom: number; x: number; y: number; fit?: string } | null;
  /** A cover of quite another shape than its place (another region's box) is seen whole, never cut (D-148). */
  whole?: boolean;
  /** Its own shape (width / height), on something of another: seen whole there, framed as it is in its own (D-398). */
  box?: number;
}

const BUDGET = 400 * 1024 * 1024;
const AT_ONCE = 12;
/** One that isn't there is asked for again after a while; one that didn't come, soon, a few times (D-404). */
const FAILED = 30_000;
const AGAIN = [250, 900, 2500];
/** A cover's small picture is kept as it is: 400 points across. */
const SMALL = 720;

class Missing extends Error {}

type Source = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

async function open(url: string, most: number): Promise<Source> {
  if (typeof createImageBitmap === "function") {
    const response = await fetch(url);
    if (response.status === 404) throw new Missing();
    if (!response.ok) throw new Error(`${response.status}`);
    const bitmap = await createImageBitmap(await response.blob());
    const large = Math.max(bitmap.width, bitmap.height);
    if (large <= most) return bitmap;
    const scale = most / large;
    const small = await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * scale), resizeHeight: Math.round(bitmap.height * scale), resizeQuality: "high" });
    bitmap.close();
    return small;
  }
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  return image;
}

let tiny: CanvasRenderingContext2D | null = null;
/**
 * The colour a picture is remembered by: the hue there's most of, not the grey they all make together
 * (D-405). Its box and its spine are of it.
 */
function colorOf(source: Source): string | undefined {
  const N = 20;
  if (!tiny) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = N;
    tiny = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!tiny) return undefined;
  let data: Uint8ClampedArray;
  try {
    tiny.imageSmoothingQuality = "medium";
    tiny.drawImage(source, 0, 0, N, N);
    data = tiny.getImageData(0, 0, N, N).data;
  } catch {
    return undefined;
  }
  const hues = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  const all = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    all[0] += r;
    all[1] += g;
    all[2] += b;
    const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
    const much = most - least;
    if (much < 24) continue;
    const hue = (most === r ? (g - b) / much + 6 : most === g ? (b - r) / much + 2 : (r - g) / much + 4) % 6;
    const into = hues[Math.floor(hue * 2) % 12];
    into[0] += r * much;
    into[1] += g * much;
    into[2] += b * much;
    into[3] += much;
  }
  // Two neighbours together: a hue on the line between them counts whole.
  let best = [0, 0, 0, 0];
  hues.forEach((one, i) => {
    const pair = one.map((n, j) => n + hues[(i + 1) % 12][j]);
    if (pair[3] > best[3]) best = pair;
  });
  const count = N * N;
  const [r, g, b] = best[3] > count * 9 ? best.slice(0, 3).map((n) => n / best[3]) : all.map((n) => n / count);
  return `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
}

interface Decoder {
  decode: (options: { frameIndex: number }) => Promise<{ image: { duration: number | null; displayWidth: number; displayHeight: number; close: () => void } }>;
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
  close: () => void;
}

export class Pictures {
  private readonly held = new Map<string, Picture>();
  private readonly wanted = new Map<string, { url: string; most: number; at: number; first: boolean }>();
  /** On their way, or here and waiting to be handed over: asked for only once (D-404). */
  private readonly coming = new Set<string>();
  private readonly failed = new Map<string, number>();
  /** Those that didn't come, how many times, and when to ask again. */
  private readonly again = new Map<string, { tries: number; at: number }>();
  /** What's asked for now is on screen, not just near it: it goes first. */
  first = false;
  private readonly ready: { id: string; source: Source }[] = [];
  private loading = 0;
  /** Which lot this is: all are let go of at once. */
  private all = 0;
  private bytes = 0;
  private frame = 0;
  private readonly anisotropy: { ext: EXT_texture_filter_anisotropic; most: number } | null;
  /** A plain grey dot: a picture is always bound, whatever happens. */
  readonly blank: WebGLTexture;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    /** Something arrived: draw again. */
    private readonly changed: () => void,
  ) {
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    this.anisotropy = ext ? { ext, most: Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) } : null;
    this.blank = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 42, 52, 255]));
  }

  /** The picture for a print, asked for if it isn't here; meanwhile, the small one if that is. */
  of(print: Print | null | undefined, big: boolean, aspect = 1): Picture | null {
    if (!print) return null;
    if (print.url) {
      const id = `url:${print.url}`;
      const found = this.get(id, print.url, 1400);
      if (found || !this.failed.has(id)) return found;
    }
    if (print.key) {
      const small = `thumb:${print.key}`;
      // Large on the page: the small one stands in until the whole one is here (or for good, if there isn't one).
      const large = big ? this.get(`cover:${print.key}`, artworkUrl(print.key, "cover"), 1400) : null;
      if (large) return large;
      const found = this.get(small, artworkUrl(print.key, "thumb"), SMALL);
      if (found || !this.failed.has(small)) return found;
    }
    return this.drawn(print, aspect);
  }

  /** The colour a cover is remembered by, once it's been here; the same from then on, whichever size of it shows. */
  colorOf(print: Print | null | undefined): string | null {
    return (print?.key && this.colors.get(print.key)) || print?.color || null;
  }
  private readonly colors = new Map<string, string>();

  /** A picture that's here, or asked for. */
  private get(id: string, url: string, most: number): Picture | null {
    const picture = this.held.get(id);
    if (picture) {
      picture.used = this.frame;
      return picture;
    }
    if (this.coming.has(id)) return null;
    const failed = this.failed.get(id);
    if (failed !== undefined && performance.now() - failed < FAILED) return null;
    const wanted = this.wanted.get(id);
    if (wanted) {
      wanted.at = this.frame;
      wanted.first ||= this.first;
      return null;
    }
    const again = this.again.get(id);
    if (!again || performance.now() >= again.at) this.wanted.set(id, { url, most, at: this.frame, first: this.first });
    return null;
  }

  /** Whether a print's own picture has been found missing, so a drawn one stands in. */
  missing(print: Print | null | undefined): boolean {
    if (!print) return true;
    return print.key ? this.failed.has(`thumb:${print.key}`) : !print.url || this.failed.has(`url:${print.url}`);
  }

  /** Once a frame: hands over what has arrived, asks for what's wanted, lets go of what isn't. */
  step(now: number) {
    this.frame++;
    // As many as fit in a moment of the frame, however slow this computer is; one at least.
    const until = performance.now() + 2.5;
    while (this.ready.length) {
      const { id, source } = this.ready.shift()!;
      this.coming.delete(id);
      const key = /^(?:thumb|cover):(.+)$/.exec(id)?.[1];
      if (key && !this.colors.has(key)) {
        const color = colorOf(source);
        if (color) this.colors.set(key, color);
      }
      this.put(id, source, now);
      if (performance.now() > until) break;
    }
    if (this.loading < AT_ONCE && this.wanted.size) {
      // What's on screen first, then what was asked for last; what nobody asks for any more isn't brought.
      const list = [...this.wanted].filter(([, want]) => this.frame - want.at < 30).sort((a, b) => Number(b[1].first) - Number(a[1].first) || b[1].at - a[1].at);
      this.wanted.clear();
      for (const [id, want] of list) {
        if (this.loading >= AT_ONCE) {
          this.wanted.set(id, want);
          continue;
        }
        this.loading++;
        this.coming.add(id);
        const all = this.all;
        open(want.url, want.most)
          .then(
            (source) => {
              // Let go of meanwhile: Big Picture was left.
              if (all !== this.all) return;
              this.ready.push({ id, source });
              this.failed.delete(id);
              this.again.delete(id);
            },
            (error) => {
              if (all !== this.all) return;
              this.coming.delete(id);
              const tries = this.again.get(id)?.tries ?? 0;
              if (error instanceof Missing || tries >= AGAIN.length) {
                this.again.delete(id);
                this.failed.set(id, performance.now());
              } else this.again.set(id, { tries: tries + 1, at: performance.now() + AGAIN[tries] });
            },
          )
          .finally(() => {
            this.loading--;
            this.changed();
          });
      }
    }
    if (this.bytes > BUDGET) this.trim();
  }

  get busy() {
    return this.loading > 0 || this.ready.length > 0 || this.wanted.size > 0;
  }

  private trim() {
    const old = [...this.held].filter(([, p]) => this.frame - p.used > 120).sort((a, b) => a[1].used - b[1].used);
    for (const [id, picture] of old) {
      if (this.bytes < BUDGET * 0.75) break;
      this.drop(id, picture);
    }
  }
  private drop(id: string, picture: Picture) {
    picture.stop?.();
    this.gl.deleteTexture(picture.texture);
    this.bytes -= picture.bytes;
    this.held.delete(id);
  }

  private upload(texture: WebGLTexture, source: TexImageSource) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  private put(id: string, source: Source, now: number): Picture {
    const { gl } = this;
    const old = this.held.get(id);
    if (old) this.drop(id, old);
    const texture = gl.createTexture()!;
    const [width, height] = [source.width, source.height];
    this.upload(texture, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [name, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    if (this.anisotropy) gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, this.anisotropy.most);
    if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) source.close();
    const picture: Picture = { texture, width, height, since: now, used: this.frame, bytes: Math.round(width * height * 4 * 1.34) };
    this.bytes += picture.bytes;
    this.held.set(id, picture);
    if (/^(thumb|cover):.{29,}anim$/.test(id) && !artworkUrl(id.split(":")[1]).endsWith("?still")) this.moving(picture, artworkUrl(id.split(":")[1], "cover"));
    return picture;
  }

  /** An animated cover (D-214) keeps moving while it's seen. */
  private moving(picture: Picture, url: string) {
    const Maker = (window as unknown as { ImageDecoder?: new (options: { data: ArrayBuffer; type: string }) => Decoder }).ImageDecoder;
    if (!Maker) return;
    let on = true;
    let decoder: Decoder | null = null;
    picture.stop = () => {
      on = false;
      decoder?.close();
    };
    void (async () => {
      const response = await fetch(url);
      const type = response.headers.get("content-type") ?? "image/gif";
      decoder = new Maker({ data: await response.arrayBuffer(), type });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount ?? 1;
      if (count < 2) return;
      for (let i = 0; on; i = (i + 1) % count) {
        // Off screen it waits, and goes on from there.
        while (on && this.frame - picture.used > 5) await new Promise((r) => setTimeout(r, 250));
        if (!on) break;
        const { image } = await decoder.decode({ frameIndex: i });
        if (on) {
          this.upload(picture.texture, image as unknown as TexImageSource);
          this.gl.generateMipmap(this.gl.TEXTURE_2D);
          this.changed();
        }
        const wait = (image.duration ?? 100_000) / 1000;
        image.close();
        await new Promise((r) => setTimeout(r, Math.max(20, wait)));
      }
    })().catch(() => {});
  }

  /** A clip playing on a thing: its picture is the video's, now. */
  clip(video: HTMLVideoElement): Picture | null {
    if (video.readyState < 2 || !video.videoWidth) return null;
    const id = `clip:${video.src}`;
    let picture = this.held.get(id);
    if (!picture) {
      const { gl } = this;
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const [name, value] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ])
        gl.texParameteri(gl.TEXTURE_2D, name, value);
      picture = { texture, width: video.videoWidth, height: video.videoHeight, since: performance.now(), used: this.frame, bytes: video.videoWidth * video.videoHeight * 4 };
      this.bytes += picture.bytes;
      this.held.set(id, picture);
    }
    picture.used = this.frame;
    this.upload(picture.texture, video);
    return picture;
  }

  /** A cover for what has none: its colour, its kind's icon in tiles and its name. */
  private drawn(print: Print, aspect: number): Picture | null {
    const shape = Math.round(Math.max(0.4, Math.min(2.4, aspect)) * 20) / 20;
    const id = `drawn:${shape}:${print.color ?? ""}:${print.icon ?? ""}:${print.title ?? ""}`;
    const found = this.held.get(id);
    if (found) {
      found.used = this.frame;
      return found;
    }
    const canvas = document.createElement("canvas");
    canvas.width = shape >= 1 ? 480 : Math.round(480 * shape);
    canvas.height = Math.round(canvas.width / shape);
    drawCover(canvas, print);
    return this.put(id, canvas, performance.now());
  }

  private readonly drawing = new Set<string>();
  /** What a thing's back says (D-401), drawn while there's nothing else to do, so no frame waits for it. */
  back(back: Back, aspect: number): Picture | null {
    const shape = Math.round(Math.max(0.5, Math.min(2, aspect)) * 50) / 50;
    const wide = shape >= 1 ? 1100 : 1100 * shape;
    return this.made(`back:${shape}:${Object.values(back).join("|")}`, wide, wide / shape, (canvas) => drawBack(canvas, back));
  }

  /** A thing's spine, so many times as long as it's thick. */
  spine(spine: Spine, long: number): Picture | null {
    const times = Math.round(Math.max(4, Math.min(24, long)) * 4) / 4;
    return this.made(`spine:${times}:${Object.values(spine).join("|")}`, 1500 / times, 1500, (canvas) => drawSpine(canvas, spine));
  }

  /** What's drawn here for one thing, when there's a moment for it. */
  private made(id: string, width: number, height: number, paint: (canvas: HTMLCanvasElement) => void): Picture | null {
    const found = this.held.get(id);
    if (found) {
      found.used = this.frame;
      return found;
    }
    if (!this.drawing.has(id)) {
      this.drawing.add(id);
      const draw = () => {
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(width);
        canvas.height = Math.round(height);
        paint(canvas);
        this.ready.push({ id, source: canvas });
        this.drawing.delete(id);
        this.changed();
      };
      if (typeof requestIdleCallback === "function") requestIdleCallback(draw, { timeout: 900 });
      else window.setTimeout(draw, 350);
    }
    return null;
  }

  /** Words on a clear plate, for the cube's sides. */
  words(text: string, size = 72): Picture {
    const id = `words:${size}:${text}`;
    const found = this.held.get(id);
    if (found) {
      found.used = this.frame;
      return found;
    }
    const canvas = document.createElement("canvas");
    let context = canvas.getContext("2d")!;
    const set = () => {
      context.font = `800 ${size}px "Archivo Variable", Archivo, sans-serif`;
      if ("fontStretch" in context) (context as unknown as { fontStretch: string }).fontStretch = "expanded";
      if ("letterSpacing" in context) (context as unknown as { letterSpacing: string }).letterSpacing = `${size * 0.02}px`;
      context.textBaseline = "middle";
    };
    set();
    canvas.width = Math.ceil(context.measureText(text).width + size * 0.5);
    canvas.height = Math.ceil(size * 1.35);
    context = canvas.getContext("2d")!;
    set();
    // A soft shadow round them, so they're read on glass of any colour.
    context.shadowColor = "rgba(0, 0, 0, 0.6)";
    context.shadowBlur = size * 0.2;
    context.fillStyle = "#fff";
    context.fillText(text, size * 0.25, canvas.height / 2 + size * 0.04);
    context.fillText(text, size * 0.25, canvas.height / 2 + size * 0.04);
    return this.put(id, canvas, performance.now());
  }

  /** A sheet of 8 × 8 little covers, which the pieces wear. */
  sheet(id: string, draw: (canvas: HTMLCanvasElement) => void): Picture {
    const name = `sheet:${id}`;
    const old = this.held.get(name);
    if (old) {
      old.used = this.frame;
      return old;
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    draw(canvas);
    return this.put(name, canvas, performance.now());
  }

  /** A shortcut's face: its colour in tiles, lit from one corner. */
  tiles(color: string): Picture {
    return this.sheet(`tiles:${color}`, (canvas) => {
      const context = canvas.getContext("2d")!;
      const [n, size] = [13, 512 / 13];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const [x, y] = [i * size, j * size];
          const away = (i * 0.8 + j * 1.2) / (2 * n - 2);
          context.fillStyle = shade(color, Math.max(-0.82, 0.24 - away * 1.02 + (hash(i * 7.3 + j * 31.7) - 0.5) * 0.16));
          context.fillRect(x, y, size + 1, size + 1);
          context.fillStyle = "rgba(255, 255, 255, 0.10)";
          context.fillRect(x, y, size, 1.6);
          context.fillRect(x, y, 1.6, size);
          context.fillStyle = "rgba(0, 0, 0, 0.20)";
          context.fillRect(x, y + size - 1.8, size, 1.8);
          context.fillRect(x + size - 1.8, y, 1.8, size);
        }
    });
  }

  clear() {
    for (const [id, picture] of [...this.held]) this.drop(id, picture);
    this.all++;
    this.wanted.clear();
    this.coming.clear();
    this.again.clear();
    this.failed.clear();
    this.ready.length = 0;
  }
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const part = (v: number) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return `rgb(${part((n >> 16) & 255)}, ${part((n >> 8) & 255)}, ${part(n & 255)})`;
}

function drawCover(canvas: HTMLCanvasElement, print: Print) {
  const context = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  const color = /^#[0-9a-f]{6}$/i.test(print.color ?? "") ? print.color! : "#3a4560";
  const back = context.createLinearGradient(0, 0, w * 0.5, h);
  back.addColorStop(0, shade(color, 0.18));
  back.addColorStop(1, shade(color, -0.55));
  context.fillStyle = back;
  context.fillRect(0, 0, w, h);
  // A grid of tiles, as the room's.
  const cell = Math.min(w, h) / 12;
  context.strokeStyle = "rgba(255,255,255,0.07)";
  context.lineWidth = 1.5;
  context.beginPath();
  for (let x = cell; x < w; x += cell) {
    context.moveTo(x, 0);
    context.lineTo(x, h);
  }
  for (let y = cell; y < h; y += cell) {
    context.moveTo(0, y);
    context.lineTo(w, y);
  }
  context.stroke();
  const small = Math.min(w, h);
  if (print.icon) {
    const rows = iconRows(print.icon);
    const tile = (small * 0.34) / rows[0].length;
    const [ix, iy] = [small * 0.09, small * 0.09];
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== "#") continue;
        context.fillStyle = "rgba(0,0,0,0.25)";
        context.fillRect(ix + i * tile + 1.5, iy + j * tile + 2, tile * 0.86, tile * 0.86);
        context.fillStyle = "rgba(255,255,255,0.92)";
        context.fillRect(ix + i * tile, iy + j * tile, tile * 0.86, tile * 0.86);
      }
    });
  }
  const title = (print.title ?? "").trim();
  if (!title) return;
  let size = small * 0.125;
  const font = () => {
    context.font = `800 ${size}px "Archivo Variable", Archivo, sans-serif`;
  };
  const lines = () => {
    const out: string[] = [];
    let line = "";
    for (const word of title.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > w * 0.84) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  font();
  let rows = lines();
  while ((rows.length > (h > w ? 6 : 4) || rows.some((row) => context.measureText(row).width > w * 0.88)) && size > small * 0.05) {
    size *= 0.9;
    font();
    rows = lines();
  }
  context.textBaseline = "alphabetic";
  context.shadowColor = "rgba(0,0,0,0.45)";
  context.shadowBlur = 10;
  context.fillStyle = "#fff";
  rows.slice(0, 7).forEach((row, i, all) => context.fillText(row, w * 0.08, h * 0.93 - (all.length - 1 - i) * size * 1.08));
  context.shadowBlur = 0;
}
