import { api } from "../api";
import { motionAllowed } from "../../features/reader/chrome";

/**
 * The music's pulse (D-382): what the song playing does right now, for covers that beat with it
 * (D-383) and the visualizer (D-384). The music plays in mpv, which the page never hears, so each
 * song is heard once by the core (bands, level, beats and tempo, 40 times a second) and played back
 * here against the song's place, which mpv reports ten times a second and a clock fills in between.
 * One loop for every listener, running only while something listens and moves.
 */

export interface SongAnalysis {
  bands: number;
  fps: number;
  frames: number;
  bpm: number;
  /** Each frame: its bands, its whole level, its beat (0 to 255). */
  data: Uint8Array;
}

/** Reads the core's analysis (`song_analysis.rs`); null when there's none. */
export function parseAnalysis(buffer: ArrayBuffer): SongAnalysis | null {
  if (buffer.byteLength < 16) return null;
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== "DGVZ" || view.getUint8(4) !== 1) return null;
  const bands = view.getUint8(5);
  const fps = view.getUint16(6, true);
  const frames = view.getUint32(8, true);
  const bpm = view.getFloat32(12, true);
  const data = new Uint8Array(buffer, 16);
  if (data.length < frames * (bands + 2) || fps === 0) return null;
  return { bands, fps, frames, bpm, data };
}

export interface PulseFrame {
  /** Each band now, 0 to 1, smoothed to fall gently. */
  bands: Float32Array;
  /** The whole level now, 0 to 1. */
  level: number;
  /** The beat's swell: up at once on each beat, by its strength, then falling. 0 to 1. */
  beat: number;
  /** Seconds since the last beat (Infinity before the first). */
  sinceBeat: number;
  bpm: number;
  /** The song's place, in seconds. */
  time: number;
  /** Whether the music is moving (playing and heard). */
  playing: boolean;
  /** How present the music is: 1 while it moves, easing to 0 once it's paused and back as it plays. */
  presence: number;
}

type Listener = (frame: PulseFrame, dt: number) => void;

/** How fast a band falls back, in its whole range a second; and a beat's swell, its time constant. */
const FALL = 3.2;
const SWELL = 0.17;
/** Seconds the visuals take to come in as the music plays, and to go once it's paused; and how gently its last sound falls. */
const COME = 0.5;
const GO = 1.5;
const REST = 0.4;

class Pulse {
  private analyses = new Map<number, SongAnalysis | null>();
  private loading = new Map<number, Promise<SongAnalysis | null>>();
  private id: number | null = null;
  private song: SongAnalysis | null = null;
  private clockTime = 0;
  private clockAt = 0;
  private paused = true;
  private listeners = new Set<Listener>();
  private songListeners = new Set<() => void>();
  private raf = 0;
  private last = 0;
  private frame: PulseFrame = { bands: new Float32Array(24), level: 0, beat: 0, sinceBeat: Infinity, bpm: 0, time: 0, playing: false, presence: 0 };

  /** What plays and where: called whenever the player says. */
  follow(id: number | null, time: number, paused: boolean) {
    const now = performance.now();
    if (id !== this.id) {
      this.id = id;
      this.song = id == null ? null : (this.analyses.get(id) ?? null);
      this.clockTime = time;
      this.clockAt = now;
      if (id != null && !this.analyses.has(id) && this.listeners.size > 0) void this.load(id);
      this.songListeners.forEach((fn) => fn());
    } else {
      // Small differences are eased in, so the clock never steps back and forth; a jump (a seek) is taken.
      const predicted = this.paused ? this.clockTime : this.clockTime + (now - this.clockAt) / 1000;
      const off = time - predicted;
      this.clockTime = Math.abs(off) > 0.3 ? time : predicted + off * 0.35;
      this.clockAt = now;
    }
    this.paused = paused;
    this.wake();
  }

  /** Hears a song ahead, so it's ready when it comes (the next in the queue). */
  prefetch(id: number | null | undefined) {
    if (id != null && !this.analyses.has(id) && this.listeners.size > 0) void this.load(id);
  }

  /** The song playing's analysis, if it has one. */
  current(): SongAnalysis | null {
    return this.song;
  }

