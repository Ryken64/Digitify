import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronLeft, Gamepad2, LogOut, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { timeOfDay, useMinute } from "../../lib/clock";
import { api } from "../../lib/api";
import { bigPictureActive, exitBigPicture, focusFirst, introShown, introWaits, moveFocus } from "../../lib/bigpicture";
import { inFront } from "../../lib/front";
import { act, simulatePad, usePad, useSticks, type PadAction } from "../../lib/gamepad";
import { Logo } from "../../components/common";
import { Marquee } from "../../components/Marquee";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePreferences } from "../../lib/preferences";
import { libraryChanged, useDashboard } from "../../lib/queries";
import { useProfile } from "../profile/data";
import { ProfileAvatar } from "../profile/Picture";
import { useArcade } from "../arcade/shared";
import { ArcadeSection } from "./ArcadeSection";
import { CastHints, CastPage, CastPill } from "./CastPage";
import { CubeMenu, cubeSide, setCubeSide } from "./CubeMenu";
import { Cursor, forgetMouse } from "./Cursor";
import { faceOf, stage } from "./gl/stage";
import { SECTIONS, type Section } from "./gl/sections";
import { MouseGlyph, StickGlyph } from "../../components/InputGlyph";
import { useInput } from "../../lib/input";
import { isTyping } from "../../lib/shortcuts";
import { letterOf, LETTERS } from "./keys";
import { Button, Hint, STAGE, tell, useCameFrom, useController, useGo, useLayered, usePlace, useTold } from "./kit";
import { DiscPill } from "./DiscsSection";
import { HomeSection } from "./HomeSection";
import { chosenAgain, leftAt, rememberChosen, useHere } from "./left";
import { LibrarySection } from "./LibrarySection";
import { MusicSection, musicScope } from "./MusicSection";
import { GamePage, ItemPage } from "./OnePage";
import { OnlinePage } from "./OnlinePage";
import { OptionsSection } from "./OptionsSection";
import { ProfileSection } from "./ProfileSection";
import { QuickMenu } from "./QuickMenu";
import { forgetSearch, SearchSection } from "./SearchSection";
import { allowSounds, bpSound, quietly } from "./sounds";
import { Pane, StageHost, Thing, useWorn } from "./Stage";

type BigPictureScreen = "home" | "library" | "item" | "search" | "online" | "cast" | "arcade" | "music" | "game" | "achievements" | "year" | "profile" | "options" | "controller";
export interface BigPictureSearch {
  /** Without one, the cube: Big Picture's main menu. */
  screen?: BigPictureScreen;
  scope?: string;
  id?: number;
}

/** The section each screen is in; an item says its own (a song is Music's). */
const SECTION: Record<BigPictureScreen, Section | null> = {
  home: "home",
  library: "library",
  item: null,
  online: null,
  cast: null,
  search: "search",
  arcade: "arcade",
  game: "arcade",
  music: "music",
  profile: "profile",
  achievements: "profile",
  year: "profile",
  options: "options",
  controller: "options",
};
/** The screens B leaves for the cube, when they weren't opened from another one. */
const ROOTS: BigPictureScreen[] = ["home", "library", "arcade", "music", "profile", "achievements", "year", "options", "controller", "search"];
/** The screens with parts along their top: they stay as one goes from one part to the next. */
const PARTS: Partial<Record<BigPictureScreen, string>> = { library: "library", arcade: "arcade", music: "music", profile: "profile", achievements: "profile", year: "profile", options: "options", controller: "options" };
/** Where the panel at the bottom says what's chosen. */
const TOLD: BigPictureScreen[] = ["home", "library", "arcade", "music", "search"];

