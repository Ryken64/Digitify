import { inFront } from "./front";
import { createStore, useStore } from "./store";

/** What's in the hands: the controller, the keyboard or the mouse (D-413). */
export type InputKind = "pad" | "keys" | "mouse";

/**
 * The one used last, so what's named along the bottom of Big Picture is what one is holding. A controller is
 * heard of by its first press, so until then it's the mouse.
 */
const input = createStore<InputKind>("mouse");
export const useInput = () => useStore(input);
export const inputNow = () => input.get();
export function used(kind: InputKind) {
  if (input.get() !== kind) input.set(kind);
}

/** Held with another key, or a keyboard's or a remote's own: not a sign that one is moving about with the keyboard. */
const APART = /^(Control|Shift|Alt|AltGraph|Meta|OS|CapsLock|NumLock|ScrollLock|Unidentified|Dead|Process|PrintScreen|Audio.*|Media.*|Launch.*|Browser.*|Volume.*|Brightness.*|Power|Sleep|WakeUp)$/;

/** Hears the keyboard and the mouse in `from`: the window, and a book's own page inside it. Only a person's: the controller presses keys and moves a pointer too. */
export function hearInput(from: Window | Document) {
  let at: [number, number] | null = null;
  const on = <E extends Event>(type: string, heard: (event: E) => void) =>
    from.addEventListener(type, (event) => event.isTrusted && inFront.get() && heard(event as E), { capture: true, passive: true });
  on<KeyboardEvent>("keydown", (event) => !APART.test(event.key) && used("keys"));
  // Only when it really moves: the browser also tells of it when the page moves under a mouse at rest.
  on<MouseEvent>("mousemove", (event) => {
    const moved = !!at && (at[0] !== event.screenX || at[1] !== event.screenY);
    at = [event.screenX, event.screenY];
    if (moved) used("mouse");
  });
  on<PointerEvent>("pointerdown", (event) => event.pointerType === "mouse" && used("mouse"));
  on("wheel", () => used("mouse"));
}
if (typeof window !== "undefined") hearInput(window);
