import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { DropdownMenu } from "radix-ui";
import { ArrowDownUp, Check, ChevronDown, ChevronRight, Dices, ListChecks, PanelLeftClose, PanelLeftOpen, Play, Search } from "lucide-react";
import { api, type ArcadeGame } from "../../lib/api";
import { ARCADE_LIST_WIDTHS, usePreferences, type ArcadeFilter, type ArcadePreferences } from "../../lib/preferences";
import { hasPlatformLogo, LogoMark } from "./logos";
import { badgeOf, consoleKey, consoleOf, FILTER_LABELS, SORTS } from "./shared";
import { GameMenu } from "./Collections";

/**
 * Each console's own colour in Arcade's list (D-199), the one it's known by: GameCube's purple, the
 * Game Boy's green, the Dreamcast's orange… Launchers' games show their own icons; one without its
 * icon shows its launcher's symbol in the text's colour.
 */
const TINTS: Partial<Record<string, string>> = {
  wii: "#2fb3e4",
  wiiu: "#0b9cc9",
  gamecube: "#7354d6",
  n64: "#1f9d48",
  switch: "#e60012",
  ps1: "#8b94a7",
  ps2: "#2f62d6",
  ps3: "#6f7b8f",
  psp: "#5f6f86",
  ds: "#8f99a6",
  "3ds": "#d1161e",
  nes: "#c8102e",
  snes: "#7d5ba6",
  gb: "#8bac0f",
  gbc: "#16a99a",
  gba: "#4650b8",
  sms: "#d71920",
  genesis: "#2563eb",
  segacd: "#0891b2",
  gamegear: "#5b6b80",
  sg1000: "#b3261e",
  pico: "#e0559a",
  copera: "#8a5cc7",
  saturn: "#4457c4",
  dreamcast: "#f26b1d",
  ogxbox: "#2f9e3b",
  x360: "#5dbb1e",
  pce: "#ef7d00",
  arcade: "#d4a20a",
  atari2600: "#c2561c",
  other: "#64748b",
  pc: "#64748b",
};

/** The query of the list's icons: under Arcade's games, so it's read again whenever they change. */
export const ICONS_KEY = ["arcade-games", "icons"];

/**
 * A game's icon in Arcade's list (D-199): its own (chosen in its ⋯ › Icon), its program's or its
 * launcher's; else its console's symbol in that console's colour, or the console's short name where
 * it has no symbol.
 */
export function GameIcon({ game, icon }: { game: ArcadeGame; icon: string | undefined }) {
  if (icon) {
    return (
      <span className="game-icon picture" aria-hidden>
        <img src={icon} alt="" draggable={false} loading="lazy" decoding="async" />
      </span>
    );
  }
  const key = consoleKey(game);
  const symbol = key === "others" ? "pc" : key;
  const tint = TINTS[symbol];
  return (
    <span className={`game-icon${tint ? " tinted" : ""}`} style={tint ? { ["--tint" as string]: tint } : undefined} aria-hidden>
      {hasPlatformLogo(game) ? <LogoMark name={symbol} className="game-icon-mark" /> : <b>{badgeOf(game).slice(0, 4)}</b>}
    </span>
  );
}

/** The one heading over the list's games when they aren't sorted by console (D-203), as over the boxes. */
export interface ListHeading {
  key: string;
  name: string;
  logo: ReactNode;
}

/** Surprise me and Select (D-203): in the list, or on its strip while it's hidden. */
export interface ListTools {
  canSurprise: boolean;
  onSurprise: () => void;
  selecting: boolean;
  onSelect: () => void;
}

/**
 * Arcade's list of games at its left (D-199), as Steam's library has: the games shown (the view or
 * collection, the search and the sort) in the boxes' order and under the boxes' headings (D-203):
 * under their consoles and launchers in the Console sort, else under the view's one heading; each
 * heading folds. Find games, Sort, Surprise me and Select are at its top; it hides to a strip, and is
 * made wider or narrower by its edge.
 */
