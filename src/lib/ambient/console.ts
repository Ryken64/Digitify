// Big Picture's own effects (D-391, made over in D-400), made live by Digitify's synth in the spirit of the
// consoles of 2002: round, hollow drops that swim into their note, wet with the room they're in, with moving
// air and a deep, soft weight under what's large. They're in the key of the menu themes, so whatever one does
// falls in with the music: moving along a row goes up and down a scale, and each side of the cube has a note
// of its own. Digitify's are the two notes a fifth apart that its buttons have always made: up when something
// is chosen, down when it's left.

import type { Synth } from "./lounge";
import { air, bubble, drum, glass, type Bubble } from "./voices";

export type ConsoleSound =
  | "move" | "turn" | "enter" | "back" | "no" | "tab" | "press" | "key" | "erase"
  | "on" | "off" | "love" | "unlove" | "menu" | "close" | "play" | "launch" | "boot";

export interface SoundOptions {
  /** Upward, or to the next one. */
  up?: boolean;
  /** Where on the screen, −1 left to 1 right. */
  at?: number;
  /** The note of the cube's side it's about. */
  note?: number;
}

/** Where a sound goes: as it is, or with an echo and some of the room. */
export interface Bus {
  near: AudioNode;
  far: AudioNode;
}

/** F major without its fourth and seventh: any of them sounds well with any other, and over every theme. */
const SCALE = [65, 67, 69, 72, 74, 77, 79];
/** Digitify's step: a fifth. */
const FIFTH = 7;

