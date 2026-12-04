/**
 * Every game's box in Steam's shape (D-198), when Configuration › Folders & covers says so: set from
 * the preferences as they render (as the shortcuts are), read by the box shapes and by the searches
 * for covers, which then look for that shape first.
 */
let steamShape = false;

export function setSteamShape(on: boolean) {
  steamShape = on;
}

export function steamShapeOn(): boolean {
  return steamShape;
}

/** Steam's covers: 600 × 900. */
export const STEAM_ASPECT = 2 / 3;
