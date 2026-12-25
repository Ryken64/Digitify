// More voices for Digitify's synth (D-391), for Big Picture's own theme and effects: struck glass, a pad
// that opens and closes, a drop, a drum and moving air. All made live, as the rest: nothing is sampled.

import { frequency, type Synth } from "./lounge";

/** Lets every node of a voice go once the last of its sources has ended, so long sessions don't pile them up. */
function until(source: AudioScheduledSourceNode, nodes: AudioNode[]) {
  source.onended = () => nodes.forEach((node) => node.disconnect());
}

export interface Glass {
  gain: number;
  /** How long it rings, in seconds. */
  decay: number;
  /** How bright the strike is, 0 to about 4. */
  bright?: number;
  /** Its overtones: 2 is a soft key, 3.5 glass, 1.41 metal. */
  ratio?: number;
  attack?: number;
  /** Starts this many semitones away and slides into its note. */
  slide?: number;
  /** −1 left, 1 right. */
  pan?: number;
}

/** Something struck: one sine shaken by another, bright at first and soon pure. */
export function glass({ ctx }: Synth, t: number, midi: number, { gain, decay, bright = 1, ratio = 3.5, attack = 0.003, slide = 0, pan = 0 }: Glass, to: AudioNode) {
  const note = frequency(midi);
  const end = t + attack + decay + 0.05;
  const body = ctx.createOscillator();
  const strike = ctx.createOscillator();
  const depth = ctx.createGain();
  const level = ctx.createGain();
  const side = ctx.createStereoPanner();
  body.frequency.setValueAtTime(note * 2 ** (slide / 12), t);
  if (slide) body.frequency.exponentialRampToValueAtTime(note, t + Math.min(0.09, decay * 0.5));
  strike.frequency.value = note * ratio;
  depth.gain.setValueAtTime(note * ratio * bright, t);
  depth.gain.exponentialRampToValueAtTime(note * ratio * bright * 0.01 + 0.01, t + Math.min(decay * 0.6, 0.45));
  level.gain.setValueAtTime(0.0001, t);
  level.gain.exponentialRampToValueAtTime(gain, t + attack);
  level.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  side.pan.value = pan;
  strike.connect(depth).connect(body.frequency);
  body.connect(level).connect(side).connect(to);
  for (const source of [strike, body]) {
    source.start(t);
    source.stop(end);
  }
  until(body, [depth, level, side]);
}

export interface Bubble {
  gain: number;
  /** How long it rings, in seconds. */
  decay: number;
  /** Starts this many semitones away and swims into its note: from below when it's under zero. */
  bend?: number;
  /** How long it takes to get there, in seconds. */
  swim?: number;
  /** How hollow it is: 0 a pure drop, 1 a bar of wood. */
  hollow?: number;
  /** −1 left, 1 right. */
  pan?: number;
}

/** A round drop that swims up (or down) into its note, a hair apart at each side, as under water (D-400). */
export function bubble({ ctx }: Synth, t: number, midi: number, { gain, decay, bend = -4, swim = 0.05, hollow = 0.5, pan = 0 }: Bubble, to: AudioNode) {
  const end = t + decay + 0.06;
  const nodes: AudioNode[] = [];
  let last: OscillatorNode | null = null;
  for (const side of [-1, 1]) {
    const place = ctx.createStereoPanner();
    place.pan.value = Math.max(-1, Math.min(1, pan + side * 0.3));
    place.connect(to);
    nodes.push(place);
    // Its note, its octave, and the knock of what's hollow; the higher, the sooner gone.
    for (const [multiple, part, lasts] of [[1, 1, 1], [2, 0.16 + 0.14 * hollow, 0.55], [3.93, 0.16 * hollow, 0.16]] as const) {
      if (!part) continue;
      const tone = ctx.createOscillator();
      const level = ctx.createGain();
      const note = frequency(midi + side * 0.05) * multiple;
      tone.frequency.setValueAtTime(note * 2 ** (bend / 12), t);
      tone.frequency.setTargetAtTime(note, t, swim / 3);
      level.gain.setValueAtTime(0.0001, t);
      level.gain.exponentialRampToValueAtTime((gain * part) / 2, t + 0.007);
      level.gain.exponentialRampToValueAtTime(0.00005, t + 0.007 + decay * lasts);
      tone.connect(level).connect(place);
      tone.start(t);
      tone.stop(multiple === 1 ? end : t + decay * lasts + 0.04);
      nodes.push(level);
      if (multiple === 1) last = tone;
    }
  }
  until(last!, nodes);
}

