import type { PadAction } from "../../lib/gamepad";

/**
 * The keys that do what the controller's buttons do in Big Picture (D-413), besides the arrows, Enter and Esc. In
 * Search, which is typed in, letters are only letters.
 */
export const LETTERS: Record<string, PadAction | "rs"> = { q: "lb", e: "rb", z: "lt", c: "rt", p: "x", s: "y", f: "select", m: "start", r: "rs" };

/** The key named for each, as a shortcut is written. */
export const KEY_OF: Partial<Record<PadAction | "rs", string>> = {
  ...Object.fromEntries(Object.entries(LETTERS).map(([key, action]) => [action, key.toUpperCase()])),
  accept: "Enter",
  back: "Escape",
  left: "ArrowLeft",
  right: "ArrowRight",
  up: "ArrowUp",
  down: "ArrowDown",
};

/** The letter pressed; by its place on the keyboard where it types another alphabet. */
export const letterOf = (event: KeyboardEvent) => (/^[a-z]$/i.test(event.key) ? event.key : event.code.replace(/^Key/, "")).toLowerCase();
