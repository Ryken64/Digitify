import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { ArrowUp } from "lucide-react";

/** What scrolls on Home, in the Library, in Arcade, in Settings and on your profile (D-278): the page, a view's list, Arcade's games,
 *  and Music's song lists (D-376): its Tracks view, Recently played, Favorites, a playlist's and an artist's. */
const SCROLLERS = ".app-main > .page, .library-view .view-scroll, .arcade-page, .library-view .track-rows.scroll";
/** How far down before the button comes. */
const SHOW_AFTER = 480;

/**
 * Scroll to top (D-239): a round button at the bottom right that rises into view once Home, a Library
 * view, Arcade or Settings (D-277) has been scrolled well down, and takes it back to the top.
 */
export function ScrollTop() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const here = pathname === "/" || pathname.startsWith("/library/") || pathname.startsWith("/arcade") || pathname.startsWith("/settings") || pathname === "/profile";
  const [scroller, setScroller] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setScroller(null);
    if (!here) return;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.matches(SCROLLERS)) return;
      setScroller(target.scrollTop > SHOW_AFTER ? target : null);
    };
    // Scroll events don't bubble, so they're caught on the way down.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [here, pathname]);

  // A scroller that left the page (another view, another category) takes the button with it.
  useEffect(() => {
    if (!scroller) return;
    const check = window.setInterval(() => {
      if (!scroller.isConnected) setScroller(null);
    }, 500);
    return () => window.clearInterval(check);
  }, [scroller]);

  if (!here) return null;
  const shown = !!scroller;
  const toTop = () => {
    if (!scroller) return;
    const calm = document.documentElement.dataset.perf === "light" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  };
  return (
    <button
      type="button"
      className={`round-btn lg scroll-top${shown ? " shown" : ""}`}
      title="Scroll to top"
      aria-label="Scroll to top"
      aria-hidden={!shown || undefined}
      tabIndex={shown ? 0 : -1}
      onClick={toTop}
    >
      <ArrowUp size={20} />
    </button>
  );
}
