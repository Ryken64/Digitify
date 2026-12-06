import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Popover } from "radix-ui";
import { ChevronUp, Download, History, Joystick, Pause, Play } from "lucide-react";
import { api } from "../lib/api";
import { rate, useDisks, useIncoming, useSpeed } from "../lib/transfers";
import { openWhatsNew } from "../features/app/AppDialogs";
import { GameCover, lastPlayed, playTime, useLaunch } from "../features/arcade/shared";
import { usePlaying } from "./TitleBar";

/** The bar's height, for what sits in the window's bottom corners (D-217, D-223). */
const ROOM = "27px";

/**
 * The thin bar along the bottom of the window (D-217, D-223), as a game launcher's: Recent games at
 * its left, Downloads and imports in the middle (what's coming in, and a dot when the library's disk
 * is running out of room), and Digitify's version at its right, opening What's new. Flat and edge to
 * edge; the window is moved by its title bar, not by this one.
 */
export function StatusBar({ version }: { version: string }) {
  // The video in the corner, the import panels and the notices sit above it.
  useEffect(() => {
    document.documentElement.style.setProperty("--statusbar", ROOM);
    return () => void document.documentElement.style.removeProperty("--statusbar");
  }, []);
  return (
    <footer className="statusbar">
      <div className="statusbar-side">
        <RecentGames />
      </div>
      <DownloadsButton />
      <div className="statusbar-side end">
        <button type="button" className="statusbar-btn statusbar-version" title="What's new in Digitify" aria-label={`Digitify ${version}: what's new`} onClick={openWhatsNew}>
          v{version}
        </button>
      </div>
    </footer>
  );
}

/** Downloads and imports (D-217): opens its page, telling what's coming in and how far along it is. */
function DownloadsButton() {
  const incoming = useIncoming();
  const downloads = incoming.links.filter((job) => job.action === "download");
  // Read every second while links are coming in: the speed, and whether they're paused.
  const speed = useSpeed(incoming.links.length > 0);
  const disks = useDisks();
  const low = disks.data?.find((disk) => disk.library && disk.low);
  const here = useRouterState({ select: (state) => state.location.pathname === "/downloads" });
  const paused = !!speed.stats?.paused && downloads.length > 0;
  const now = speed.samples.at(-1)?.speed ?? 0;
  const percent = Math.round(incoming.fraction * 100);
  const status = incoming.count === 0 ? null : paused ? "Paused" : [`${incoming.count} · ${percent}%`, incoming.working.length > 0 && now > 0 ? rate(now) : null].filter(Boolean).join(" · ");
  const title = [incoming.count ? `${incoming.count} coming in${paused ? ", paused" : ""}` : "Downloads & Imports", low ? `${low.label} is running out of room` : null].filter(Boolean).join(" · ");
  return (
    <Link to="/downloads" className={`statusbar-downloads${incoming.count ? " busy" : ""}${paused ? " paused" : ""}`} aria-current={here ? "page" : undefined} title={title} aria-label={title}>
      <span className="statusbar-downloads-icon">
        {paused ? <Pause size={13} strokeWidth={2.6} aria-hidden /> : <Download size={13} strokeWidth={2.6} aria-hidden />}
        {low && <span className="statusbar-dot" aria-hidden />}
      </span>
      <span className="statusbar-downloads-label">Downloads &amp; Imports</span>
      {status && <span className="statusbar-downloads-status">{status}</span>}
      {incoming.count > 0 && (
        <span className="statusbar-progress" aria-hidden>
          <span style={{ width: `${percent}%` }} />
        </span>
      )}
    </Link>
  );
}

/** Recent (D-217): the games played lately, as a launcher's: each opens in Arcade, or plays from here. */
function RecentGames() {
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const recent = useMemo(
    () =>
      (games.data ?? [])
        .filter((game) => game.lastPlayedAt && !game.missing)
        .sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""))
        .slice(0, 8),
    [games.data],
  );
  const playing = usePlaying();
  const { launch, error, clearError } = useLaunch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) clearError();
      }}
    >
      <Popover.Trigger asChild>
        <button type="button" className="statusbar-btn" aria-label="Recent games" title="The games you played lately">
          <History size={13} strokeWidth={2.6} aria-hidden /> <span>Recent</span>
          <ChevronUp size={12} strokeWidth={2.8} className="statusbar-chevron" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={content}
          className="menu recent-games"
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          tabIndex={-1}
          // Opened, nothing in it is lit until the pointer (or Tab) gets there: focus goes to the
          // list itself, not its first game (D-231).
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            content.current?.focus({ preventScroll: true });
          }}
        >
          <header className="recent-games-head">
            <strong>Recent</strong>
            <small>The games you played lately</small>
          </header>
          {recent.length === 0 ? (
            <p className="recent-games-empty">{games.isPending ? "Loading…" : "The games you play from Arcade show here."}</p>
          ) : (
            <ul className="recent-games-list">
              {recent.map((game) => (
                <li key={game.id} className="recent-game">
                  <button
                    type="button"
                    className="recent-game-open"
                    title={`Open ${game.title} in Arcade`}
                    onClick={() => {
                      setOpen(false);
                      void navigate({ to: "/arcade", search: { game: game.id } });
                    }}
                  >
                    <span className="recent-game-cover">
                      <GameCover game={game} fill />
                    </span>
                    <span className="recent-game-text">
                      <strong>{game.title}</strong>
                      <small>
                        {playTime(game.playSeconds)} · {lastPlayed(game.lastPlayedAt)}
                      </small>
                    </span>
                  </button>
                  {playing?.id === game.id ? (
                    <span className="recent-game-playing">
                      <span className="appbar-live-dot" aria-hidden /> Playing
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="round-btn recent-game-play"
                      aria-label={`Play ${game.title}`}
                      title="Play"
                      disabled={playing != null}
                      onClick={() => void launch(game)}
                    >
                      <Play size={14} strokeWidth={2.6} fill="currentColor" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {error && <p className="dialog-error">{error}</p>}
          <Link to="/arcade" className="btn btn-ghost recent-games-arcade" onClick={() => setOpen(false)}>
            <Joystick size={15} strokeWidth={2.6} aria-hidden /> Open Arcade
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
