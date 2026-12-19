/**
 * Edges that fade instead of cutting (D-364): a row or list that scrolls fades out at an edge while
 * there's more of it that way, and is sharp again once you reach that end. One watcher for the whole
 * app: it marks each scroller with `data-fade-x` / `data-fade-y` ("start", "end" or "both"), and the
 * styles (edge-fade.css) turn those into a mask. A list's bottom edge on the window's bottom bar
 * doesn't fade (D-371).
 */

/** Rows that scroll sideways. */
const ACROSS = [
  ".row-scroller",
  ".collection-row",
  ".category-strip",
  ".series-strip",
  ".game-media-strip",
  ".profile-shelf",
  ".bp-row-items",
  ".bp-profile-shelf",
  ".settings-tabs",
  ".arcade-setup-tabs",
  ".calendar-scroll",
].join(", ");

/** Lists and views that scroll up and down inside a page or a panel (not the pages themselves, which
 *  scroll on behind the top bar, D-356). */
const DOWN = [
  ".view-scroll",
  ".arcade-main > .arcade-page",
  ".arcade-list-scroll",
  ".arcade-panel-scroll",
  ".dialog-body",
  ".whats-new-body",
  ".downloads-scroll",
  ".now-page-list",
  ".palette-list",
  ".toc-panel",
  ".bookmarks-panel",
  ".track-rows.scroll",
  ".recent-games-list",
  ".profile-timeline-scroll",
  ".bp-np-list",
  ".bp-main",
  ".collection-menu",
  ".maker-menu",
  ".watch-menu",
  ".cover-picker",
  ".game-picker",
  ".library-picker",
  ".program-picker-list",
  ".year-review",
  ".pv-info",
  ".check-scroll",
  ".arrange-list",
  ".add-music-list",
  ".profile-cover-grid",
  ".profile-badge-choices",
  ".profile-showcase-found",
  ".episode-edit-list",
  ".video-pick-list",
  ".disc-files",
  ".album-picker",
  ".cover-from-grid",
  ".lyrics-online-list",
  ".url-entries",
  ".online-jobs",
  ".paste-list",
  ".steam-hours",
  ".bulk-keywords-list",
  ".game-media-larger-list",
  ".game-files-list",
].join(", ");

function side(before: number, after: number): string | null {
  const start = before > 2;
  const end = after > 2;
  return start && end ? "both" : start ? "start" : end ? "end" : null;
}

function mark(el: Element, name: string, value: string | null) {
  if (el.getAttribute(name) === value) return;
  if (value) el.setAttribute(name, value);
  else el.removeAttribute(name);
}

function update(el: Element) {
  if (el.matches(ACROSS)) {
    // Right to left, scrollLeft runs from 0 down to minus the overflow.
    const left = Math.abs(el.scrollLeft);
    mark(el, "data-fade-x", side(left, el.scrollWidth - el.clientWidth - left));
  }
  if (el.matches(DOWN)) {
    const after = el.scrollHeight - el.clientHeight - el.scrollTop;
    mark(el, "data-fade-y", side(el.scrollTop, onBottomBar(el) ? 0 : after));
  }
}

/** Whether a list ends on the thin bar at the bottom of the window (D-371): there it's cut by the bar
 *  itself, as if it went on behind it, so it doesn't fade. */
function onBottomBar(el: Element): boolean {
  const bar = document.querySelector(".statusbar");
  if (!bar) return false;
  return el.getBoundingClientRect().bottom >= bar.getBoundingClientRect().top - 2;
}

let started = false;

/** Starts the watcher, once. */
export function startEdgeFades() {
  if (started || typeof document === "undefined") return;
  started = true;
  const all = `${ACROSS}, ${DOWN}`;
  const sizes = new ResizeObserver((entries) => {
    for (const entry of entries) update(entry.target);
  });
  const seen = new WeakSet<Element>();
  let queued = false;
  // New rows and lists, and rows whose content changed (a cover arriving makes a row longer).
  const sweep = () => {
    queued = false;
    for (const el of document.querySelectorAll(all)) {
      if (!seen.has(el)) {
        seen.add(el);
        sizes.observe(el);
      }
      update(el);
    }
  };
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sweep);
  };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  document.addEventListener(
    "scroll",
    (event) => {
      const el = event.target;
      if (el instanceof Element && el.matches(all)) update(el);
    },
    { capture: true, passive: true },
  );
  window.addEventListener("resize", later);
  later();
}