export interface PadVoice {
  gain: number;
  attack: number;
  hold: number;
  release: number;
  /** How dark it starts and ends, and how far it opens in the middle, in hertz. */
  dark: number;
  open: number;
}

/** A wide, slow chord note: two saws a hair apart, one at each side, through a filter that opens and closes. */
export function pad({ ctx }: Synth, t: number, midi: number, { gain, attack, hold, release, dark, open }: PadVoice, to: AudioNode) {
  const end = t + attack + hold + release;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(gain, t + attack);
  level.gain.setValueAtTime(gain, t + attack + hold);
  level.gain.linearRampToValueAtTime(0, end);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 0.9;
  filter.frequency.setValueAtTime(dark, t);
  filter.frequency.linearRampToValueAtTime(open, t + attack + hold * 0.5);
  filter.frequency.linearRampToValueAtTime(dark, end);
  filter.connect(level).connect(to);
  let last: OscillatorNode | null = null;
  const nodes: AudioNode[] = [filter, level];
  for (const side of [-1, 1]) {
    const saw = ctx.createOscillator();
    saw.type = "sawtooth";
    saw.frequency.value = frequency(midi + side * 0.055);
    const place = ctx.createStereoPanner();
    place.pan.value = side * 0.65;
    saw.connect(place).connect(filter);
    saw.start(t);
    saw.stop(end + 0.05);
    nodes.push(place);
    last = saw;
  }
  until(last!, nodes);
}

export interface Drum {
  gain: number;
  /** Falls from this pitch to that one, in hertz, in so many seconds. */
  from: number;
  low: number;
  fall: number;
  decay: number;
  type?: OscillatorType;
  pan?: number;
}

/** A pitch that falls: a deep drum when it's low, a drop of water or a pop when it's high. */
export function drum({ ctx }: Synth, t: number, { gain, from, low, fall, decay, type = "sine", pan = 0 }: Drum, to: AudioNode) {
  const skin = ctx.createOscillator();
  skin.type = type;
  skin.frequency.setValueAtTime(from, t);
  skin.frequency.exponentialRampToValueAtTime(low, t + fall);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, t);
  level.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  level.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + decay);
  const side = ctx.createStereoPanner();
  side.pan.value = pan;
  skin.connect(level).connect(side).connect(to);
  skin.start(t);
  skin.stop(t + decay + 0.06);
  until(skin, [level, side]);
}

export interface Air {
  gain: number;
  seconds: number;
  /** Its pitch, in hertz: at the start, at its loudest and at the end. */
  sweep: [number, number, number];
  /** When it's loudest, 0 to 1. */
  peak?: number;
  /** How narrow it is: about 0.6 wind, 3 a whistle of air. */
  narrow?: number;
  /** From one side to the other. */
  pan?: [number, number];
}

/** Moving air: noise through a filter that sweeps, swelling and dying away as something goes by. */
export function air(synth: Synth, t: number, { gain, seconds, sweep, peak = 0.5, narrow = 1, pan = [0, 0] }: Air, to: AudioNode) {
  const { ctx } = synth;
  const wind = ctx.createBufferSource();
  wind.buffer = synth.noise;
  wind.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = narrow;
  band.frequency.setValueAtTime(sweep[0], t);
  band.frequency.exponentialRampToValueAtTime(sweep[1], t + seconds * peak);
  band.frequency.exponentialRampToValueAtTime(sweep[2], t + seconds);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, t);
  level.gain.exponentialRampToValueAtTime(gain, t + seconds * peak);
  level.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  const side = ctx.createStereoPanner();
  side.pan.setValueAtTime(pan[0], t);
  side.pan.linearRampToValueAtTime(pan[1], t + seconds);
  wind.connect(band).connect(level).connect(side).connect(to);
  wind.start(t, Math.random() * 0.8);
  wind.stop(t + seconds + 0.02);
  until(wind, [band, level, side]);
}
