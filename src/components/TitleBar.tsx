import { useLibraryScope } from "../lib/queries";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ProfileButton } from "../features/profile/ProfileButton";
import { timeOfDay, useMinute } from "../lib/clock";
import { ArrowDownLeft, Cast, Disc3, Gamepad2, House, Joystick, LibraryBig, Search, Settings } from "lucide-react";
import { enterBigPicture, useBigPicture } from "../lib/bigpicture";
import { Logo } from "./common";
import { MiniPlayer } from "./MiniPlayer";
import { useFloatingMusic } from "../lib/music/floating";
import { useDiscs } from "../lib/discs";
import { usePreferences } from "../lib/preferences";
import { api, artworkUrl, type ArcadePlaying } from "../lib/api";
import { comboLabel, keysFor } from "../lib/shortcuts";
import { isCasting, useCastStatus } from "../lib/cast";

const appWindow = getCurrentWindow();

/** The game playing now (D-197), kept fresh by Arcade's events: games starting and ending. */
export function usePlaying(): ArcadePlaying | null {
  const queryClient = useQueryClient();
  const playing = useQuery({ queryKey: ["arcade-playing"], queryFn: api.arcadePlaying });
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ["arcade-playing"] });
    const stops = [listen("arcade-session", refresh), listen("arcade-changed", refresh)];
    return () => stops.forEach((stop) => void stop.then((off) => off()));
  }, [queryClient]);
  return playing.data ?? null;
}

/**
 * Minimize, maximize/restore and close, as round gel buttons (the window has no system frame).
 * Over the image viewer, the players and the readers (D-317) the X is their Back (`back`), saying
 * what it closes, so it isn't taken for theirs and Digitify closed by mistake; held, it still quits.
 */
