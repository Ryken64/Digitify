import { listen } from "@tauri-apps/api/event";
import { api } from "./api";
import { createStore } from "./store";

/**
 * Whether Digitify is the program in front (D-395), as the system says: with a game in front, the
 * controller and the mouse are the game's. Until the core has answered, it is.
 */
export const inFront = createStore(true);

if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
  const say = (now: boolean) => now !== inFront.get() && inFront.set(now);
  void listen<boolean>("in-front", (event) => say(event.payload)).then(
    () => api.inFront().then(say, () => {}),
    () => {},
  );
}