export function GameList({
  shown,
  games,
  search,
  onSearch,
  current,
  running,
  selecting,
  picked,
  onOpen,
  onPlay,
  onToggle,
  heading,
  tools,
  focus,
  onFocused,
}: {
  shown: ArcadeGame[];
  games: ArcadeGame[] | undefined;
  search: string;
  onSearch: (search: string) => void;
  current: number | null;
  running: number | null;
  selecting: boolean;
  picked: ReadonlySet<number>;
  onOpen: (game: ArcadeGame) => void;
  onPlay: (game: ArcadeGame) => void;
  onToggle: (id: number) => void;
  /** The one heading, or null for the consoles' and launchers' headings (the Console sort). */
  heading: ListHeading | null;
  /** Surprise me and Select, where the boxes have them (not on the collections' screen). */
  tools: ListTools | null;
  /** What takes the keys as it opens from its strip. */
  focus: "search" | "sort" | null;
  onFocused: () => void;
}) {
  const { preferences, update } = usePreferences();
  const { sort, list } = preferences.arcade;
  const setList = (change: Partial<ArcadePreferences["list"]>) => update((c) => ({ arcade: { ...c.arcade, list: { ...c.arcade.list, ...change } } }));
  const icons = useQuery({ queryKey: ICONS_KEY, queryFn: api.arcadeGameIcons, staleTime: 60_000 }).data ?? {};
  // The boxes' headings and order (D-203): in the Console sort each console's and launcher's games
  // as they come in the boxes, else all of them under the view's one heading, in the sort's order.
  const groups = useMemo((): { key: string; name: string; logo: ReactNode; games: ArcadeGame[] }[] => {
    if (heading) return shown.length > 0 ? [{ ...heading, games: shown }] : [];
    const out: { key: string; name: string; logo: ReactNode; games: ArcadeGame[] }[] = [];
    for (const game of shown) {
      const key: ArcadeFilter = consoleKey(game);
      const last = out[out.length - 1];
      if (last?.key === key) last.games.push(game);
      else out.push({ key, name: FILTER_LABELS[key] ?? key, logo: <LogoMark name={key === "others" ? "pc" : key} size={14} className="arcade-list-logo" />, games: [game] });
    }
    return out;
  }, [shown, heading]);
  // A search opens every group, so nothing it finds is folded away.
  const searching = search.trim() !== "";
  const folded = (key: string) => !searching && list.collapsed.includes(key);
  const fold = (key: string) => setList({ collapsed: list.collapsed.includes(key) ? list.collapsed.filter((k) => k !== key) : [...list.collapsed, key] });

  // Its width follows the pointer while its edge is dragged, and is kept when it's let go.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const width = dragWidth ?? list.width;
  const clamp = (value: number) => Math.round(Math.min(ARCADE_LIST_WIDTHS.max, Math.max(ARCADE_LIST_WIDTHS.min, value)));
  const dragFrom = useRef<{ x: number; width: number } | null>(null);
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragFrom.current = { x: event.clientX, width: list.width };
    setDragWidth(list.width);
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const from = dragFrom.current;
    if (from) setDragWidth(clamp(from.width + event.clientX - from.x));
  };
  const endDrag = () => {
    if (!dragFrom.current) return;
    dragFrom.current = null;
    if (dragWidth != null && dragWidth !== list.width) setList({ width: dragWidth });
    setDragWidth(null);
  };
  const resizeByKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowLeft" ? -20 : event.key === "ArrowRight" ? 20 : 0;
    if (!step) return;
    event.preventDefault();
    setList({ width: clamp(list.width + step) });
  };

  // Opened from its strip's Find or Sort: that takes the keys.
  const searchField = useRef<HTMLInputElement>(null);
  const sortField = useRef<HTMLButtonElement>(null);
  const [sorting, setSorting] = useState(false);
  const sortTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(sortTimer.current), []);
  useEffect(() => {
    if (!focus) return;
    (focus === "search" ? searchField : sortField).current?.focus({ preventScroll: true });
    // Its menu opens once the list has come in (its 220 ms), so it opens where it stays.
    if (focus === "sort") sortTimer.current = window.setTimeout(() => setSorting(true), 240);
    onFocused();
  }, [focus, onFocused]);

  // The game whose details are open is brought into sight in the list (Surprise me, a box clicked):
  // only the list scrolls, never what's around it (D-165).
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scroller.current;
    const row = current != null ? box?.querySelector<HTMLElement>(`[data-list-game="${current}"]`) : null;
    if (!box || !row) return;
    const view = box.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    if (at.top < view.top) box.scrollBy({ top: at.top - view.top - 8 });
    else if (at.bottom > view.bottom) box.scrollBy({ top: at.bottom - view.bottom + 8 });
  }, [current]);
  // Up and Down go from game to game, as in a list.
  const moveFocus = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = [...(scroller.current?.querySelectorAll<HTMLElement>(".arcade-list-game, .arcade-list-heading") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };

  const aside = useRef<HTMLElement>(null);
  return (
    <aside ref={aside} className={`arcade-list${dragWidth != null ? " resizing" : ""}`} style={{ width }} aria-label="Games">
      <ListCap list={aside} width={width} />
      {/* Its top (D-204): Find games and Hide the list, then Sort, then Surprise me and Select side by
          side; every row as wide as the others, every field and button as tall. */}
      <div className="arcade-list-top">
        <div className="arcade-list-head">
          <label className="arcade-search arcade-list-search">
            <Search size={15} aria-hidden />
            <input ref={searchField} type="search" placeholder="Find games" value={search} onChange={(event) => onSearch(event.target.value)} aria-label="Find games" />
          </label>
          <button type="button" className="icon-btn arcade-list-toggle" aria-label="Hide the list" title="Hide the list" onClick={() => setList({ open: false })}>
            <PanelLeftClose size={17} />
          </button>
        </div>
        {/* Sort's choices in one of Digitify's menus (D-205), with room around them, not the system's list. */}
        <DropdownMenu.Root open={sorting} onOpenChange={setSorting}>
          <DropdownMenu.Trigger asChild>
            <button ref={sortField} type="button" className="arcade-list-sort" aria-label={`Sort: ${SORTS.find((o) => o.key === sort)?.label ?? sort}`} title="Sort">
              <ArrowDownUp size={15} aria-hidden />
              <span className="arcade-list-sort-value">{SORTS.find((o) => o.key === sort)?.label ?? sort}</span>
              <ChevronDown size={15} className="arcade-list-sort-arrow" aria-hidden />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu arcade-sort-menu" align="start" sideOffset={6}>
              <DropdownMenu.Label className="menu-label">Sort</DropdownMenu.Label>
              <DropdownMenu.RadioGroup value={sort} onValueChange={(value) => update((c) => ({ arcade: { ...c.arcade, sort: value as ArcadePreferences["sort"] } }))}>
                {SORTS.map((option) => (
                  <DropdownMenu.RadioItem key={option.key} value={option.key} className="menu-item">
                    <span className="menu-check">{option.key === sort && <Check size={15} strokeWidth={3} aria-hidden />}</span>
                    {option.label}
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        {tools && (
          <div className="arcade-list-tools">
            <button type="button" className="btn btn-sm surprise-btn" disabled={!tools.canSurprise} title="Surprise me: a game from here you haven't completed, at random" onClick={tools.onSurprise}>
              <Dices size={15} /> <span>Surprise me</span>
            </button>
            <button type="button" className="btn btn-sm glow-when-on" aria-pressed={tools.selecting} onClick={tools.onSelect}>
              <ListChecks size={15} /> <span>{tools.selecting ? "Selecting" : "Select"}</span>
            </button>
          </div>
        )}
      </div>
      <div ref={scroller} className="arcade-list-scroll" onKeyDown={moveFocus}>
        {groups.map(({ key, name, logo, games: group }) => (
          <section key={key} className="arcade-list-group">
            <button type="button" className="arcade-list-heading" aria-expanded={!folded(key)} onClick={() => fold(key)} title={folded(key) ? `Show ${name}` : `Fold ${name}`}>
              <ChevronRight size={14} className="arcade-list-chevron" aria-hidden />
              {logo}
              <span className="arcade-list-heading-name">{name}</span>
              <span className="count">{group.length.toLocaleString()}</span>
            </button>
            {!folded(key) && (
              <ul>
                {group.map((game) => {
                  const checked = picked.has(game.id);
                  const playing = running === game.id;
                  return (
                    <li key={game.id} className={`arcade-list-row${current === game.id ? " current" : ""}${checked ? " checked" : ""}${playing ? " playing" : ""}`}>
                      <button
                        type="button"
                        className="arcade-list-game"
                        data-list-game={game.id}
                        aria-label={`${game.title}, ${consoleOf(game)}${playing ? ", playing" : ""}`}
                        aria-current={current === game.id ? "true" : undefined}
                        aria-pressed={selecting ? checked : undefined}
                        title={game.title}
                        onClick={() => (selecting ? onToggle(game.id) : onOpen(game))}
                      >
                        {selecting && <span className={`card-check${checked ? " on" : ""}`} aria-hidden>{checked && <Check size={12} strokeWidth={3.2} />}</span>}
                        <GameIcon game={game} icon={icons[game.id]} />
                        <span className="arcade-list-title">{game.title}</span>
                        {playing && <span className="arcade-list-live" aria-hidden />}
                      </button>
                      {!selecting && (
                        <span className="arcade-list-actions">
                          <button type="button" className="arcade-list-play btn-primary" aria-label={`Play ${game.title}`} title="Play" disabled={running != null && playing} onClick={() => onPlay(game)}>
                            <Play size={12} fill="currentColor" />
                          </button>
                          <GameMenu game={game} games={games} onDetails={() => onOpen(game)} className="arcade-list-more" />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
        {groups.length === 0 && <p className="arcade-list-empty">{searching ? "No game matches." : "No games here."}</p>}
      </div>
      <div
        className="arcade-list-edge"
        role="separator"
        aria-orientation="vertical"
        aria-label="The list's width"
        aria-valuemin={ARCADE_LIST_WIDTHS.min}
        aria-valuemax={ARCADE_LIST_WIDTHS.max}
        aria-valuenow={width}
        tabIndex={0}
        title="Drag to make the list wider or narrower; double-click for its usual width"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={resizeByKey}
        onDoubleClick={() => setList({ width: ARCADE_LIST_WIDTHS.start })}
      />
    </aside>
  );
}

/**
 * The list's background carried up behind the title bar to the window's top (D-226): with the
 * looks whose title bar floats as a rounded capsule (Breeze, Cinematic, Frutiger Aero), the list
 * doesn't stop short under it. Drawn inside the window's own layer, under the title bar, as wide
 * as the list, fading out toward the top so nothing of it shows above the bar.
 */
function ListCap({ list, width }: { list: RefObject<HTMLElement | null>; width: number }) {
  const [place, setPlace] = useState<{ left: number; top: number; host: Element } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = list.current;
      const host = el?.closest(".app");
      if (!el || !host) return;
      const box = el.getBoundingClientRect();
      // Where it rests: without the few pixels it's still sliding in from.
      const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform === "none" ? undefined : getComputedStyle(el).transform).m41;
      setPlace({ left: Math.round(box.left - shift), top: Math.round(box.top), host });
    };
    measure();
    // The list's own ref is set only after this runs the first time, so again on the next frame;
    // and once it has slid in (its 220 ms), and as the window changes.
    const frame = window.requestAnimationFrame(measure);
    const timer = window.setTimeout(measure, 260);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("resize", measure);
    };
  }, [list]);
  // It comes in with the list, as one background: the same slide, at the same point of it.
  const join = useCallback(
    (cap: HTMLDivElement | null) => {
      const slide = list.current?.getAnimations().find((a) => (a as CSSAnimation).animationName === "arcade-list-in");
      const own = cap?.getAnimations()[0];
      if (own) own.currentTime = slide ? slide.currentTime : 220;
    },
    [list],
  );
  if (!place || place.top <= 0) return null;
  return createPortal(<div ref={join} className="arcade-list-cap" aria-hidden style={{ left: Math.max(0, place.left), width, height: place.top }} />, place.host);
}

/**
 * The list hidden (D-203): a strip at Arcade's left, Show the list where Hide the list was, then Find
 * games and Sort (each opens the list at it), Surprise me and Select.
 */
export function GameListRail({ onShow, tools }: { onShow: (focus: "search" | "sort" | null) => void; tools: ListTools | null }) {
  return (
    <aside className="arcade-rail" aria-label="Games">
      <button type="button" className="icon-btn arcade-list-toggle" aria-label="Show the list of games" title="Show the list of games" onClick={() => onShow(null)}>
        <PanelLeftOpen size={17} />
      </button>
      <button type="button" className="icon-btn" aria-label="Find games" title="Find games" onClick={() => onShow("search")}>
        <Search size={17} />
      </button>
      <button type="button" className="icon-btn" aria-label="Sort" title="Sort" onClick={() => onShow("sort")}>
        <ArrowDownUp size={17} />
      </button>
      {tools && (
        <>
          <span className="arcade-rail-line" aria-hidden />
          <button type="button" className="icon-btn" aria-label="Surprise me" title="Surprise me: a game from here you haven't completed, at random" disabled={!tools.canSurprise} onClick={tools.onSurprise}>
            <Dices size={17} />
          </button>
          <button type="button" className="icon-btn glow-when-on" aria-label="Select" title={tools.selecting ? "Selecting" : "Select"} aria-pressed={tools.selecting} onClick={tools.onSelect}>
            <ListChecks size={17} />
          </button>
        </>
      )}
    </aside>
  );
}
