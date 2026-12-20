/**
 * Back from an item (D-379): the library page you were on, when you come back to it from a viewer,
 * a player, a reader, an item's page or Now playing, is there at once: its covers and title don't
 * come in again. Coming from anywhere else (Home, Arcade, another category) they still do.
 */

/** The pages where an item is seen, played or read. */
const ITEM_PAGES = /^\/(item|view|read|watch|online|play|disc)\/|^\/now-playing$/;

/** The last library page left (its address), and whether the page being opened is that one, back from an item. */
let libraryLeft: string | null = null;
let backFromItem = false;

/** Called on every navigation, before the new page is drawn (app/router.tsx). */
export function noteNavigation(from: { pathname: string; href: string } | undefined, to: { pathname: string; href: string }) {
  if (!from || from.href === to.href) return;
  if (from.pathname.startsWith("/library/")) libraryLeft = from.href;
  backFromItem = ITEM_PAGES.test(from.pathname) && to.href === libraryLeft;
  // Gone elsewhere than an item's pages, the library page left is no longer the one to come back to quietly.
  if (!ITEM_PAGES.test(to.pathname) && !to.pathname.startsWith("/library/")) libraryLeft = null;
}

/** Whether the library page now opening is the one left for an item, come back to from it. */
export function cameBackFromItem(): boolean {
  return backFromItem;
}