/** Plays one of them, starting at `t`. */
export function consoleSound(kind: ConsoleSound, { up, at = 0, note = 77 }: SoundOptions, synth: Synth, t: number, { near, far }: Bus) {
  const drop = (when: number, midi: number, gain: number, decay: number, more: Partial<Bubble> = {}, to = far) => bubble(synth, t + when, midi, { gain, decay, ...more }, to);
  /** What shines on top of a drop. */
  const shine = (when: number, midi: number, gain: number, decay: number, pan = 0) => glass(synth, t + when, midi, { gain, decay, pan, ratio: 2, bright: 0.45, attack: 0.008 }, far);
  const side = at * 0.5;
  switch (kind) {
    case "move": {
      // One of the scale by where it is, higher when going up, and a hint of the fifth over it.
      const step = Math.round(((Math.max(-1, Math.min(1, at)) + 1) / 2) * 4) + (up ? 2 : 0);
      drop(0, SCALE[step], 0.2, 0.2, { bend: up === false ? 3 : -4, pan: side });
      drop(0.035, SCALE[step] + FIFTH + 12, 0.036, 0.16, { bend: 0, hollow: 0, pan: side });
      break;
    }
    case "press":
      drum(synth, t, { gain: 0.2, from: 210, low: 96, fall: 0.05, decay: 0.12, pan: side }, near);
      drop(0, 72, 0.2, 0.26, { bend: -5, pan: side });
      drop(0.07, 72 + FIFTH, 0.2, 0.55, { bend: -3, pan: side });
      shine(0.075, 84 + FIFTH, 0.03, 0.6, side);
      break;
    case "turn":
      // The cube's weight goes round through the water, and it settles on its side's note.
      air(synth, t, { gain: 0.24, seconds: 0.62, sweep: up == null || at ? [170, 720, 240] : up ? [190, 980, 520] : [760, 420, 150], peak: 0.4, narrow: 1.1, pan: [-at * 0.75, at * 0.75] }, near);
      drum(synth, t, { gain: 0.26, from: 118, low: 52, fall: 0.22, decay: 0.5 }, near);
      drop(0.03, note - 12, 0.2, 0.7, { bend: up === false ? 7 : -7, swim: 0.2, hollow: 0.3, pan: -at * 0.3 });
      drop(0.25, note, 0.15, 0.9, { bend: -2, pan: at * 0.3 });
      drop(0.33, note + FIFTH, 0.06, 0.8, { bend: 0, hollow: 0.1, pan: at * 0.5 });
      break;
    case "enter":
      // Everything flies out of the cube: drops up through its side's note, over a deep swell, and a shine at the top.
      air(synth, t, { gain: 0.2, seconds: 0.85, sweep: [180, 1500, 700], peak: 0.5, narrow: 0.9 }, near);
      drum(synth, t, { gain: 0.36, from: 130, low: 40, fall: 0.3, decay: 0.9 }, near);
      [-12, -5, 0, 2, 7, 12].forEach((above, i) => drop(0.02 + i * 0.062, note + above, 0.17 - i * 0.012, 0.7 + i * 0.09, { bend: -5, pan: (i - 2.5) * 0.24 }));
      [0, FIFTH].forEach((above, i) => shine(0.4 + i * 0.07, note + 12 + above, 0.035, 1.6, i ? 0.4 : -0.4));
      break;
    case "back":
      air(synth, t, { gain: 0.1, seconds: 0.42, sweep: [900, 480, 170], peak: 0.2 }, near);
      drop(0, 72 + FIFTH, 0.18, 0.24, { bend: 3 });
      drop(0.08, 72, 0.2, 0.5, { bend: 4, swim: 0.08 });
      drum(synth, t + 0.07, { gain: 0.16, from: 120, low: 58, fall: 0.1, decay: 0.24 }, near);
      break;
    case "no":
      for (const again of [0, 0.11]) drop(again, 50, 0.3, 0.13, { bend: 2, swim: 0.09, hollow: 1, pan: side }, near);
      break;
    case "tab": {
      const way = up ? 1 : -1;
      air(synth, t, { gain: 0.14, seconds: 0.32, sweep: [320, 1200, 480], peak: 0.4, narrow: 1.1, pan: [-way * 0.7, way * 0.7] }, near);
      drop(0.01, up ? 67 : 74, 0.17, 0.22, { bend: way * -4, pan: -way * 0.3 });
      drop(0.09, up ? 74 : 67, 0.17, 0.42, { bend: way * -3, pan: way * 0.35 });
      break;
    }
    case "key":
      drop(0, SCALE[2 + Math.floor(Math.random() * 4)], 0.14, 0.11, { bend: -3, hollow: 1, pan: side }, near);
      break;
    case "erase":
      drop(0, 64, 0.16, 0.13, { bend: 6, swim: 0.08, hollow: 0.7 }, near);
      break;
    case "on":
      drop(0, 74, 0.16, 0.2);
      drop(0.08, 74 + FIFTH, 0.17, 0.6, { bend: -3 });
      shine(0.085, 86 + FIFTH, 0.026, 0.7);
      break;
    case "off":
      drop(0, 74, 0.16, 0.18, { bend: 2 });
      drop(0.08, 74 - FIFTH, 0.17, 0.36, { bend: 3, hollow: 0.7 });
      break;
    case "love":
      // A heartbeat, and what comes out of it.
      for (const [when, gain] of [[0, 0.36], [0.16, 0.26]]) drum(synth, t + when, { gain, from: 105, low: 50, fall: 0.07, decay: 0.2 }, near);
      [72, 76, 79, 84, 91].forEach((midi, i) => drop(0.1 + i * 0.065, midi, 0.11 - i * 0.012, 0.8, { bend: -4, hollow: 0.2, pan: i % 2 ? 0.45 : -0.45 }));
      break;
    case "unlove":
      drop(0, 76, 0.13, 0.2, { bend: 2 });
      drop(0.09, 69, 0.14, 0.42, { bend: 4, swim: 0.1 });
      drum(synth, t + 0.07, { gain: 0.16, from: 100, low: 50, fall: 0.07, decay: 0.18 }, near);
      break;
    case "menu":
      air(synth, t, { gain: 0.12, seconds: 0.5, sweep: [220, 1100, 800], peak: 0.6 }, near);
      [53, 60, 65, 72, 79].forEach((midi, i) => drop(i * 0.045, midi, 0.15 - i * 0.012, 0.9, { bend: -5, hollow: 0.3, pan: (i - 2) * 0.28 }));
      break;
    case "close":
      air(synth, t, { gain: 0.09, seconds: 0.34, sweep: [900, 520, 180], peak: 0.25 }, near);
      [72, 65, 60].forEach((midi, i) => drop(i * 0.045, midi, 0.15, 0.32, { bend: 4, hollow: 0.3, pan: (1 - i) * 0.3 }));
      break;
    case "play":
      // A film, a book or a picture: it slides in and settles. Nothing like the startup, or a game's start.
      air(synth, t, { gain: 0.12, seconds: 0.32, sweep: [380, 1300, 320], peak: 0.45, narrow: 1 }, near);
      drum(synth, t + 0.18, { gain: 0.28, from: 170, low: 74, fall: 0.08, decay: 0.22 }, near);
      drop(0.18, 65, 0.18, 0.4);
      drop(0.27, 65 + FIFTH, 0.17, 0.7, { bend: -2 });
      break;
    case "launch": {
      // Off it goes: a rush, drops running up it, and the hit that throws it at you.
      const hit = 0.82;
      air(synth, t, { gain: 0.26, seconds: 1.1, sweep: [140, 2900, 900], peak: 0.76, narrow: 0.9 }, near);
      drum(synth, t, { gain: 0.16, from: 44, low: 118, fall: hit, decay: hit + 0.1 }, near);
      [53, 57, 60, 64, 65, 69, 72, 76, 77, 81].forEach((midi, i) => drop(hit * Math.sqrt(i / 10), midi, 0.07 + i * 0.008, 0.34, { bend: -4, pan: i % 2 ? 0.5 : -0.5 }));
      drum(synth, t + hit, { gain: 0.5, from: 170, low: 34, fall: 0.32, decay: 1.4 }, near);
      air(synth, t + hit, { gain: 0.12, seconds: 1.5, sweep: [2900, 1900, 400], peak: 0.02, narrow: 0.5 }, near);
      [53, 60, 65, 69, 72, 79].forEach((midi, i) => drop(hit + i * 0.02, midi, 0.13 - i * 0.008, 2.2, { bend: -3, hollow: 0.3, pan: (i - 2.5) * 0.24 }));
      [84, 84 + FIFTH].forEach((midi, i) => shine(hit + 0.14 + i * 0.09, midi, 0.045, 2, i ? 0.4 : -0.4));
      break;
    }
    case "boot": {
      // The little cubes tumble in and settle, quicker and quicker; the cube turns to glass on one great
      // chord; and its name comes with the first notes of its theme.
      const whole = 1.6;
      air(synth, t, { gain: 0.17, seconds: whole + 0.1, sweep: [130, 1500, 2600], peak: 0.9, narrow: 0.8, pan: [-0.5, 0.3] }, near);
      drum(synth, t, { gain: 0.18, from: 34, low: 87, fall: whole, decay: whole + 0.25 }, near);
      for (let i = 0; i < 26; i++) {
        const when = whole * (0.12 + 0.86 * (i / 26) ** 0.72);
        drop(when, SCALE[(i * 3 + Math.floor(Math.random() * 2)) % 7] + (i > 17 ? 12 : i % 2 ? -12 : 0), 0.045 + 0.0026 * i, 0.16, { bend: i % 2 ? 4 : -4, hollow: 1, pan: Math.random() * 1.5 - 0.75 }, i % 3 ? near : far);
      }
      drum(synth, t + whole, { gain: 0.5, from: 150, low: 35, fall: 0.36, decay: 1.9 }, near);
      air(synth, t + whole, { gain: 0.1, seconds: 2.1, sweep: [3400, 2300, 500], peak: 0.015, narrow: 0.5, pan: [0.3, -0.4] }, near);
      [41, 53, 60, 64, 67, 72].forEach((midi, i) => drop(whole + i * 0.02, midi, 0.2 - i * 0.014, 3, { bend: -4, swim: 0.09, hollow: 0.35, pan: (i - 2.5) * 0.24 }));
      [84, 81, 79].forEach((midi, i) => {
        shine(whole + 0.72 + i * 0.19, midi, 0.09, 1.8, (i - 1) * 0.4);
        drop(whole + 0.72 + i * 0.19, midi - 12, 0.06, 1.2, { pan: (i - 1) * 0.4 });
      });
      break;
    }
  }
}