  /** Called when the song playing, or its analysis, changes. */
  onSong(fn: () => void): () => void {
    this.songListeners.add(fn);
    return () => this.songListeners.delete(fn);
  }

  /** Called every frame while the music moves (and while it settles after). */
  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    // Songs are heard only once something wants them (the first listener asks for the one playing).
    if (this.id != null && !this.analyses.has(this.id)) void this.load(this.id);
    this.wake();
    return () => {
      this.listeners.delete(fn);
    };
  }

  private load(id: number): Promise<SongAnalysis | null> {
    const known = this.loading.get(id);
    if (known) return known;
    const promise = api
      .musicAnalysis(id)
      .then(parseAnalysis)
      .catch(() => null)
      .then((analysis) => {
        this.analyses.set(id, analysis);
        this.loading.delete(id);
        // A few songs kept: the one playing, the next, and some behind.
        if (this.analyses.size > 12) {
          const oldest = this.analyses.keys().next().value;
          if (oldest !== undefined && oldest !== this.id) this.analyses.delete(oldest);
        }
        if (id === this.id) {
          this.song = analysis;
          this.songListeners.forEach((fn) => fn());
          this.wake();
        }
        return analysis;
      });
    this.loading.set(id, promise);
    return promise;
  }

  private wake() {
    if (this.raf || this.listeners.size === 0) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.raf = 0;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const song = this.song;
    const moving = !!song && !this.paused && motionAllowed();
    const time = this.paused ? this.clockTime : this.clockTime + (now - this.clockAt) / 1000;
    const f = this.frame;
    if (f.bands.length !== (song?.bands ?? 24)) f.bands = new Float32Array(song?.bands ?? 24);
    let settled = true;
    if (moving && song) {
      const stride = song.bands + 2;
      const at = Math.max(0, time * song.fps);
      const i = Math.min(song.frames - 1, Math.floor(at));
      const j = Math.min(song.frames - 1, i + 1);
      const frac = at - Math.floor(at);
      const a = i * stride;
      const b = j * stride;
      for (let band = 0; band < song.bands; band++) {
        const target = (song.data[a + band] * (1 - frac) + song.data[b + band] * frac) / 255;
        f.bands[band] = Math.max(target, f.bands[band] - FALL * dt);
      }
      f.level = (song.data[a + song.bands] * (1 - frac) + song.data[b + song.bands] * frac) / 255;
      // The latest beat within the last 0.8 s, and its swell now.
      let beat = 0;
      let since = Infinity;
      const back = Math.ceil(song.fps * 0.8);
      for (let k = i; k >= 0 && k > i - back; k--) {
        const strength = song.data[k * stride + song.bands + 1];
        if (!strength) continue;
        const ago = Math.max(0, time - k / song.fps);
        since = Math.min(since, ago);
        beat = Math.max(beat, (strength / 255) * Math.exp(-ago / SWELL));
      }
      f.beat = beat;
      f.sinceBeat = since;
      f.bpm = song.bpm;
      settled = false;
    } else {
      // Paused, or nothing heard: everything falls to rest, fast at first and then slower, never at once.
      const keep = Math.exp(-dt / REST);
      const rest = (value: number) => (value * keep > 0.002 ? value * keep : 0);
      for (let band = 0; band < f.bands.length; band++) {
        f.bands[band] = rest(f.bands[band]);
        if (f.bands[band]) settled = false;
      }
      f.level = rest(f.level);
      f.beat = rest(f.beat);
      if (f.level || f.beat) settled = false;
      if (song) f.bpm = song.bpm;
    }
    f.presence = moving ? Math.min(1, f.presence + dt / COME) : motionAllowed() ? Math.max(0, f.presence - dt / GO) : 0;
    if (f.presence > 0) settled = false;
    f.time = time;
    f.playing = moving;
    this.listeners.forEach((fn) => fn(f, dt));
    // Kept going while it moves or settles; at rest it stops, with nothing left drawn.
    if (this.listeners.size > 0 && !settled) {
      this.raf = requestAnimationFrame(this.tick);
    }
  };
}

export const pulse = new Pulse();

