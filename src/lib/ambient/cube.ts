// "Digitify Cube Music" (D-391, made over in D-400): Big Picture's theme since it became a cube of glass
// in the dark (D-390), an original of Digitify's made live like the others. It's the theme Big Picture had
// before ("Digitify Big Picture Music"), drifting: its chords and its tune at half their pace, on wide pads
// that melt into each other, its ripple of keys coming near and going away like a tide, its bell a drop of
// glass whose echo crosses the room, and no beat, in the spirit of the consoles' menus of 2002.
//
// It has the other themes' key and beat (F major, 92 BPM), so it comes in step with the one that leaves,
// but no swing. A pass is sixteen bars, a chord every two, and they go round in four: the room and its
// first notes, the tune, glass on its own over the tide, and the tune again with a voice under it.

import { EIGHTH, type Clock, type Synth, type VoiceOptions } from "./lounge";
import { pick, Theme, type Chord } from "./themes";
import { air, bubble, drum, glass, pad } from "./voices";

// Fmaj9, Dm9, Bbmaj9, Csus2, Gm9, Am7, Bbmaj9, Csus4.
const CHORDS: Chord[] = [
  { keys: [53, 60, 64, 67], bass: 41, tones: [72, 76, 79, 84, 88] },
  { keys: [53, 57, 60, 64], bass: 38, tones: [69, 74, 77, 81, 84] },
  { keys: [53, 58, 62, 69], bass: 34, tones: [72, 74, 77, 81, 86] },
  { keys: [55, 60, 62, 67], bass: 36, tones: [72, 74, 79, 84, 86] },
  { keys: [53, 58, 62, 69], bass: 43, tones: [70, 74, 79, 82, 86] },
  { keys: [55, 60, 64, 69], bass: 45, tones: [72, 76, 79, 81, 88] },
  { keys: [53, 57, 62, 65], bass: 34, tones: [74, 77, 81, 82, 86] },
  { keys: [53, 58, 60, 67], bass: 36, tones: [72, 77, 79, 82, 84] },
];

/** The tune, Big Picture's of before at half its pace: when each note comes, in eighths of its chord's two bars, and which it is. */
const TUNE: [number, number][][] = [
  [[0, 84], [8, 81], [12, 79]],
  [[0, 81], [12, 77], [14, 79]],
  [[0, 77], [8, 74], [12, 77]],
  [[0, 79]],
  [[0, 82], [8, 81], [12, 79]],
  [[0, 79], [8, 76], [12, 79]],
  [[0, 81], [8, 77], [12, 74]],
  [[0, 79], [8, 77]],
];

/** Which of the chord's notes each eighth of the tide is, going up and coming down. */
const RIPPLE = [0, 1, 2, 3, 2, 1, 2, 3];

/** Only the touch of the bass; what lasts under the chord is a pad as deep. */
const BASS: VoiceOptions = { gain: 0.11, attack: 0.06, decay: 3.2, lowpass: 360, partials: [[1, 1], [2, 0.5], [3, 0.2]] };
const HIGH: VoiceOptions = { gain: 0.03, attack: 2.4, decay: EIGHTH * 16, partials: [[1, 1], [2, 0.16]] };
const TIDE: VoiceOptions = { gain: 0.07, attack: 0.02, decay: 1.7, lowpass: 2600, partials: [[1, 1], [2, 0.2], [4, 0.04]] };

export class CubeTheme extends Theme {
  /** A far bigger room than the other themes have, dark at its end. */
  private readonly hall: AudioNode;
  /** The chords: here, and some of them in the hall. */
  private readonly bed: AudioNode;
  /** What's sent here comes back from one side, then the other, darker each time, and goes to the hall. */
  private readonly echo: AudioNode;

  constructor(synth: Synth, output: AudioNode) {
    super(synth, output, EIGHTH);
    const { ctx } = synth;
    const length = Math.floor(ctx.sampleRate * 5.5);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = impulse.getChannelData(side);
      let soft = 0;
      for (let i = 0; i < length; i++) {
        const left = 1 - i / length;
        // Duller as it dies away, as a hall's walls make it.
        soft += (Math.random() * 2 - 1 - soft) * (0.12 + 0.5 * left);
        data[i] = soft * left ** 2.4;
      }
    }
    const hall = ctx.createConvolver();
    hall.buffer = impulse;
    const far = ctx.createGain();
    far.gain.value = 0.85;
    hall.connect(far).connect(output);