export function WindowButtons({ back }: { back?: { run: () => void; what: string } } = {}) {
  const [maximized, setMaximized] = useState(false);
  // In Big Picture the app is full screen: no window buttons over the readers and the player.
  const bigPicture = useBigPicture();
  useEffect(() => {
    const update = () => void appWindow.isMaximized().then(setMaximized);
    update();
    const unlisten = appWindow.onResized(update);
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);
  if (bigPicture) return null;
  return (
    <div className="window-buttons">
      <button type="button" className="round-btn" aria-label="Minimize" title="Minimize" onClick={() => void appWindow.minimize()}>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
          <path d="M6 12h12" />
        </svg>
      </button>
      <button
        type="button"
        className="round-btn"
        aria-label={maximized ? "Restore" : "Maximize"}
        title={maximized ? "Restore" : "Maximize"}
        onClick={() => void appWindow.toggleMaximize()}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
          {maximized ? <path d="M9 4h11v11M4 9h11v11H4z" /> : <path d="M6 6h12v12H6z" />}
        </svg>
      </button>
      <CloseButton back={back} />
    </div>
  );
}

/** How long the X is held to quit outright (D-085). */
const HOLD_MS = 1100;

/**
 * The window's X. A click closes the window (to the tray when it's kept running there, D-059). With
 * the tray on, holding it quits Digitify outright (D-085): a ring fills around it while it's held,
 * and letting go early is just a click. Settings › Window and startup can turn the hold off.
 */
function CloseButton({ back }: { back?: { run: () => void; what: string } }) {
  const { preferences } = usePreferences();
  const hold = preferences.closeToTray && preferences.holdToQuit;
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const quitting = useRef(false);
  const stop = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={`round-btn close${holding ? " holding" : ""}`}
      aria-label={back ? `Close ${back.what}${hold ? " (hold to quit)" : ""}` : hold ? "Close (hold to quit)" : "Close"}
      title={back ? `Close ${back.what} (Digitify stays open)${hold ? " · hold to quit Digitify" : ""}` : hold ? "Close · hold to quit Digitify" : "Close"}
      style={{ "--hold": `${HOLD_MS}ms` } as React.CSSProperties}
      onPointerDown={(event) => {
        if (!hold || event.button !== 0) return;
        quitting.current = false;
        setHolding(true);
        timer.current = window.setTimeout(() => {
          quitting.current = true;
          setHolding(false);
          void api.appQuit();
        }, HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => {
        if (quitting.current) return;
        if (back) back.run();
        else void appWindow.close();
      }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
        <path d="M7 7l10 10M17 7 7 17" />
      </svg>
      {hold && (
        <svg className="hold-ring" viewBox="0 0 44 44" aria-hidden>
          <circle cx="22" cy="22" r="20" pathLength={100} />
        </svg>
      )}
    </button>
  );
}

/** The header capsule: brand (home), history, library search, ambient music, settings and window controls. */
export function TitleBar({ searchEnabled }: { searchEnabled: boolean }) {
  // Library opens where it was left (D-075).
  const libraryScope = useLibraryScope();
  const navigate = useNavigate();
  const floating = useFloatingMusic();
  const { preferences } = usePreferences();
  const searchKey = keysFor("app.search", preferences.shortcuts)[0];
  const { drives } = useDiscs();
  const discIn = drives.some((drive) => drive.media);
  const location = useRouterState({ select: (state) => state.location });
  const playing = usePlaying();
  const cast = useCastStatus();
  const urlQuery = location.pathname === "/search" ? String((location.search as { q?: string }).q ?? "") : "";
  const [query, setQuery] = useState(urlQuery);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  // A narrow bar (D-325): the search box becomes a round button when it would be too small to show
  // what's typed, and opens the same box under it. It's measured, not guessed from the window's
  // width, so the music, a disc or casting showing all count; it comes back once there's room for it
  // again (a margin either way, so it doesn't flicker).
  const pill = useRef<HTMLDivElement>(null);
  const spare = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLLabelElement>(null);
  const [compact, setCompact] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    if (!searchEnabled) return;
    const fit = () =>
      setCompact((was) => (was ? (spare.current?.getBoundingClientRect().width ?? 0) + 42 < 270 : (box.current?.getBoundingClientRect().width ?? 999) < 190));
    const observer = new ResizeObserver(fit);
    for (const element of [pill.current, spare.current, box.current]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [searchEnabled, compact]);
  useEffect(() => {
    if (!compact) setSearchOpen(false);
  }, [compact]);
  // The box under the button: typing in it at once, closed by Escape or a click elsewhere.
  useEffect(() => {
    if (!searchOpen) return;
    input.current?.focus();
    input.current?.select();
    const away = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.(".search-compact")) setSearchOpen(false);
    };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [searchOpen]);

  useEffect(() => setQuery(urlQuery), [urlQuery]);

  // The "Search the library" shortcut (Ctrl+F unless changed) focuses the search (opens it, compact).
  useEffect(() => {
    const focus = () => {
      if (compact) return setSearchOpen(true);
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("digitify:search", focus);
    return () => window.removeEventListener("digitify:search", focus);
  }, [compact]);

  const search = (text: string, immediate = false) => {
    setQuery(text);
    window.clearTimeout(timer.current);
    const go = () => {
      const q = text.trim();
      if (q) void navigate({ to: "/search", search: { q }, replace: location.pathname === "/search" });
    };
    if (immediate) go();
    else timer.current = window.setTimeout(go, 250);
  };

  const searchBox = (
    <label className="search-pill" ref={compact ? undefined : box}>
      <Search size={17} strokeWidth={2.6} aria-hidden />
      <span className="sr-only">Search your library</span>
      <input
        ref={input}
        type="search"
        placeholder="Search your collection"
        value={query}
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            search(query, true);
            setSearchOpen(false);
          } else if (event.key === "Escape") setSearchOpen(false);
        }}
      />
      {searchKey && <kbd>{comboLabel(searchKey).replace(/ \+ /g, " ")}</kbd>}
    </label>
  );

  // The bar's height, for the pages that scroll on under it (D-356).
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty("--appbar-h", `${Math.round(el.getBoundingClientRect().height)}px`));
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--appbar-h");
    };
  }, []);

  return (
    <header ref={bar} className="appbar" data-tauri-drag-region>
      <div className="appbar-pill" data-tauri-drag-region ref={pill}>
        <Link to="/" className="brand" aria-label="Home" title="Home">
          <Logo size={34} />
          <span aria-hidden>Digitify</span>
        </Link>
        {/* No back or forward here (D-138): every page has its own Back. */}
        {searchEnabled && (
          // Home and Library, as in Big Picture (the search box is right next to them).
          <nav className="appbar-nav" aria-label="Go to">
            <Link to="/" className="appbar-nav-item" aria-current={location.pathname === "/" ? "page" : undefined}>
              <House size={16} strokeWidth={2.5} aria-hidden /> <span className="appbar-nav-label">Home</span>
            </Link>
            <Link
              to="/library/$scope"
              params={{ scope: libraryScope }}
              className="appbar-nav-item"
              aria-current={/^\/(library|item|online)\b/.test(location.pathname) ? "page" : undefined}
            >
              <LibraryBig size={16} strokeWidth={2.5} aria-hidden /> <span className="appbar-nav-label">Library</span>
            </Link>
            {/* Arcade (D-034): the games of the emulators on this computer. A game playing shows on it
                from every screen (D-197): a green light, and pointed at, the game. */}
            <Link
              to="/arcade"
              className={`appbar-nav-item${playing ? " playing" : ""}`}
              aria-current={location.pathname === "/arcade" ? "page" : undefined}
              aria-label={playing ? `Arcade, playing ${playing.title}` : undefined}
            >
              <span className="appbar-nav-icon">
                <Joystick size={16} strokeWidth={2.5} aria-hidden />
                {playing && <span className="appbar-live-dot" aria-hidden />}
              </span>{" "}
              <span className="appbar-nav-label">Arcade</span>
              {playing && (
                <span className="appbar-playing" role="tooltip">
                  {playing.coverKey ? (
                    <img src={artworkUrl(playing.coverKey)} alt="" style={{ background: playing.coverColor ?? undefined }} />
                  ) : (
                    <span className="appbar-playing-art" style={{ background: playing.coverColor ?? undefined }}>
                      <Joystick size={18} aria-hidden />
                    </span>
                  )}
                  <span className="appbar-playing-text">
                    <small>
                      <span className="appbar-live-dot" aria-hidden /> Playing now
                    </small>
                    <strong>{playing.title}</strong>
                  </span>
                </span>
              )}
            </Link>
          </nav>
        )}
        {searchEnabled && !compact && searchBox}
        {searchEnabled && compact && (
          <div className="search-compact">
            <button
              type="button"
              className={`round-btn${query ? " has-query" : ""}`}
              aria-label="Search your library"
              aria-expanded={searchOpen}
              title={searchKey ? `Search your collection (${comboLabel(searchKey)})` : "Search your collection"}
              onClick={() => setSearchOpen(!searchOpen)}
            >
              <Search size={18} strokeWidth={2.4} />
            </button>
            {searchOpen && (
              <div className="search-pop" role="dialog" aria-label="Search your collection">
                {searchBox}
              </div>
            )}
          </div>
        )}
        <div className="appbar-drag" data-tauri-drag-region ref={spare} />
        {/* Undocked (D-328), the player floats; Dock puts it back here. Now playing open, it's set
            aside and the player is back here until that page is left (D-332). */}
        {floating.undocked && !floating.parked ? (
          <button type="button" className="round-btn music-dock" aria-label="Dock the music player" title="Dock the floating player back here" onClick={floating.dock}>
            <ArrowDownLeft size={18} strokeWidth={2.4} />
          </button>
        ) : (
          <MiniPlayer />
        )}
        {/* Casting to a Chromecast (D-202): back to its remote from anywhere. */}
        {searchEnabled && cast && isCasting(cast) && location.pathname !== "/cast" && (
          <Link to="/cast" className="round-btn casting-button" aria-label={`Casting ${cast.title} to ${cast.device}`} title={`Casting to ${cast.device}: ${cast.title}`}>
            <Cast size={18} strokeWidth={2.4} />
            <span className="appbar-live-dot" aria-hidden />
          </Link>
        )}
        {searchEnabled && drives.length > 0 && (
          <Link to="/discs" className={`round-btn disc-button${discIn ? " has-disc" : ""}`} aria-label={discIn ? "Discs (a disc is in)" : "Discs"} title="Discs">
            <Disc3 size={18} strokeWidth={2.4} />
          </Link>
        )}
        {/* The time, as the computer and Big Picture show it, beside your profile (D-287). */}
        {searchEnabled && <AppClock />}
        {/* Downloads and imports are in the bar at the bottom (D-217). Your profile (D-149). */}
        {searchEnabled && <ProfileButton />}
        {searchEnabled && (
          <Link to="/settings" className="round-btn" aria-label="Settings" title="Settings">
            <Settings size={18} strokeWidth={2.4} />
          </Link>
        )}
        {/* Your profile, Settings, then Big Picture at the end (D-277). */}
        {searchEnabled && (
          <button
            type="button"
            className="round-btn"
            aria-label="Big Picture"
            title="Big Picture (full screen, for a controller and the TV)"
            onClick={() => void enterBigPicture(() => void navigate({ to: "/bp" }))}
          >
            <Gamepad2 size={18} strokeWidth={2.4} />
          </button>
        )}
        <WindowButtons />
      </div>
    </header>
  );
}

/** The title bar's clock (D-287): the time of day, its date on hover. */
function AppClock() {
  const now = useMinute();
  const date = now.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  return (
    <time className="appbar-clock" dateTime={now.toISOString()} title={date} aria-label={`${timeOfDay(now)}, ${date}`}>
      {timeOfDay(now)}
    </time>
  );
}
