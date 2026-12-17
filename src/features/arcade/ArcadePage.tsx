import { settling, useArrival } from "../../lib/arrival";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBlockRows } from "../../lib/gridBlock";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { DropdownMenu } from "radix-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Heart, Joystick, Layers, LoaderCircle, RefreshCw, Settings2, X, LayoutGrid, ArrowLeft, BadgeCheck } from "lucide-react";
import { api, errorText, onLinux, type ArcadeGame } from "../../lib/api";
import type { ArcadeFilter } from "../../lib/preferences";
import { usePreferences } from "../../lib/preferences";
import { GridDragProvider, useGridDragProps } from "../../lib/gridDrag";
import { CardSizeSlider } from "../../components/common";
import { LogoMark } from "./logos";
import { CoverPicker } from "./CoverPicker";
import { belongsTo, CollectionBar, CollectionsBoard, COMPLETED_ID, defaultCollection, FAVORITES_ID, useArcadeCollections } from "./Collections";
import { ArcadeSelect, GameQuick } from "./GameMenu";
import { GamePanel } from "./GamePanel";
import { GameList, GameListRail, type ListHeading, type ListTools } from "./GameList";
import { motionAllowed } from "../reader/chrome";
import { BulkBar } from "./BulkBar";
import { Setup } from "./Setup";
import { consoleKey, consoleOf, GameArt, GameBadge, GameMarks, gameAspect, FILTER_LABELS, inFilter, GameCover, playTime, reorderWithin, isMakerView, makerOfView, MAKER_VIEWS, useArcade, useArcadeFilters, useLaunch, useShownGames, addProgramGame, scanSummary, CONSOLE_MAKERS } from "./shared";

/** What Arcade shows (D-148, D-149): its games, the collections (their own screen, with a Back to
 *  the games), or one collection (Favorites is 0); in the address, so Back goes where it came from. */
type Board = "games" | "collections" | number;