/** The music playing, at the top: its cover and name open Now playing (D-072). */
function MusicPill({ quiet }: { quiet: boolean }) {
  const music = useMusic();
  const go = useGo();
  if (!music.active || !music.current || quiet) return null;
  const { title, artist, album, coverKey, coverView } = music.current;
  return (
    <div className="bp-now" role="group" aria-label="Music">
      <Pane radius="round" full={0.16} thick={12} quiet />
      <button type="button" className="bp-now-open" data-bp-focus aria-label="Open Now playing" onClick={() => go({ screen: "music", scope: "now" })}>
        <Pane radius="round" full={0} thick={6} alpha={0.5} />
        <Thing spec={{ id: "now", kind: "disc", aspect: 1, print: { key: coverKey, title, icon: "music", view: coverView }, spinning: !music.paused, flat: true }} />
        <span className="bp-now-text">
          <strong>
            <Marquee text={title} />
          </strong>
          <span>{[artist, album].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
      <Button round icon={<SkipBack />} label="Previous track" onPress={music.previous} />
      <Button round icon={music.paused ? <Play /> : <Pause />} label={music.paused ? "Play" : "Pause"} onPress={music.toggle} />
      <Button round icon={<SkipForward />} label="Next track" onPress={music.next} />
    </div>
  );
}

function Clock() {
  return <span className="bp-clock">{timeOfDay(useMinute())}</span>;
}

/** What's chosen, said across the bottom: its name, what it is and how far along. */
function Told() {
  const info = useTold();
  return (
    <aside className={`bp-told${info ? " on" : ""}`} aria-live="off">
      {info && (
        <>
          <Pane radius={24} full={0.16} thick={20} quiet />
          <div className="bp-told-main">
            <strong className="bp-told-title">
              <Marquee text={info.title} />
            </strong>
            <span className="bp-told-facts">
              {info.favorite && <span className="bp-mark heart" aria-label="Favorite" />}
              {info.completed && (
                <span className="bp-told-done">
                  <span className="bp-mark check" aria-hidden /> {info.completed}
                </span>
              )}
              {info.facts?.filter(Boolean).map((fact, i) => <span key={i}>{fact}</span>)}
              {info.rating ? (
                <span className="bp-stars" aria-label={`Your rating: ${info.rating} of 5`}>
                  {"★".repeat(info.rating)}
                  <i>{"★".repeat(5 - info.rating)}</i>
                </span>
              ) : null}
            </span>
            {info.progress != null && info.progress > 0.01 && info.progress < 0.999 && (
              <span className="bp-told-line" aria-hidden>
                <i style={{ width: `${Math.round(info.progress * 100)}%` }} />
              </span>
            )}
          </div>
          {info.figure && (
            <div className="bp-told-figure">
              <b>{info.figure[0]}</b>
              <span>{info.figure[1]}</span>
            </div>
          )}
        </>
      )}
    </aside>
  );
}

/** The covers the little cubes wear: the library's and Arcade's, mixed. */
function useCovers() {
  const dashboard = useDashboard();
  const { games } = useArcade();
  const keys = useMemo(() => {
    const items = Object.values(dashboard.data?.tileCovers ?? {}).flatMap((covers) => covers.map((cover) => cover.key));
    const played = [...(games.data ?? [])].filter((game) => game.coverKey).sort((a, b) => b.playSeconds - a.playSeconds).slice(0, 48).map((game) => game.coverKey!);
    const mixed: string[] = [];
    for (let i = 0; i < Math.max(items.length, played.length); i++) for (const list of [played, items]) if (list[i] && !mixed.includes(list[i])) mixed.push(list[i]);
    return mixed.slice(0, 64);
  }, [dashboard.data, games.data]);
  useWorn(keys);
}

/** While a game plays in front, the graphics card is all its own: nothing's drawn until Digitify is back in front. */
function useRestInGames() {
  const { status } = useArcade();
  const playing = !!status.data?.playing.length;
  useEffect(() => {
    if (!playing) return;
    const look = () => stage.hold(!inFront.get());
    look();
    const off = inFront.subscribe(look);
    return () => {
      off();
      stage.hold(false);
    };
  }, [playing]);
}

/** What goes on while its key is held: tabs, skipping. */
const STEPS: (PadAction | "rs")[] = ["lb", "rb", "lt", "rt"];

/**
 * `/bp`: Big Picture (D-025, reimagined in D-390): a console's own system on the TV, apart from the regular
 * app. Its main menu is a cube of glass with a section on each side; what the library holds is there as the
 * things it is, in three dimensions, and the controller, a cursor or the mouse moves through it.
 */
export function BigPicturePage() {
  const search = useSearch({ from: "/bp" }) as BigPictureSearch;
  const screen = search.screen;
  const navigate = useNavigate();
  const go = useGo();
  const music = useMusic();
  const { preferences } = usePreferences();
  const { kind } = useController();
  const input = useInput();
  const profile = useProfile();
  const queryClient = useQueryClient();
  // View marks as a favorite only what can be one.
  const lovable = useTold()?.favorite !== undefined;
  const main = useRef<HTMLElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const inCube = useRef<((action: PadAction) => boolean) | null>(null);
  const [menu, setMenu] = useState(false);
  // The quick menu, or a day of the calendar: what's open over the page.
  const layered = useLayered();
  const from = useCameFrom();
  const cursor = preferences.bigPicture.navigation === "cursor";
  // The startup, when Big Picture was just entered (D-070).
  const [boot, setBoot] = useState(() => {
    // Just entered, the cube is on Home, whatever side it was left on (D-404).
    if (introWaits()) setCubeSide("home");
    return introWaits() && preferences.bigPicture.intro && !search.screen;
  });
  useEffect(introShown, []);
  // Once: from a section, one comes back to the cube.
  useEffect(() => {
    if (screen) setBoot(false);
  }, [screen]);
  const place = usePlace();
  const section: Section | null = screen ? (SECTION[screen] ?? (place.section === "music" ? "music" : "library")) : null;
  useCovers();
  useRestInGames();
  allowSounds(preferences.interfaceSounds);

  useEffect(
    () => () => {
      // Left for the regular app; not for a reader or the player, which come back here.
      if (bigPictureActive()) return;
      stage.close();
      forgetMouse();
    },
    [],
  );
  useEffect(() => stage.over(layered), [layered]);

  // The cube goes to its corner in a section, to the middle on the menu.
  useLayoutEffect(() => {
    if (section) {
      stage.corner(section);
      if (section !== "search") setCubeSide(faceOf(section));
    }
  }, [section]);

  // Which screen this is.
  const focusKey = `${screen ?? "menu"}:${search.scope ?? ""}:${search.id ?? ""}`;
  const key = (screen && PARTS[screen]) ?? focusKey;
  const last = useRef<HTMLElement | null>(null);
  const here = useHere();
  const hereNow = useRef(here);
  hereNow.current = here;

  // The selection never disappears: it's a class (not :focus, which goes when the window loses focus),
  // which the stage follows, and if what's chosen goes away, the selection comes back nearby.
  useEffect(() => {
    const onIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (!shell.current?.contains(target) || !target.matches("[data-bp-focus]")) return;
      const before = last.current;
      before?.classList.remove("bp-selected");
      target.classList.add("bp-selected");
      last.current = target;
      if (screen && main.current?.contains(target)) rememberChosen(hereNow.current, main.current, target);
      tell(target);
      if (!target.matches(":hover") && before && screen) {
        const [a, b] = [before.getBoundingClientRect(), target.getBoundingClientRect()];
        bpSound("move", { up: b.top < a.top - 20, at: ((b.left + b.width / 2) / window.innerWidth) * 2 - 1 });
      } else if (screen) bpSound("move", { at: ((target.getBoundingClientRect().left + target.offsetWidth / 2) / window.innerWidth) * 2 - 1 });
    };
    const onOut = () =>
      window.setTimeout(() => {
        if (cursor || layered || !shell.current) return;
        const active = document.activeElement;
        if (active && active !== document.body && shell.current.contains(active)) return;
        // In a dialog of the regular app's, open over Big Picture (D-368): the selection is there.
        if (active?.closest('[role="dialog"]')) return;
        const was = last.current;
        if (was?.isConnected && was.getBoundingClientRect().width > 0) quietly(() => was.focus({ preventScroll: true }));
      }, 0);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, [cursor, layered, screen]);

  // A new screen selects its first (or marked) thing once it's there, and one come back to, what it had; a
  // tab picked keeps the selection. After the effect above, which hears of it.
  useEffect(() => {
    if (!screen) return;
    let tries = 0;
    let timer = 0;
    const was = leftAt(here);
    const again = () => {
      if (!was || !main.current) return true;
      const chosen = was.chosen && chosenAgain(main.current, was.chosen);
      const area = main.current.querySelector<HTMLElement>('[data-bp-scroll="y"]');
      if (was.chosen && !cursor ? !chosen : was.down && area && area.scrollHeight - area.clientHeight < was.down - 2) return false;
      if (area && was.down) stage.scroll(area, was.down - area.scrollTop, { instant: true });
      if (chosen && !cursor) {
        quietly(() => chosen.focus({ preventScroll: true }));
        stage.bring(chosen, { instant: true });
      }
      return true;
    };
    const select = () => {
      const active = document.activeElement;
      const kept = active instanceof HTMLElement && main.current?.contains(active) && !active.hasAttribute("data-bp-tab");
      if (kept || !main.current) return;
      if (tries < 12 && !again()) {
        tries++;
        timer = window.setTimeout(select, 80);
        return;
      }
      if (cursor || main.current.contains(document.activeElement)) return;
      const first = main.current.querySelector<HTMLElement>(".bp-under [data-bp-autofocus], [data-bp-autofocus]");
      if (first) choose(first.closest(".bp-under") ?? main.current);
      else if (tries++ < 12) {
        // What it holds is still coming.
        timer = window.setTimeout(select, 80);
      } else choose(main.current);
    };
    const choose = (root: ParentNode) => quietly(() => focusFirst(root, STAGE));
    // What the cursor will choose here isn't there yet, and what it had isn't any more.
    if (cursor) tell(null);
    if (was) select();
    else timer = window.setTimeout(select, 60);
    return () => window.clearTimeout(timer);
    // `here` is this screen's own as long as it's shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, cursor, screen]);

  // The right stick scrolls, quickly: up and down the page, and sideways along the selected row, or
  // turns what's large on it.
  useSticks((sticks, dt) => {
    if (cursor || layered) return;
    const area = main.current?.querySelector<HTMLElement>('[data-bp-scroll="y"]');
    if (sticks.ry && area) stage.scroll(area, sticks.ry * 2100 * dt);
    if (sticks.rx) {
      const row = last.current?.closest<HTMLElement>('[data-bp-scroll="x"]');
      if (!row || !stage.scroll(row, sticks.rx * 2100 * dt)) stage.turn(sticks.rx * 4.2 * dt);
    }
  });

  // Back where this was opened from: into the cube, on its side, or the screen before. One opened some
  // other way (from the regular app) goes to the cube if it's a section's first.
  const toCube = from ? from === "cube" : !!screen && ROOTS.includes(screen) && !search.scope?.includes(":");
  const back = () => {
    if (!screen) {
      setMenu(true);
      return;
    }
    bpSound("back");
    if (toCube && !from) {
      go({}, "cube", true);
      return;
    }
    stage.pass(toCube ? "cube" : "back");
    window.history.back();
  };
  const openChosen = () => {
    const active = screen ? (document.activeElement as HTMLElement | null) : document.querySelector<HTMLElement>(".bp-cube-in");
    if (!active || active === document.body) return;
    if (screen && !active.hasAttribute("data-bp-quiet")) bpSound("press");
    stage.pressed(active);
    active.click();
  };
  /** A click on one of the buttons named along the bottom does what the controller's does (D-401). Open is for what was pointed at last. */
  const press = (action: PadAction) => {
    if (action !== "accept") act(action);
    else if (!inCube.current?.(action)) openChosen();
  };
  usePad((action: PadAction) => {
    if (layered) return;
    if (inCube.current?.(action)) return true;
    switch (action) {
      case "up":
      case "down":
      case "left":
      case "right": {
        // With the cursor on, only the cursor selects (the stick moves it; the D-pad does nothing).
        if (cursor) return true;
        const area = main.current?.querySelector<HTMLElement>('[data-bp-scroll="y"]');
        // With nothing more that way, up and down scroll the page, so what's after the last shows (D-184).
        const further = shell.current && moveFocus(shell.current, action, undefined, STAGE);
        if (!further && !((action === "up" || action === "down") && area && stage.scroll(area, (action === "down" ? 1 : -1) * window.innerHeight * 0.6))) bpSound("no");
        break;
      }
      case "accept": {
        // In cursor mode A clicks where the cursor is (the cursor handles it).
        if (cursor) return;
        openChosen();
        break;
      }
      case "back":
        back();
        break;
      case "y":
        // On the search screen, X and Y belong to the keyboard.
        if (screen === "search") return;
        bpSound("enter", { section: "search" });
        if (!screen) stage.cube.enter();
        forgetSearch();
        go({ screen: "search" }, screen ? "deeper" : "cube");
        break;
      case "x":
        // The online player and the casting play and pause their own media with X.
        if (screen === "search" || screen === "online" || screen === "cast" || !music.active) return;
        bpSound(music.paused ? "on" : "off");
        music.toggle();
        break;
      case "select": {
        // View / Create: the selected item or game becomes a favorite, or stops being one (D-055).
        const tile = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-item], [data-game]");
        if (!tile) return;
        const favorite = !tile.hasAttribute("data-favorite");
        bpSound(favorite ? "love" : "unlove");
        if (favorite) stage.sparks(tile.querySelector<HTMLElement>(".bp-one-art") ?? tile, "heart", "#ff3d6e");
        if (tile.dataset.item) void api.itemSetFavorite(Number(tile.dataset.item), favorite).then(() => libraryChanged(queryClient));
        else if (tile.dataset.game) void api.arcadeSetFavorite(Number(tile.dataset.game), favorite).then(() => queryClient.invalidateQueries({ queryKey: ["arcade-games"] }));
        break;
      }
      case "start":
      case "guide":
        bpSound("menu");
        setMenu(true);
        break;
      default:
        return;
    }
    return true;
  });
  // A mouse's or the cursor's press gives on the stage, too.
  useEffect(() => {
    const down = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-bp-focus]") : null;
      if (!target || !shell.current?.contains(target)) return;
      if (screen && !target.hasAttribute("data-bp-quiet")) bpSound("press");
      stage.pressed(target);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [screen]);

  // A keyboard works as the controller does: the arrows move, Enter opens, Esc goes back, and letters do the rest. With a dialog of
  // the regular app's open, Esc closes only that (D-368): whether one was open is noted before it hears it.
  const dialogAtEsc = useRef(false);
  useEffect(() => {
    const note = (event: KeyboardEvent) => {
      if (event.key === "Escape") dialogAtEsc.current = !!document.querySelector('.dialog[role="dialog"][data-state="open"]');
    };
    window.addEventListener("keydown", note, true);
    return () => window.removeEventListener("keydown", note, true);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const typing = event.target instanceof HTMLInputElement && event.target.type !== "range";
      const arrow = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as Record<string, PadAction>)[event.key];
      if (arrow && !(typing && (arrow === "left" || arrow === "right")) && !document.querySelector('.dialog[role="dialog"][data-state="open"]')) {
        event.preventDefault();
        simulatePad(arrow);
      } else if (event.key === "Escape" && !dialogAtEsc.current) {
        event.preventDefault();
        simulatePad("back");
      } else if (screen !== "search" && !event.shiftKey && !isTyping(event) && !document.querySelector('.dialog[role="dialog"][data-state="open"]')) {
        // The rest of the controller's buttons have a letter each (D-413). Held, only what steps goes on.
        const action = LETTERS[letterOf(event)];
        if (!action || (event.repeat && !STEPS.includes(action))) return;
        event.preventDefault();
        if (action === "rs") {
          if (screen === "item" || screen === "game" || screen === "cast") stage.turnOver();
        } else simulatePad(action);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen]);

  // The readers and the player opened from here wear its color (D-392).
  const tint = (section && place.own) || SECTIONS[section ?? cubeSide()].color;
  useEffect(() => document.documentElement.style.setProperty("--bp-tint", tint), [tint]);

  const leave = () => void exitBigPicture(() => void navigate({ to: "/" }));
  const playing = screen === "music" && musicScope(search.scope, music.active) === "now";
  const discs = screen === "library" && !!search.scope?.startsWith("discs");
  const told = !!screen && TOLD.includes(screen) && !playing && !discs;
  const name = section ? SECTIONS[section].name : "Digitify";

  return (
    <div ref={shell} className={`bp${cursor ? " bp-cursor-mode" : ""}${layered ? " behind" : ""}`} data-section={section ?? "menu"} data-screen={screen ?? "menu"} style={{ ["--tint" as string]: tint }}>
      <StageHost>
        <header className="bp-top" data-bp-still>
          {screen ? (
            <button type="button" className="bp-section-name" data-bp-focus aria-label={`${name}: back to the menu`} onClick={() => { bpSound("back"); go({}, "cube"); }}>
              <Pane radius="round" full={0} thick={6} alpha={0} />
              <ChevronLeft className="bp-section-back" aria-hidden />
              <span>{name}</span>
            </button>
          ) : (
            <span className="bp-brand">
              <Logo size={40} />
              Digitify
            </span>
          )}
          <div className="bp-top-right">
            <DiscPill quiet={discs} />
            <CastPill quiet={screen === "cast"} />
            <MusicPill quiet={playing} />
            <span className={`bp-pad${kind ? " on" : ""}`} title={kind === "playstation" ? "PlayStation controller" : kind ? "Xbox controller" : "No controller"}>
              <Gamepad2 aria-label={kind ? "Controller connected" : "No controller"} />
            </span>
            <Clock />
            <button type="button" className="bp-me" data-bp-focus data-bp-quiet aria-label="Your profile" onClick={() => { bpSound("enter", { section: "profile" }); if (!screen) stage.cube.enter(); go({ screen: "profile" }, screen ? "deeper" : "cube"); }}>
              <Pane radius="round" full={0} thick={8} alpha={0.35} />
              {/* In its frame's shape and ring, as in the title bar outside Big Picture (D-366). */}
              <ProfileAvatar profile={profile.data} size={44} ring />
            </button>
            <Button round icon={<LogOut />} label="Exit Big Picture" onPress={leave} />
          </div>
        </header>
        <main ref={main} className={`bp-main${told ? " told" : ""}`} key={key}>
          {!screen && <CubeMenu boot={boot} pad={inCube} onMenu={() => setMenu(true)} />}
          {screen === "library" && <LibrarySection scope={search.scope} />}
          {screen === "arcade" && <ArcadeSection scope={search.scope} />}
          {screen === "home" && <HomeSection />}
          {screen === "item" && search.id != null && <ItemPage key={search.id} id={search.id} />}
          {screen === "search" && <SearchSection />}
          {screen === "online" && search.id != null && <OnlinePage id={search.id} />}
          {screen === "cast" && <CastPage />}
          {screen === "music" && <MusicSection scope={search.scope} />}
          {screen === "game" && search.id != null && <GamePage key={search.id} id={search.id} />}
          {(screen === "profile" || screen === "achievements" || screen === "year") && <ProfileSection screen={screen} year={search.id ?? new Date().getFullYear()} />}
          {(screen === "options" || screen === "controller") && <OptionsSection screen={screen} />}
        </main>
        {told && <Told />}
        <footer className="bp-hints" data-bp-still>
          {cursor && (
            <span>
              {input === "pad" ? <StickGlyph stick="ls" /> : <MouseGlyph of="move" />} Point
            </span>
          )}
          {!screen && (cursor ? <Hint of={["lb", "rb"]} label="Turn the cube" onPress={press} /> : <Hint of={input === "pad" ? ["right"] : ["left", "right"]} glyph={input === "pad" ? <StickGlyph stick="ls" /> : undefined} label="Turn the cube" onPress={press} />)}
          {screen === "online" && (
            <>
              <Hint of={["x"]} label="Play / pause" onPress={press} />
              <Hint of={["lb", "rb"]} label="10 seconds" onPress={press} />
            </>
          )}
          {screen === "cast" && <CastHints onPress={press} />}
          {screen && PARTS[screen] && !(playing && music.active) && <Hint of={["lb", "rb"]} label={screen === "arcade" ? "Consoles" : screen === "library" ? "Categories" : "Parts"} onPress={press} />}
          {playing && music.active && (
            <>
              <Hint of={["lb", "rb"]} label="Skip" onPress={press} />
              <Hint of={["lt", "rt"]} label="10 seconds" onPress={press} />
            </>
          )}
          {screen === "search" && (
            <>
              <Hint of={["x"]} label="Delete" keys={["Backspace"]} onPress={press} />
              <Hint of={["y"]} label="Space" keys={["Space"]} onPress={press} />
            </>
          )}
          {(screen === "item" || screen === "game") && <Hint of={["rs"]} label="Turn it" onPress={() => stage.turnOver()} />}
          {music.active && screen !== "online" && screen !== "cast" && screen !== "search" && <Hint of={["x"]} label={music.paused ? "Play" : "Pause"} onPress={press} />}
          {(screen === "item" || screen === "game" || (told && lovable)) && <Hint of={["select"]} label="Favorite" onPress={press} />}
          {screen !== "search" && <Hint of={["y"]} label="Search" onPress={press} />}
          <Hint of={["start"]} label="Quick menu" onPress={press} />
          {screen && <Hint of={["back"]} label={toCube ? "The cube" : "Back"} onPress={press} />}
          <Hint of={["accept"]} label={screen ? "Open" : "Enter"} onPress={press} />
        </footer>
        {menu && <QuickMenu inMenu={!screen} atHome={screen === "home"} atDiscs={discs} atCast={screen === "cast"} onClose={() => setMenu(false)} onLeave={leave} />}
      </StageHost>
      {/* In selection mode the mouse still gets Big Picture's round cursor (the selection stays the controller's). */}
      <Cursor key={cursor ? "cursor" : "mouse"} speed={preferences.bigPicture.cursorSpeed} mouseOnly={!cursor} />
    </div>
  );
}