    const send = ctx.createGain();
    const left = ctx.createDelay(2);
    const right = ctx.createDelay(2);
    left.delayTime.value = right.delayTime.value = EIGHTH * 3;
    const dull = ctx.createBiquadFilter();
    dull.type = "lowpass";
    dull.frequency.value = 2600;
    const again = ctx.createGain();
    again.gain.value = 0.46;
    const sides = ctx.createChannelMerger(2);
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    send.connect(output);
    send.connect(hall);
    send.connect(left).connect(right).connect(dull).connect(again).connect(left);
    left.connect(sides, 0, 0);
    right.connect(sides, 0, 1);
    sides.connect(wet).connect(output);
    wet.connect(hall);
    const bed = ctx.createGain();
    const some = ctx.createGain();
    some.gain.value = 0.36;
    bed.connect(output);
    bed.connect(some).connect(hall);
    this.hall = hall;
    this.bed = bed;
    this.echo = send;
  }

  /** From its beginning, in step with the theme that leaves. */
  start(at?: Clock | null) {
    super.start(at && { step: at.step % 8, next: at.next });
  }

  protected play(step: number, t: number) {
    const at = step % 16;
    const place = Math.floor(step / 16) % 8;
    const pass = Math.floor(step / 128) % 4;
    const chord = CHORDS[place];
    const { synth, output, hall, echo } = this;

    // The room: a wide chord that opens and closes and is still there when the next comes, the bass under
    // it, a choir of air above, and now and then the wind.
    if (at === 0) {
      const open = 780 + 420 * Math.sin((Math.PI * (place + 0.5)) / 8) + (pass === 2 ? 260 : 0);
      for (const key of chord.keys) pad(synth, t, key, { gain: 0.062, attack: 2, hold: EIGHTH * 16 - 2.4, release: 3.4, dark: 260, open }, this.bed);
      for (const key of chord.keys.slice(1)) synth.voice(t, key + 24, HIGH, hall);
      for (const [octave, gain] of [[0, 0.15], [12, 0.07]]) pad(synth, t, chord.bass + octave, { gain, attack: 0.9, hold: EIGHTH * 16 - 1.3, release: 1.9, dark: 130, open: 300 }, output);
      synth.voice(t, chord.bass, BASS, output);
      drum(synth, t, { gain: place % 4 ? 0.06 : 0.12, from: 78, low: 37, fall: 0.2, decay: 1.3 }, echo);
      if (place % 2 === 0) air(synth, t, { gain: 0.03, seconds: EIGHTH * 32, sweep: [300, 1300, 340], narrow: 0.9, pan: place % 4 ? [0.8, -0.8] : [-0.8, 0.8] }, hall);
    }
    if (at === 10) synth.voice(t, chord.bass + 12, { ...BASS, gain: 0.07, decay: 2.6 }, output);

    // The tide: the chord rippling, quiet and near and quiet again over four chords.
    const near = Math.sin((Math.PI * ((step % 64) + 1)) / 65) ** 2;
    const strength = (pass === 0 && place < 2 ? 0.15 : 0.3) + 0.7 * near;
    synth.voice(t, chord.keys[RIPPLE[step % 8]] + 12, { ...TIDE, gain: TIDE.gain * strength * (at % 2 ? 0.62 : 1), lowpass: 1300 + 1500 * near }, at % 4 ? output : echo);

    // The tune, in drops of glass; on the third pass, notes of its own.
    const sung = pass === 1 || pass === 3 || (pass === 0 && place >= 4);
    const note = sung ? TUNE[place].find(([when]) => when === at)?.[1] : undefined;
    if (note) {
      glass(synth, t, note, { gain: at ? 0.1 : 0.13, decay: 3.4, bright: 0.5, ratio: 2, attack: 0.012, pan: at ? 0.22 : -0.22 }, echo);
      if (pass === 3) bubble(synth, t, note - 12, { gain: 0.07, decay: 2.6, bend: -2 }, echo);
    } else if (!sung && at % 4 === 0 && Math.random() < (at ? 0.4 : 0.85)) {
      glass(synth, t, pick(chord.tones), { gain: 0.1, decay: 3, bright: 0.5, ratio: 2, attack: 0.012, pan: Math.random() * 1.2 - 0.6 }, echo);
    }

    // Digitify's own two notes, far off, as something on the cube is touched; and its little cubes, clicking into place.
    if (place % 4 === 3 && at === 12) for (const [i, midi] of [84, 91].entries()) bubble(synth, t + i * EIGHTH * 0.5, midi, { gain: 0.026, decay: 1.5, pan: i ? 0.5 : -0.5 }, echo);
    if (at % 2 === 1 && Math.random() < 0.1) glass(synth, t, 93 + pick([0, 3, 5, 7, 10]), { gain: 0.012, decay: 0.09, bright: 1.6, ratio: 1.41, pan: Math.random() * 1.8 - 0.9 }, echo);
  }
}