/** `/arcade` (D-034, D-035, D-037): the games of the emulators and stores on this computer, started the way they start. */
export function ArcadePage() {
  const { status, games, starting, notSeen, clearNotSeen } = useArcade();
  const { preferences, update } = usePreferences();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const opened = useSearch({ strict: false }) as { game?: number; board?: string; collection?: number };
  const navigate = useNavigate();
  const [selected, setSelected] = useState<number | null>(opened.game ?? null);
  useEffect(() => {
    if (opened.game != null) setSelected(opened.game);
  }, [opened.game]);
  const [setup, setSetup] = useState<boolean | null>(null);
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [covering, setCovering] = useState<ArcadeGame[] | null>(null);
  const { launch, error, clearError } = useLaunch();
  const collections = useArcadeCollections();
  const board: Board = opened.collection != null ? opened.collection : opened.board === "collections" ? "collections" : "games";
  const setBoard = (next: Board) => {
    setSearch("");
    setSelecting(false);
    setPicked(new Set());
    void navigate({ to: "/arcade", search: next === "games" ? {} : next === "collections" ? { board: "collections" } : { collection: next } });
  };
  const collection = typeof board === "number" ? (defaultCollection(board) ?? collections.data?.find((c) => c.id === board)) : undefined;
  // A collection that's gone (deleted) goes back to the collections.
  useEffect(() => {
    if (typeof board === "number" && collections.isSuccess && !collection) setBoard("collections");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, collections.isSuccess, collection]);
  const scope = useMemo(() => (collection ? belongsTo(collection) : null), [collection]);
  const shown = useShownGames(games.data, search, scope);
  // Surprise me (D-163): a game from what's shown, at random, its panel opened and its box brought
  // into sight; one not completed first, and not the one just picked.
  const lastSurprise = useRef<number | null>(null);
  const surprise = () => {
    const open = shown.filter((g) => !g.completedAt);
    let pool = open.length > 0 ? open : shown;
    if (pool.length > 1) pool = pool.filter((g) => g.id !== lastSurprise.current);
    const game = pool[Math.floor(Math.random() * pool.length)];
    if (!game) return;
    lastSurprise.current = game.id;
    setSelected(game.id);
    requestAnimationFrame(() => {
      const tile = document.querySelector<HTMLElement>(`[data-game-id="${game.id}"]`);
      // Only the page scrolls to bring it into the middle, never the window around it (D-165).
      const page = tile?.closest<HTMLElement>(".page");
      if (tile && page) {
        const box = tile.getBoundingClientRect();
        const view = page.getBoundingClientRect();
        page.scrollBy({ top: box.top + box.height / 2 - (view.top + view.height / 2), behavior: "smooth" });
      }
      tile?.classList.remove("surprised");
      void tile?.offsetWidth;
      tile?.classList.add("surprised");
      window.setTimeout(() => tile?.classList.remove("surprised"), 1700);
    });
  };
  // The Console sort puts each console's and launcher's games under its name (D-149).
  const bySection = preferences.arcade.sort === "console";
  // Each heading folds its games away and back (D-284), as the list's groups do, while Digitify is
  // open; a search shows them all.
  const [folds, setFolds] = useState(() => new Set(ARCADE_FOLDED));
  const folded = (key: string) => !search.trim() && folds.has(key);
  const fold = (key: string) => {
    if (!ARCADE_FOLDED.delete(key)) ARCADE_FOLDED.add(key);
    setFolds(new Set(ARCADE_FOLDED));
  };
  const sectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (bySection) for (const g of shown) counts.set(consoleKey(g), (counts.get(consoleKey(g)) ?? 0) + 1);
    return counts;
  }, [bySection, shown]);
  const view = useArcadeFilters();
  // Games pop in when the view, sort or search changes, like the library's items (D-041).
  const stageKey = `${collection ? `c${collection.id}` : view.current}:${preferences.arcade.sort}:${search.trim()}`;
  // From the new view's very first frame, for 1.1 s; none while selecting, and selecting ends it for
  // good. A game pointed at stops coming in at once (D-296).
  // Each view drawn anew is its own (going back to the one before comes in again).
  const stage = useMemo(() => ({ key: stageKey }), [stageKey]);
  const [arrived, setArrived] = useState<object | null>(null);
  useEffect(() => {
    if (selecting) {
      setArrived(stage);
      return;
    }
    const timer = window.setTimeout(() => setArrived(stage), 1100);
    return () => window.clearTimeout(timer);
  }, [stage, selecting]);
  const entering = arrived !== stage && !selecting;
  const settle = useMemo(() => settling(".arcade-tile"), []);
  // The games as one centered block whose rows fill from the left, as Steam's (D-258).
  const gridRef = useRef<HTMLDivElement>(null);
  useBlockRows(gridRef, "arcade-tile", [stageKey, shown, preferences.arcadeCardSize, preferences.arcade.steamCovers, bySection, selecting]);
  const arcade = preferences.arcade;
  const setArcade = (change: Partial<typeof arcade>) => update((current) => ({ arcade: { ...current.arcade, ...change } }));
  const anyEmulator = (status.data?.emulators.some((e) => e.found) || status.data?.stores.some((s) => s.found)) ?? false;
  // The setup shows by itself until there's an emulator and a game.
  const showSetup = setup ?? (status.data ? !anyEmulator || status.data.games === 0 : false);
  // Emulators & folders closes when anything else is used (D-157): a button, a dropdown and its
  // options, a field outside it, by mouse or keyboard. Not its own button (which toggles it), nor
  // what's inside it or the menus and dialogs it opened. What was pressed is seen as it's pressed
  // (a dropdown opens then and takes the click), and it closes when the pointer is let go: closing
  // sooner would move the page up under a dropdown just opened and put an option under the pointer.
  const setupToggle = useRef<HTMLButtonElement>(null);
  // Laid out as Library is (D-184): the title, the views and the tools stay where they are and only
  // what's under them scrolls; they come in together, once, when Arcade opens.
  const arriving = useArrival("arcade-chrome");
  // It opens and closes with a short animation (D-178): it stays a moment as it closes (not without
  // motion: performance mode and animations off close it at once).
  // Worked out while drawing (D-183), not in an effect after it: an effect let one frame through
  // without the panel before its closing animation began, so it blinked.
  const [setupLeaving, setSetupLeaving] = useState(false);
  const [setupWasShown, setSetupWasShown] = useState(showSetup);
  if (setupWasShown !== showSetup) {
    setSetupWasShown(showSetup);
    setSetupLeaving(!showSetup && motionAllowed());
  }
  useEffect(() => {
    if (!setupLeaving) return;
    const timer = window.setTimeout(() => setSetupLeaving(false), 260);
    return () => window.clearTimeout(timer);
  }, [setupLeaving]);
  useEffect(() => {
    if (!showSetup) return;
    const CONTROL = "button, a[href], input, select, textarea, summary, [role='button'], [role='tab'], [role='option'], [role='menuitem'], [role='menuitemradio'], [role='menuitemcheckbox'], [role='combobox'], [role='switch'], [role='checkbox'], [role='radio']";
    // A dialog's dimmed backdrop is part of it (D-309): a press there (closing a game list over
    // Linked and Not matched larger) no longer counts as outside, closing Configuration at the next press.
    const OVERLAY = "[role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [data-radix-popper-content-wrapper], .dialog-overlay";
    // Whether the last thing used was inside it: then a menu or dialog that opens is its own.
    let inside = false;
    // Whether something outside it was pressed and it closes when the pointer is let go.
    let pressed = false;
    const close = () => window.setTimeout(() => setSetup(false), 0);
    /** Whether using `target` closes it. */
    const closes = (target: Element | null): boolean => {
      const control = target?.closest(CONTROL);
      if (target?.closest(".arcade-setup")) {
        inside = true;
        return false;
      }
      if (target?.closest(OVERLAY)) return !inside && !!control;
      inside = false;
      return !!control && control !== setupToggle.current && !setupToggle.current?.contains(control);
    };
    const onPress = (event: PointerEvent) => {
      pressed = closes(event.target instanceof Element ? event.target : null);
    };
    const onRelease = () => {
      if (pressed) close();
      pressed = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.key === "Enter" || event.key === " ") && closes(document.activeElement)) close();
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("pointerup", onRelease, true);
    document.addEventListener("pointercancel", onRelease, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("pointerup", onRelease, true);
      document.removeEventListener("pointercancel", onRelease, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [showSetup]);
  const playingGames = (status.data?.playing ?? []).flatMap((id) => games.data?.find((g) => g.id === id) ?? []);
  const running = playingGames.length ? playingGames : undefined;
  const game = selected != null ? games.data?.find((g) => g.id === selected) : undefined;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
    void queryClient.invalidateQueries({ queryKey: ["arcade-status"] });
  };

  // `launchers` (Refresh, D-209): also the covers and icons as the launchers show them now, and
  // Steam's hours when Keep Steam's hours up to date is on (D-215).
  const scan = async (launchers = false) => {
    setScanning(true);
    setNotice(null);
    try {
      const report = await api.arcadeScan(arcade.downloadCovers);
      const renewed = launchers ? await api.arcadeFollowLauncherCovers(arcade.downloadCovers).catch(() => 0) : 0;
      const hours = launchers && arcade.steamHoursAuto ? await api.arcadeSteamHoursApply().catch(() => 0) : 0;
      setNotice(
        scanSummary(report) +
          (renewed ? ` · ${renewed} launcher ${renewed === 1 ? "cover" : "covers"} updated` : "") +
          (hours ? ` · Steam's hours brought for ${hours} ${hours === 1 ? "game" : "games"}` : ""),
      );
      if (hours) {
        void queryClient.invalidateQueries({ queryKey: ["arcade-steam-hours"] });
        void queryClient.invalidateQueries({ queryKey: ["stats"] });
      }
      refresh();
    } catch (reason) {
      setNotice(errorText(reason));
    } finally {
      setScanning(false);
    }
  };

  // A PC game no store Arcade reads installed, by its program (D-107): added, then its panel opens.
  const addProgram = async () => {
    try {
      const id = await addProgramGame(arcade.downloadCovers);
      if (id == null) return;
      refresh();
      setSelected(id);
    } catch (reason) {
      setNotice(errorText(reason));
    }
  };

  // The first visit with emulators but no games looks for them once by itself.
  const [autoScanned, setAutoScanned] = useState(false);
  useEffect(() => {
    if (autoScanned || !status.data || !anyEmulator || status.data.games > 0) return;
    setAutoScanned(true);
    void scan();
  });

  // Selecting: Escape leaves it.
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  useEffect(() => {
    if (!selecting) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && stopSelecting();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting]);
  const toggle = (id: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Custom order: games are dragged into place in any console's view too; the games shown trade
  // places among themselves and the rest keep theirs (D-035, D-037).
  const customOrder = arcade.sort === "custom";
  const canArrange = customOrder && !selecting;
  const drag = canArrange
    ? {
        onDrop: (dragged: number, target: number, after: boolean) => {
          void api
            .arcadeReorder(reorderWithin((games.data ?? []).filter((g) => !g.missing), shown, dragged, target, after))
            .then(refresh)
            .catch((reason) => setNotice(errorText(reason)));
        },
      }
    : null;
  const startingGame = starting ? games.data?.find((g) => g.id === starting.id) : undefined;
  const unseenGame = notSeen != null ? games.data?.find((g) => g.id === notSeen) : undefined;

  // The list of games at the left (D-199), with Find games, Sort, Surprise me and Select at its top;
  // hidden, a strip with the same (D-203). Its games follow the boxes' order and headings.
  const listOpen = arcade.list.open;
  const [listFocus, setListFocus] = useState<"search" | "sort" | null>(null);
  const clearListFocus = useCallback(() => setListFocus(null), []);
  const showList = (focus: "search" | "sort" | null) => {
    setListFocus(focus);
    setArcade({ list: { ...arcade.list, open: true } });
  };
  const listHeading: ListHeading | null = bySection
    ? null
    : collection
      ? { key: `collection:${collection.id}`, name: collection.name, logo: <CollectionLogo id={collection.id} size={14} className="arcade-list-logo" /> }
      : { key: `view:${view.current}`, name: viewName(view.current), logo: <ViewLogo view={view.current} size={14} className="arcade-list-logo" /> };
  // A game's ⋯ › Select (D-209): selecting starts, or goes on, with that game ticked.
  const selectGame = useCallback((id: number) => {
    setSelecting(true);
    setSelected(null);
    setPicked((current) => new Set(current).add(id));
  }, []);
  const listTools: ListTools | null =
    board === "collections" ? null : { canSurprise: shown.length > 1, onSurprise: surprise, selecting, onSelect: () => (selecting ? stopSelecting() : setSelecting(true)) };
  return (
    <ArcadeSelect.Provider value={selectGame}>
    <div className={`arcade-view${selecting ? " selecting" : ""}${listOpen ? " with-list" : " with-rail"}`}>
      {!listOpen && <GameListRail onShow={showList} tools={listTools} />}
      {listOpen && (
        <GameList
          heading={listHeading}
          tools={listTools}
          focus={listFocus}
          onFocused={clearListFocus}
          shown={shown}
          games={games.data}
          search={search}
          onSearch={setSearch}
          current={game && !selecting ? game.id : null}
          playing={status.data?.playing ?? []}
          selecting={selecting}
          picked={picked}
          onOpen={(g) => setSelected(g.id)}
          onPlay={(g) => void launch(g)}
          onToggle={toggle}
        />
      )}
      <div className="arcade-main">
      <div className="arcade-chrome">
      <header className={`arcade-head${arriving ? " arriving" : ""}`}>
        <div className="arcade-head-title">
          <span className={`arcade-logo${preferences.sectionColors.enabled && preferences.look === "breeze" ? " tinted" : ""}`} aria-hidden>
            <Joystick size={26} strokeWidth={2.3} />
          </span>
          <div>
            <h1 className="display">Arcade</h1>
            <p>Your emulators' and stores' games, each started the way it always starts, with its own settings.</p>
          </div>
        </div>
        <div className="arcade-head-actions">
          {scanning && (
            <span className="arcade-head-busy" role="status">
              <LoaderCircle size={16} className="spin" /> Looking for games…
            </span>
          )}
          {/* Looks again for games, and takes the launchers' covers and icons as they are now (D-209). */}
          <button type="button" className="btn" disabled={scanning} title="Look again for games, covers, icons and Steam's hours" onClick={() => void scan(true)}>
            <RefreshCw size={16} className={scanning ? "spin" : undefined} /> Refresh
          </button>
          {/* Collections' own screen (D-149); on it, and inside a collection, the same place goes back
              to all the games (D-184). */}
          {board !== "games" ? (
            <button type="button" className="btn arcade-collections-button" onClick={() => setBoard("games")}>
              <LayoutGrid size={16} /> All games
            </button>
          ) : (
            <button type="button" className="btn arcade-collections-button" aria-current={board !== "games" ? "page" : undefined} onClick={() => setBoard("collections")}>
              <Layers size={16} /> Collections
            </button>
          )}
          <button ref={setupToggle} type="button" className="btn glow-when-on" aria-pressed={showSetup} onClick={() => setSetup(!showSetup)}>
            <Settings2 size={16} /> Configuration
          </button>
        </div>
      </header>
      {board === "collections" && (
        // The collections' Back, in the same place as a collection's (D-185), never clipped.
        <div className="arcade-toolbar arcade-collections-toolbar">
          <button type="button" className="btn page-back arcade-collection-back" onClick={() => setBoard("games")}>
            <ArrowLeft size={16} /> Back
          </button>
        </div>
      )}
      {board !== "collections" && (
        <div className={`arcade-toolbar${arriving ? " arriving" : ""}`}>
          {collection ? (
            <CollectionBar collection={collection} count={shown.length} games={games.data} onBack={() => setBoard("collections")} />
          ) : (
            <ViewStrip filters={view.filters} current={view.current} onChoose={view.choose} games={games.data} />
          )}
          {/* Size stays with the boxes; Find games, Sort, Surprise me and Select are in the list or on
              its strip (D-203). */}
          <div className="view-tools">
          <label className="arcade-size">
            <span>Size</span>
            <CardSizeSlider value={preferences.arcadeCardSize} onChange={(arcadeCardSize) => update({ arcadeCardSize })} />
          </label>
          </div>
        </div>
      )}
      {/* The game playing (or starting) stays up with Arcade's title and views (D-204). */}
      {running && (
        <div className="arcade-running" role="status">
          <span className="arcade-running-dot" aria-hidden />
          <span>
            Playing{" "}
            {running.map((g, i) => (
              <Fragment key={g.id}>
                {i > 0 && (i === running.length - 1 ? " and " : ", ")}
                <strong>{g.title}</strong>
              </Fragment>
            ))}
            .{" "}
            {arcade.whilePlaying === "hide"
              ? `Digitify waits, hidden, until ${running.length > 1 ? "they close" : "the game closes"}; a song you're playing goes on.`
              : `Digitify's menu music is silent until ${running.length > 1 ? "they close" : "the game closes"} (the music button on Home or in the title bar brings it back); a song you're playing goes on.`}
          </span>
        </div>
      )}
      {startingGame && !running && (
        <div className="arcade-running starting" role="status">
          <LoaderCircle size={16} className="spin" />
          <span>
            Starting <strong>{startingGame.title}</strong> through {starting!.store}.{" "}
            {arcade.whilePlaying === "hide" ? "Digitify hides once the game is up." : "Digitify's menu music goes quiet once the game is up."}
          </span>
        </div>
      )}
      {/* Configuration stays up with the views (D-197), as they do: the games scroll under it, and
          what doesn't fit of it scrolls inside it. */}
      {(showSetup || setupLeaving) && status.data && (
        <div className={`arcade-setup-wrap${showSetup ? "" : " leaving"}`}>
          <div className="arcade-setup-clip">
            <Setup status={status.data} onChanged={refresh} onAddProgram={() => void addProgram()} />
          </div>
        </div>
      )}
      </div>

      <div className="page arcade-page">
      {unseenGame && (
        <div className="arcade-notice" role="status">
          <span>
            {unseenGame.title} didn't show up, so Digitify stayed open. If it's running, it plays as usual; play time isn't counted this time.
          </span>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={clearNotSeen}>
            <X size={15} />
          </button>
        </div>
      )}
      {notice && (
        <div className="arcade-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <X size={15} />
          </button>
        </div>
      )}
      {error && (
        <div className="arcade-notice error" role="alert">
          <CircleAlert size={16} /> <span>{error}</span>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={clearError}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* The collections and the games each come in as a screen does (D-178). */}
      {board === "collections" && (
        <div key="collections" className="arcade-stage">
          <CollectionsBoard games={games.data} onOpen={(id) => setBoard(id)} />
        </div>
      )}
      {board !== "collections" && (
      <div key={typeof board === "number" ? `collection-${board}` : "games"} className="arcade-stage">
      {canArrange && shown.length > 1 && <p className="arcade-hint">Drag the games into the order you like{view.current === "all" && !search.trim() && !collection ? "" : "; the others keep their places"}.</p>}

      {games.data && shown.length === 0 ? (
        <div className="empty arcade-empty">
          <Joystick size={40} strokeWidth={1.8} />
          <h2>{games.data.length === 0 ? "No games yet" : collection && !search.trim() ? "Nothing in this collection yet" : "No games here"}</h2>
          <p>
            {collection && games.data.length > 0 && !search.trim()
              ? collection.dynamic
                ? "No game passes its filters right now. Edit filters to change them; games that pass later show up by themselves."
                : "Put games in it from a game's panel (Collections), or select several in Arcade and use Add to collection."
              : games.data.length === 0
              ? anyEmulator
                ? "Arcade looks in the game folders set up in your emulators, and in folders you add here. Check them in Configuration, then Look for games in its Folders & covers tab."
                : `Install an emulator Arcade knows (Configuration lists them) or games from a store (Steam, itch.io, Minecraft${onLinux ? ", Heroic or Lutris" : ", Epic Games, Xbox, GOG, Ubisoft Connect, the EA app, Battle.net or Amazon Games"}), point Arcade to your emulators in Configuration, or add a game by its program.`
              : "Nothing matches this console or search."}
          </p>
        </div>
      ) : (
        <GridDragProvider value={drag}>
          <div ref={gridRef} key={stageKey} className={`arcade-grid${selecting ? " selecting" : ""}${canArrange ? " arranging-in-place" : ""}${entering ? " entering" : ""}${bySection ? " by-section" : ""}`} style={{ ["--card" as string]: `${preferences.arcadeCardSize}px` }} {...(entering ? settle : {})}>
            {!bySection && !collection && <ViewHeading view={view.current} count={shown.length} folded={folded(`view:${view.current}`)} onFold={() => fold(`view:${view.current}`)} />}
            {shown.map((g, index) => (
              <Fragment key={g.id}>
                {bySection && (index === 0 || consoleKey(shown[index - 1]) !== consoleKey(g)) && (
                  <ConsoleHeading view={consoleKey(g)} count={sectionCounts.get(consoleKey(g)) ?? 0} folded={folded(`console:${consoleKey(g)}`)} onFold={() => fold(`console:${consoleKey(g)}`)} />
                )}
                {!(bySection ? folded(`console:${consoleKey(g)}`) : !collection && folded(`view:${view.current}`)) && <GameTile
                  index={index}
                  game={g}
                  running={!!status.data?.playing.includes(g.id)}
                  selecting={selecting}
                  checked={picked.has(g.id)}
                  onOpen={() => (selecting ? toggle(g.id) : setSelected(g.id))}
                  onPlay={() => void launch(g)}
                />}
              </Fragment>
            ))}
          </div>
        </GridDragProvider>
      )}
      </div>
      )}

      {selecting && (
        <BulkBar
          ids={[...picked]}
          total={shown.length}
          onSelectAll={() => setPicked(new Set(shown.map((g) => g.id)))}
          onClear={() => setPicked(new Set())}
          onDone={stopSelecting}
          onNotice={setNotice}
          onChanged={refresh}
          onFindCovers={() => setCovering((games.data ?? []).filter((g) => picked.has(g.id)))}
          games={games.data}
          inCollection={collection && !collection.dynamic ? collection.id : null}
        />
      )}
      {covering && (
        <CoverPicker
          games={covering}
          onClose={(summary) => {
            setCovering(null);
            if (summary) setNotice(summary);
          }}
        />
      )}
      </div>
      </div>
      {game && !selecting && <GamePanel game={game} playing={status.data?.playing ?? []} onClose={() => setSelected(null)} onPlay={() => void launch(game)} />}
    </div>
    </ArcadeSelect.Provider>
  );
}

/** A view's name over its games when they aren't sorted by console (D-183): "All games", "All Xbox games"… */
function viewName(view: ArcadeFilter): string {
  if (isMakerView(view)) return `All ${makerOfView(view).replace(/ consoles$/, "")} games`;
  return view === "all" ? "All games" : view === "all-pc" ? "All PC games" : view === "all-roms" ? "All ROM games" : view === "others" ? "All other PC games" : `All ${FILTER_LABELS[view]} games`;
}

/** A view's symbol beside its name. */
function ViewLogo({ view, size, className }: { view: ArcadeFilter; size: number; className: string }) {
  return view === "all" || view === "all-roms" || isMakerView(view) ? <Joystick size={size} className={className} aria-hidden /> : <LogoMark name={view === "others" || view === "all-pc" ? "pc" : view} size={size} className={className} />;
}

/** A collection's symbol in the list (D-203): Favorites' heart, Completed's badge, else a stack. */
function CollectionLogo({ id, size, className }: { id: number; size: number; className: string }) {
  const Icon = id === FAVORITES_ID ? Heart : id === COMPLETED_ID ? BadgeCheck : Layers;
  return <Icon size={size} className={className} aria-hidden />;
}

/** The headings folded away (D-284), while Digitify is open. */
const ARCADE_FOLDED = new Set<string>();

/** A heading over games that folds them away and back (D-284): a chevron, its symbol, its name, how many, and a line. */
function FoldHeading({ name, count, logo, folded, onFold }: { name: string; count: number; logo: ReactNode; folded: boolean; onFold: () => void }) {
  return (
    <div className="arcade-section" role="heading" aria-level={2}>
      <button type="button" className="arcade-section-fold" aria-expanded={!folded} title={folded ? `Show ${name}` : `Fold ${name}`} onClick={onFold}>
        <ChevronRight size={15} strokeWidth={2.6} className="section-chevron" aria-hidden />
        {logo}
        <span className="arcade-section-name">{name}</span>
        <span className="count">{count.toLocaleString()}</span>
      </button>
    </div>
  );
}

/** One line over a view's games when they aren't sorted by console (D-183). */
function ViewHeading({ view, count, folded, onFold }: { view: ArcadeFilter; count: number; folded: boolean; onFold: () => void }) {
  return <FoldHeading name={viewName(view)} count={count} logo={<ViewLogo view={view} size={18} className="arcade-section-logo" />} folded={folded} onFold={onFold} />;
}

/** A console's or launcher's heading in the Console sort (D-149). */
function ConsoleHeading({ view, count, folded, onFold }: { view: ArcadeFilter; count: number; folded: boolean; onFold: () => void }) {
  return <FoldHeading name={FILTER_LABELS[view]} count={count} logo={<LogoMark name={view === "others" ? "pc" : view} size={18} className="arcade-section-logo" />} folded={folded} onFold={onFold} />;
}

/** The makers whose consoles share one view menu (D-121). */
/** The views in their order, a maker's consoles together in one menu where it has two or more. */
function viewItems(filters: ArcadeFilter[]): (ArcadeFilter | { maker: string; filters: ArcadeFilter[] })[] {
  const out: (ArcadeFilter | { maker: string; filters: ArcadeFilter[] })[] = [];
  for (const filter of filters) {
    const maker = CONSOLE_MAKERS.find(([, keys]) => keys.includes(filter));
    const together = maker ? filters.filter((f) => maker[1].includes(f)) : [];
    if (!maker || together.length < 2) out.push(filter);
    else if (together[0] === filter) out.push({ maker: maker[0], filters: together });
  }
  return out;
}

/** A maker's consoles in one view button (D-121): it opens their list; the one chosen shows on it. */
function MakerMenu({ maker, filters, current, onChoose, count }: { maker: string; filters: ArcadeFilter[]; current: ArcadeFilter; onChoose: (filter: ArcadeFilter) => void; count: ((filter: ArcadeFilter) => number) | null }) {
  // Its consoles all at once (D-205), at the top of its menu.
  const all = MAKER_VIEWS[maker];
  const chosen = filters.includes(current) || current === all ? current : null;
  const total = count ? filters.reduce((n, f) => n + count(f), 0) : null;
  const allLabel = maker === "More consoles" ? "All more consoles" : `All ${maker.replace(/ consoles$/, "")} consoles`;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-pressed={!!chosen} className="maker-view">
          {chosen === all ? `${maker} · All` : chosen ? `${maker} · ${FILTER_LABELS[chosen]}` : maker}
          {count && <span className="count">{(chosen && chosen !== all ? count(chosen) : total!).toLocaleString()}</span>}
          <ChevronDown size={13} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu maker-menu" align="start" sideOffset={8}>
          {all && (
            <>
              <DropdownMenu.Item className="menu-item maker-menu-all" onSelect={() => onChoose(all)}>
                <Layers size={16} className="setup-logo" aria-hidden />
                <span className="maker-menu-name">{allLabel}</span>
                {count && <span className="muted">{total!.toLocaleString()}</span>}
                {current === all && <Check size={15} aria-label="Shown" />}
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="menu-separator" />
            </>
          )}
          {filters.map((filter) => (
            <DropdownMenu.Item key={filter} className="menu-item" onSelect={() => onChoose(filter)}>
              <LogoMark name={filter} className="setup-logo" />
              <span className="maker-menu-name">{FILTER_LABELS[filter]}</span>
              {count && <span className="muted">{count(filter).toLocaleString()}</span>}
              {filter === current && <Check size={15} aria-label="Shown" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * Arcade's views in one row (D-109): with many consoles it scrolls sideways (the wheel, a drag of
 * the trackpad, or the arrows at its ends) instead of growing, so it never pushes the tools beside
 * it off the page; the view chosen is always scrolled into sight.
 */
function ViewStrip({ filters, current, onChoose, games }: { filters: ArcadeFilter[]; current: ArcadeFilter; onChoose: (filter: ArcadeFilter) => void; games: ArcadeGame[] | undefined }) {
  const strip = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ left: false, right: false });
  const target = useRef<number | null>(null);
  const measure = () => {
    const el = strip.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEnds((was) => (was.left === left && was.right === right ? was : { left, right }));
  };
  // Measured again after every change (D-159), and then every frame for a moment after it (D-161):
  // a view's name changing ("Nintendo · GameCube" back to "Nintendo"), the tools moving to or from
  // its line, the window changing, or anything settling a little later; so an arrow never shows
  // when everything fits, not even for a moment (a wrong frame stays under its fade-in).
  const watching = useRef({ until: 0, frame: 0 });
  const watch = () => {
    const w = watching.current;
    w.until = performance.now() + 1500;
    if (w.frame) return;
    const tick = () => {
      measure();
      w.frame = performance.now() < w.until ? requestAnimationFrame(tick) : 0;
    };
    w.frame = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(watching.current.frame), []);
  useLayoutEffect(() => {
    measure();
    watch();
  });
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    measure();
    const changed = () => {
      measure();
      watch();
    };
    // From the next frame (watch measures every frame): measuring inside the observer would show or
    // hide an arrow in the middle of the browser's layout, and it would warn of a resize loop.
    const observer = new ResizeObserver(watch);
    observer.observe(el);
    if (el.parentElement) observer.observe(el.parentElement);
    for (const child of Array.from(el.children)) observer.observe(child);
    window.addEventListener("resize", changed);
    el.addEventListener("transitionend", changed);
    // The wheel scrolls the row sideways.
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      el.scrollBy({ left: event.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", changed);
      el.removeEventListener("transitionend", changed);
      el.removeEventListener("wheel", onWheel);
    };
  }, [filters.join(",")]);
  useEffect(() => {
    target.current = null;
    // The chosen view into sight: only the row scrolls, sideways (D-165).
    const el = strip.current;
    const pressed = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && pressed) {
      const box = pressed.getBoundingClientRect();
      const row = el.getBoundingClientRect();
      const pad = 40;
      if (box.left < row.left + pad) el.scrollBy({ left: box.left - row.left - pad, behavior: "smooth" });
      else if (box.right > row.right - pad) el.scrollBy({ left: box.right - row.right + pad, behavior: "smooth" });
    }
  }, [current]);
  const count = (filter: ArcadeFilter) => (games ?? []).filter((g) => !g.missing && inFilter(g, filter)).length;
  // Each click moves on from where the row is heading, so quick clicks during the glide all count.
  const page = (direction: 1 | -1) => {
    const el = strip.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const from = target.current ?? el.scrollLeft;
    const to = Math.max(0, Math.min(max, from + direction * el.clientWidth * 0.7));
    target.current = to;
    el.scrollTo({ left: to, behavior: "smooth" });
  };
  const settle = () => {
    // The glide is over once the row stops where it was heading.
    if (target.current != null && Math.abs((strip.current?.scrollLeft ?? 0) - target.current) < 2) target.current = null;
    measure();
  };
  return (
    <div className={`arcade-views${ends.left ? " more-left" : ""}${ends.right ? " more-right" : ""}`}>
      <button type="button" className={`round-btn arcade-views-arrow left${ends.left ? "" : " hidden"}`} aria-label="Earlier views" tabIndex={ends.left ? 0 : -1} aria-hidden={!ends.left} onClick={() => page(-1)}>
        <ChevronLeft size={16} strokeWidth={2.6} />
      </button>
      <div ref={strip} className="segmented" role="group" aria-label="Console" onScroll={settle} onWheel={() => (target.current = null)}>
        {viewItems(filters).map((item) =>
          typeof item === "string" ? (
            <button key={item} type="button" aria-pressed={current === item} onClick={() => onChoose(item)}>
              {FILTER_LABELS[item]}
              {/* How many games each view holds, as Library's sections show (D-099). */}
              {games && <span className="count">{count(item).toLocaleString()}</span>}
            </button>
          ) : (
            <MakerMenu key={item.maker} maker={item.maker} filters={item.filters} current={current} onChoose={onChoose} count={games ? count : null} />
          ),
        )}
      </div>
      <button type="button" className={`round-btn arcade-views-arrow right${ends.right ? "" : " hidden"}`} aria-label="More views" tabIndex={ends.right ? 0 : -1} aria-hidden={!ends.right} onClick={() => page(1)}>
        <ChevronRight size={16} strokeWidth={2.6} />
      </button>
    </div>
  );
}

/** How far over (or under) its box a game's name sits, the box's lift on hover included. */
const NAME_GAP = 12;
/** About how tall the label is (the name, a line, where it's from), to know if it fits over the box. */
const NAME_ROOM = 58;

/**
 * A game's name over its box while it's pointed at or reached with the keyboard (D-339), as launchers
 * show it; under a line, its store or console and the time played (D-350): nothing under the box.
 * It's drawn over everything, so the row above or the page's edge never cuts it, and under the box
 * where there's no room over it.
 */
function NameOverBox({ name, detail, box }: { name: string; detail: string; box: HTMLElement }) {
  const [place, setPlace] = useState<{ left: number; top: number; under: boolean } | null>(null);
  useLayoutEffect(() => {
    const rect = box.getBoundingClientRect();
    const roof = box.closest(".arcade-page, .page")?.getBoundingClientRect().top ?? 0;
    const under = rect.top - NAME_GAP - NAME_ROOM < Math.max(0, roof);
    setPlace({ left: rect.left + rect.width / 2, top: under ? rect.bottom + NAME_GAP - 4 : rect.top - NAME_GAP, under });
  }, [box]);
  if (!place) return null;
  return createPortal(
    <div className={`game-name-over${place.under ? " under" : ""}`} role="tooltip" style={{ left: place.left, top: place.top }}>
      <strong>{name}</strong>
      <span className="game-name-line" aria-hidden />
      <span className="game-name-detail">{detail}</span>
    </div>,
    document.body,
  );
}

export function GameTile({ game, index, running, selecting, checked, onOpen, onPlay }: { game: ArcadeGame; index: number; running: boolean; selecting: boolean; checked: boolean; onOpen: () => void; onPlay: () => void }) {
  const drag = useGridDragProps(game.id);
  const allGames = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames }).data;
  const frame = useRef<HTMLDivElement>(null);
  // The name shows while the box is pointed at or reached with the keyboard; a press, a drag or a
  // scroll puts it away.
  const [named, setNamed] = useState(false);
  useEffect(() => {
    if (!named) return;
    const away = () => setNamed(false);
    document.addEventListener("scroll", away, { capture: true, passive: true });
    window.addEventListener("blur", away);
    return () => {
      document.removeEventListener("scroll", away, { capture: true });
      window.removeEventListener("blur", away);
    };
  }, [named]);
  return (
    <div className={`arcade-tile${running ? " running" : ""}${checked ? " checked" : ""}`} data-platform={game.platform} data-game-id={game.id} style={{ ["--i" as string]: index, ["--aspect" as string]: gameAspect(game) }} {...drag}>
      <div
        ref={frame}
        className="arcade-tile-frame"
        onPointerEnter={(event) => event.pointerType !== "touch" && setNamed(true)}
        onPointerLeave={() => setNamed(false)}
        onPointerDown={() => setNamed(false)}
        onFocus={(event) => event.target.matches(":focus-visible") && setNamed(true)}
        onBlur={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setNamed(false)}
      >
        {named && frame.current && <NameOverBox name={game.title} detail={game.playSeconds > 0 ? `${consoleOf(game)} · ${playTime(game.playSeconds)}` : consoleOf(game)} box={frame.current} />}
        <button
          type="button"
          className="arcade-tile-art"
          style={{ aspectRatio: gameAspect(game) }}
          onClick={onOpen}
          aria-label={game.playSeconds > 0 ? `${game.title}, ${consoleOf(game)}, ${playTime(game.playSeconds)}` : `${game.title}, ${consoleOf(game)}`}
          aria-pressed={selecting ? checked : undefined}
          data-blip
        >
          <GameArt>
            <GameCover game={game} />
            {/* Selecting, the check takes the badge's corner (D-339), so nothing moves aside. */}
            {!selecting && <GameBadge game={game} />}
            <GameMarks game={game} />
          </GameArt>
          {selecting && <span className={`card-check${checked ? " on" : ""}`} aria-hidden>{checked && <Check size={15} strokeWidth={3.2} />}</span>}
        </button>
        {/* Play along the bottom, the quick menu at the top left (D-185). */}
        {!selecting && <GameQuick game={game} running={running} onPlay={onPlay} games={allGames} onDetails={onOpen} />}
      </div>
    </div>
  );
}
