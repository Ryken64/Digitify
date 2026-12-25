import type { ConsoleSound, SoundOptions } from "../../lib/ambient/console";
import { ambientEngine } from "../../lib/ambient/engine";
import type { Section } from "./gl/sections";

/** Big Picture's own effects (D-391), when Settings › Sound (or Options, here) allows interface sounds. */

/** Each side of the cube has a note of its own. */
const NOTES: Record<Section, number> = { home: 77, library: 81, music: 84, arcade: 79, profile: 86, options: 74, search: 89 };

let allowed = true;
export const allowSounds = (on: boolean) => void (allowed = on);

let hushed = false;
/** Does something without its sound: what's chosen by itself, as when a page opens. */
export function quietly(act: () => void) {
  hushed = true;
  try {
    act();
  } finally {
    hushed = false;
  }
}

/** Plays one; what it returns silences it. */
export function bpSound(kind: ConsoleSound, { section, ...options }: SoundOptions & { section?: Section } = {}): () => void {
  if (!allowed || hushed) return () => {};
  return ambientEngine.effect(kind, section ? { ...options, note: NOTES[section] } : options);
}
