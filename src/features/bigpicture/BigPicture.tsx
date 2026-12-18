import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { CalendarHeart, Gamepad2, House, LibraryBig, LogOut, MousePointer2, Pause, Play, Search, Settings2, SkipBack, SkipForward, X, Joystick, Music, VolumeOff, Clapperboard } from "lucide-react";
import { timeOfDay, useMinute } from "../../lib/clock";
import { api } from "../../lib/api";
import { exitBigPicture, focusFirst, moveFocus, takeIntro } from "../../lib/bigpicture";
import { ambientEngine } from "../../lib/ambient/engine";
import { BigPictureIntro } from "./Intro";
import { NowPlayingScreen } from "./NowPlayingScreen";
import { controllerKind, onControllerChange, usePad, useSticks, type PadAction, buttonNames } from "../../lib/gamepad";
import { Cursor } from "./Cursor";
import { OnlineScreen } from "./OnlineScreen";
import { ArcadeScreen } from "../arcade/ArcadeScreen";
import { AchievementsList, YearReviewBody } from "../home/YearViews";
import { useAmbient } from "../../lib/ambient/AmbientProvider";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePreferences } from "../../lib/preferences";
import { libraryChanged, useLibraryScope } from "../../lib/queries";
import { BpProfileScreen } from "../profile/BpProfile";
import { ControllerScreen } from "./ControllerScreen";
import { useProfile } from "../profile/data";
import { ProfileAvatar } from "../profile/Picture";
import { Cover } from "../../components/common";
import { HomeScreen } from "./BpHome";
import { LibraryScreen } from "./BpLibrary";
import { GameScreen, ItemScreen } from "./BpItem";
import { SearchScreen } from "./BpSearch";

/** Your picture in Big Picture's top bar (D-149). */
function BpAvatar() {
  const profile = useProfile();
  // In its frame's shape and ring, as in the title bar outside Big Picture (D-366).
  return <ProfileAvatar profile={profile.data} size={44} ring />;
}

type BigPictureScreen = "home" | "library" | "item" | "search" | "online" | "arcade" | "music" | "game" | "achievements" | "year" | "profile" | "controller";
export interface BigPictureSearch {
  screen?: BigPictureScreen;
  scope?: string;
  id?: number;
}

/** Button names as printed on the controller in use. */
function useButtons() {
  const [kind, setKind] = useState(controllerKind);
  useEffect(() => onControllerChange(() => setKind(controllerKind())), []);
  // As set up in Settings › Controller (D-183): the names chosen, the actions on their buttons.
  const { preferences } = usePreferences();
  return { ...buttonNames(preferences.controller), kind };
}

function Clock() {
  return <span className="bp-clock">{timeOfDay(useMinute())}</span>;
}

/** Achievements in Big Picture (D-120): the same list, on Big Picture's screen. */
function AchievementsScreen() {
  return (
    <div className="bp-achievements">
      <AchievementsList />
    </div>
  );
}

/** "Your year" in Big Picture (D-120). */
function YearScreen({ year }: { year: number }) {
  return (
    <div className="bp-year year-review viz-root">
      <h2 className="year-title">
        <CalendarHeart size={26} aria-hidden /> Your {year} in Digitify
      </h2>
      <YearReviewBody year={year} />
    </div>
  );
}

/** The menu on Start or the Xbox / PS button: navigation mode, cursor speed, leaving. */
function Menu({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const ambient = useAmbient();
  const { preferences, update } = usePreferences();
  const ref = useRef<HTMLDivElement>(null);
  const bp = preferences.bigPicture;
  useEffect(() => {
    if (ref.current && bp.navigation !== "cursor") focusFirst(ref.current);
  }, []);
  const cursor = bp.navigation === "cursor";
  usePad((action) => {
    if (action === "back" || action === "start" || action === "guide") onClose();
    else if (action === "up" || action === "down" || action === "left" || action === "right") {
      if (!cursor && ref.current) moveFocus(ref.current, action);
    } else if (action === "accept") {
      // In cursor mode A goes on to the cursor, which clicks what it points at.
      if (cursor) return;
      (document.activeElement as HTMLElement | null)?.click();
    }
    return true;
  });
  return (
    <div className="bp-menu-backdrop" onClick={onClose}>
      <div ref={ref} className="bp-menu" role="dialog" aria-label="Big Picture menu" onClick={(event) => event.stopPropagation()}>
        <h2>Big Picture</h2>
        <button type="button" className="bp-button" data-bp-focus data-bp-autofocus onClick={onClose}>
          <Play size={22} /> Resume
        </button>
        <div className="bp-menu-setting">
          <span>Move around with</span>
          <div className="bp-choice">
            <button type="button" className="bp-button" data-bp-focus aria-pressed={bp.navigation === "focus"} onClick={() => update((c) => ({ bigPicture: { ...c.bigPicture, navigation: "focus" } }))}>
              <Gamepad2 size={22} /> Selection
            </button>
            <button type="button" className="bp-button" data-bp-focus aria-pressed={bp.navigation === "cursor"} onClick={() => update((c) => ({ bigPicture: { ...c.bigPicture, navigation: "cursor" } }))}>
              <MousePointer2 size={22} /> Cursor
            </button>
          </div>
        </div>
        {bp.navigation === "cursor" && (
          <div className="bp-menu-setting">
            <span>Cursor speed</span>
            <div className="bp-choice">
              {([["Slow", 600], ["Normal", 1000], ["Fast", 1500]] as const).map(([label, speed]) => (
                <button key={label} type="button" className="bp-button" data-bp-focus aria-pressed={bp.cursorSpeed === speed} onClick={() => update((c) => ({ bigPicture: { ...c.bigPicture, cursorSpeed: speed } }))}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="bp-menu-setting">
          <span>Startup animation</span>
          <div className="bp-choice">
            <button type="button" className="bp-button" data-bp-focus aria-pressed={bp.intro} onClick={() => update((c) => ({ bigPicture: { ...c.bigPicture, intro: true } }))}>
              <Clapperboard size={22} /> On
            </button>
            <button type="button" className="bp-button" data-bp-focus aria-pressed={!bp.intro} onClick={() => update((c) => ({ bigPicture: { ...c.bigPicture, intro: false } }))}>
              <X size={22} /> Off
            </button>
          </div>
        </div>
        <div className="bp-menu-setting">
          <span>{ambient.inGame ? "Music while you play" : "Menu music"}</span>
          <div className="bp-choice">
            <button type="button" className="bp-button" data-bp-focus aria-pressed={ambient.musicOn} onClick={() => !ambient.musicOn && ambient.toggleMusic()}>
              <Music size={22} /> On
            </button>
            <button type="button" className="bp-button" data-bp-focus aria-pressed={!ambient.musicOn} onClick={() => ambient.musicOn && ambient.toggleMusic()}>
              <VolumeOff size={22} /> Off
            </button>
          </div>
        </div>
        {/* Settings › Controller, inside Big Picture (D-184). */}
        <button
          type="button"
          className="bp-button"
          data-bp-focus
          onClick={() => {
            onClose();
            void navigate({ to: "/bp", search: { screen: "controller" } });
          }}
        >
          <Gamepad2 size={22} /> Controller settings
        </button>
        <button type="button" className="bp-button" data-bp-focus onClick={() => void exitBigPicture(() => void navigate({ to: "/" }))}>
          <LogOut size={22} /> Exit Big Picture
        </button>
      </div>
    </div>
  );
}

/** The music playing, in the top bar next to Search. */
function NowPlaying() {
  const music = useMusic();
  const navigate = useNavigate();
  if (!music.active || !music.current) return null;
  return (
    <div className="bp-now" role="group" aria-label="Music">
      {/* The cover and title open Now playing (D-072). */}
      <button type="button" className="bp-now-open" data-bp-focus aria-label="Open Now playing" onClick={() => void navigate({ to: "/bp", search: { screen: "music" } })}>
        <span className="bp-now-art">
          <Cover item={{ title: music.current.title, coverKey: music.current.coverKey, coverView: music.current.coverView, handler: "audio" }} iconOnly />
        </span>
        <span className="bp-now-text">
          <strong>{music.current.title}</strong>
          <span>{[music.current.artist, music.current.album].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
      <button type="button" className="bp-round" data-bp-focus aria-label="Previous track" onClick={music.previous}>
        <SkipBack size={22} />
      </button>
      <button type="button" className="bp-round" data-bp-focus aria-label={music.paused ? "Play" : "Pause"} onClick={music.toggle}>
        {music.paused ? <Play size={22} /> : <Pause size={22} />}
      </button>
      <button type="button" className="bp-round" data-bp-focus aria-label="Next track" onClick={music.next}>
        <SkipForward size={22} />
      </button>
    </div>
  );
}

/** `/bp`: Big Picture, a full-screen interface for the TV driven by a controller (D-025). */
export function BigPicturePage() {
  const search = useSearch({ from: "/bp" }) as BigPictureSearch;
  const screen = search.screen ?? "home";
  const navigate = useNavigate();
  const music = useMusic();
  const { preferences } = usePreferences();
  const buttons = useButtons();
  const queryClient = useQueryClient();
  const main = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const cursor = preferences.bigPicture.navigation === "cursor";
  const libraryScope = useLibraryScope();
  // The startup animation, when Big Picture was just entered (D-070), then Home arriving.
  const [intro, setIntro] = useState(() => takeIntro() && preferences.bigPicture.intro);
  const [arrived, setArrived] = useState(false);
  const introOn = useRef(intro);
  introOn.current = intro;
  // Moving and pressing make soft tones, like the rest of the app's interface sounds.
  const tone = (kind: "hover" | "press") => {
    if (preferences.interfaceSounds) ambientEngine.uiSound(kind);
  };

  // A new screen selects its first (or marked) element once it has drawn.
  // Library's and Arcade's tabs change only what's under them (D-180): the screen itself stays.
  const focusKey = `${screen}:${search.scope ?? ""}:${search.id ?? ""}`;
  const key = screen === "library" || screen === "arcade" ? screen : focusKey;
  useEffect(() => {
    if (cursor) return;
    const timer = window.setTimeout(() => {
      // Picking Home, Library or Search (or a category tab) keeps the selection where it is.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body && shell.current?.contains(active)) return;
      if (main.current) focusFirst(main.current);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [focusKey, cursor]);

  // The selection never disappears: it's drawn with a class (not :focus, which goes when the window
  // loses focus), and if the selected element goes away, the selection comes back nearby.
  const selected = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (!shell.current?.contains(target) || !target.matches("[data-bp-focus]")) return;
      selected.current?.classList.remove("bp-selected");
      target.classList.add("bp-selected");
      selected.current = target;
      // Moving the selection with the controller ticks softly (the mouse has its own blips).
      if (!cursor && !introOn.current && !target.matches(":hover") && preferences.interfaceSounds) ambientEngine.uiSound("hover");
    };
    const onOut = () =>
      window.setTimeout(() => {
        if (cursor || menu || !shell.current) return;
        const active = document.activeElement;
        if (active && active !== document.body && shell.current.contains(active)) return;
        // In a dialog of the regular app's, open over Big Picture (D-368): the selection is there.
        if (active?.closest('[role="dialog"]')) return;
        const last = selected.current;
        if (last?.isConnected && last.getBoundingClientRect().width > 0) last.focus({ preventScroll: true });
        else if (main.current) focusFirst(main.current);
      }, 0);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, [cursor, menu]);

  // The right stick scrolls, quickly: up and down the page, and sideways along the selected row.
  useSticks((sticks, dt) => {
    if (cursor || menu) return;
    if (sticks.ry && main.current) main.current.scrollBy({ top: sticks.ry * 1800 * dt, behavior: "instant" });
    if (sticks.rx) selected.current?.closest(".bp-row-items")?.scrollBy({ left: sticks.rx * 1800 * dt, behavior: "instant" });
  });

  const back = () => (screen === "home" ? setMenu(true) : window.history.back());
  usePad((action: PadAction) => {
    // During the startup animation any button skips it.
    if (intro) {
      setIntro(false);
      setArrived(true);
      return true;
    }
    if (menu) return;
    switch (action) {
      case "up":
      case "down":
      case "left":
      case "right":
        // With the cursor on, only the cursor selects (the stick moves it; the D-pad does nothing).
        if (cursor) return true;
        // Everything on screen is reachable: the top bar, the content and the music. With nothing
        // more that way, up and down scroll the page, so what's after the last element shows (D-184).
        if (shell.current && !moveFocus(shell.current, action) && (action === "up" || action === "down") && main.current) {
          main.current.scrollBy({ top: (action === "down" ? 1 : -1) * window.innerHeight * 0.6, behavior: "smooth" });
        }
        break;
      case "accept":
        // In cursor mode A clicks where the cursor is (the cursor handles it).
        if (cursor) return;
        tone("press");
        (document.activeElement as HTMLElement | null)?.click();
        break;
      case "back":
        tone("press");
        back();
        break;
      case "y":
        // On the search screen, X and Y belong to the keyboard.
        if (screen === "search") return;
        void navigate({ to: "/bp", search: { screen: "search" } });
        break;
      case "x":
        // The online player plays and pauses its own media with X.
        if (screen === "search" || screen === "online" || !music.active) return;
        music.toggle();
        break;
      case "select": {
        // View / Create: the selected item or game becomes a favorite, or stops being one (D-055).
        const focused = document.activeElement as HTMLElement | null;
        const tile = focused?.closest<HTMLElement>("[data-item], [data-game]");
        if (!tile) return;
        const favorite = !tile.hasAttribute("data-favorite");
        if (tile.dataset.item) {
          void api.itemSetFavorite(Number(tile.dataset.item), favorite).then(() => libraryChanged(queryClient));
        } else if (tile.dataset.game) {
          void api.arcadeSetFavorite(Number(tile.dataset.game), favorite).then(() => queryClient.invalidateQueries({ queryKey: ["arcade-games"] }));
        }
        break;
      }
      case "start":
      case "guide":
        setMenu(true);
        break;
      default:
        return;
    }
    return true;
  });
  // Esc works like B with a keyboard. With a dialog of the regular app's open, it closes only that
  // (D-368): whether one was open is noted before the dialog hears the key and closes.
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
      if (event.key === "Escape" && !menu && !dialogAtEsc.current) {
        event.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const nav = (to: BigPictureSearch, label: string, icon: ReactNode, current: boolean) => (
    <button type="button" className="bp-nav" data-bp-focus aria-current={current || undefined} onClick={() => void navigate({ to: "/bp", search: to })}>
      {icon} {label}
    </button>
  );
  const title = useMemo(() => ({ home: "Home", library: "Library", item: "", search: "Search", online: "", arcade: "Arcade", music: "", game: "", achievements: "", year: "", profile: "", controller: "" })[screen], [screen]);

  return (
    <div ref={shell} className={`bp${cursor ? " bp-cursor-mode" : ""}${intro ? " in-intro" : ""}${arrived ? " after-intro" : ""}`}>
      {intro && (
        <BigPictureIntro
          onLeaving={() => setArrived(true)}
          onDone={() => {
            setIntro(false);
            setArrived(true);
          }}
        />
      )}
      <header className="bp-top">
        <span className="bp-brand">
          <Gamepad2 size={30} /> Digitify
        </span>
        <nav className="bp-navs">
          {nav({ screen: "home" }, "Home", <House size={24} />, screen === "home")}
          {nav({ screen: "library", scope: screen === "library" ? search.scope ?? libraryScope : libraryScope }, "Library", <LibraryBig size={24} />, screen === "library")}
          {nav({ screen: "arcade" }, "Arcade", <Joystick size={24} />, screen === "arcade")}
          {nav({ screen: "search" }, "Search", <Search size={24} />, screen === "search")}
        </nav>
        <NowPlaying />
        <span className="bp-status">
          <Gamepad2 size={22} /> {buttons.kind === "playstation" ? "PlayStation controller" : buttons.kind ? "Xbox controller" : "No controller"}
        </span>
        <Clock />
        {/* Your profile (D-149). */}
        <button type="button" className="bp-round bp-profile-button" data-bp-focus aria-label="Your profile" onClick={() => void navigate({ to: "/bp", search: { screen: "profile" } })}>
          <BpAvatar />
        </button>
        <button type="button" className="bp-round" data-bp-focus aria-label="Menu" onClick={() => setMenu(true)}>
          <Settings2 size={24} />
        </button>
        <button type="button" className="bp-round" data-bp-focus aria-label="Exit Big Picture" onClick={() => void exitBigPicture(() => void navigate({ to: "/" }))}>
          <X size={24} />
        </button>
      </header>
      <main ref={main} className="bp-main" key={key}>
        {title && <h1 className="bp-title">{title}</h1>}
        {screen === "home" && <HomeScreen />}
        {screen === "library" && <LibraryScreen scope={search.scope ?? libraryScope} />}
        {screen === "item" && search.id != null && <ItemScreen id={search.id} />}
        {screen === "search" && <SearchScreen />}
        {screen === "online" && search.id != null && <OnlineScreen id={search.id} />}
        {screen === "arcade" && <ArcadeScreen scope={search.scope} />}
        {screen === "music" && <NowPlayingScreen />}
        {screen === "game" && search.id != null && <GameScreen id={search.id} />}
        {screen === "achievements" && <AchievementsScreen />}
        {screen === "year" && <YearScreen year={search.id ?? new Date().getFullYear()} />}
        {screen === "profile" && <BpProfileScreen />}
        {screen === "controller" && <ControllerScreen />}
      </main>
      <footer className="bp-hints">
        <span>
          <b>{buttons.a}</b> Select
        </span>
        <span>
          <b>{buttons.b}</b> Back
        </span>
        <span>
          <b>{buttons.y}</b> Search
        </span>
        {music.active && (
          <span>
            <b>{buttons.x}</b> Play / pause music
          </span>
        )}
        {screen === "library" && (
          <span>
            <b>LB</b> <b>RB</b> Categories
          </span>
        )}
        {screen === "arcade" && (
          <span>
            <b>LB</b> <b>RB</b> Consoles
          </span>
        )}
        {screen === "music" && (
          <>
            <span>
              <b>LB</b> <b>RB</b> Tracks
            </span>
            <span>
              <b>LT</b> <b>RT</b> 10 s back / ahead
            </span>
          </>
        )}
        {screen === "online" && (
          <>
            <span>
              <b>{buttons.x}</b> Play / pause
            </span>
            <span>
              <b>LB</b> <b>RB</b> 10 s back / ahead
            </span>
          </>
        )}
        {(screen === "home" || screen === "library" || screen === "arcade" || screen === "search") && (
          <span>
            <b>{buttons.view}</b> Favorite
          </span>
        )}
        <span>
          <b>{buttons.start}</b> Menu
        </span>
      </footer>
      {/* In selection mode the mouse still gets Big Picture's round cursor (the selection stays the controller's). */}
      <Cursor key={cursor ? "cursor" : "mouse"} speed={preferences.bigPicture.cursorSpeed} mouseOnly={!cursor} />
      {menu && <Menu onClose={() => setMenu(false)} />}
    </div>
  );
}
