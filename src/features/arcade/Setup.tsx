import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Marquee } from "../../components/Marquee";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AppWindow, CheckCircle2, Settings, ChevronDown, CircleSlash, CircleAlert, Clock, FolderPlus, ImageDown, Info, LoaderCircle, Pencil, RefreshCw, RotateCcw, SquareArrowOutUpRight, X } from "lucide-react";
import { api, errorText, onLinux, type ArcadeEmulator, type ArcadeEmulatorStatus, type ArcadeFolder, type ArcadeGame, type ArcadeStatus } from "../../lib/api";
import { folderOf } from "../../lib/format";
import { usePreferences } from "../../lib/preferences";
import { Dialog } from "../../components/common";
import { EmulatorMark, LogoMark } from "./logos";
import { GameMediaTab } from "./GameMedia";
import { FolderField, OptionRow, SetupCard } from "./SetupParts";
import { PLATFORM_NAMES, playTime, listOf, scanSummary, CONSOLE_MAKERS } from "./shared";

/** Configuration (Emulators & folders until D-197, D-113): launchers, emulators, consoles, and folders and covers, in tabs. */

type SetupTab = "launchers" | "emulators" | "consoles" | "folders" | "media";

/** Emulators & folders' groups of emulators, by the maker of the consoles they play (D-113). */
const EMULATOR_GROUPS: { name: string; keys: ArcadeEmulator[] }[] = [
  { name: "Nintendo", keys: ["dolphin", "cemu", "ryujinx", "project64", "rmg", "melonds", "desmume", "azahar", "mgba", "nestopia", "fceux", "snes9x", "zsnes"] },
  { name: "Sony", keys: ["duckstation", "pcsx2", "rpcs3", "ppsspp"] },
  { name: "Sega", keys: ["fusion", "blastem", "flycast", "nulldc"] },
  { name: "Microsoft", keys: ["xemu", "xenia"] },
  { name: "Many consoles", keys: ["mesen", "ares", "mame", "retroarch"] },
];

/**
 * Emulators & folders (D-113): everything Arcade finds games with, in four tabs (in this order since
 * D-240). Launchers (the stores and programs added by hand), Emulators (grouped by maker, one row
 * each, its folders opening beneath it), Consoles (which emulator plays each console) and Folders & covers.
 */
export function Setup({ status, onChanged, onAddProgram, inSettings }: { status: ArcadeStatus; onChanged: () => void; onAddProgram: () => void; inSettings?: boolean }) {
  const [tab, setTab] = useState<SetupTab>("launchers");
  const [error, setError] = useState<string | null>(null);
  // Every tab is the same size (D-277): the box keeps one height, and what doesn't fit of a tab
  // scrolls inside it; only the tab's content changes, with a short fade.
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      onChanged();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const storesFound = status.stores.filter((s) => s.found).length;
  const available = status.emulators.filter((e) => e.available);
  const emulatorsFound = available.filter((e) => e.found).length;
  const consolesFound = new Set((games.data ?? []).filter((g) => !g.missing && g.platform !== "pc").map((g) => g.platform)).size;
  const tabs: [SetupTab, string, string | null][] = [
    ["launchers", "Launchers", `${storesFound}`],
    // How many were found, as Launchers and Consoles say (D-240).
    ["emulators", "Emulators", `${emulatorsFound}`],
    ["consoles", "Consoles", `${consolesFound}`],
    ["folders", "Folders & covers", null],
    // Clips and screenshots of the games (D-274), all in one place.
    ["media", "Game media", null],
  ];
  return (
    <section className="arcade-setup" aria-label="Configuration">
      <div className="arcade-setup-top">
        <div className="segmented arcade-setup-tabs" role="tablist" aria-label="Configuration">
          {tabs.map(([key, label, count]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label}
              {count != null && <span className="count">{count}</span>}
            </button>
          ))}
        </div>
        {/* Settings › Arcade, where Configuration is too with Arcade's other settings (D-278). */}
        {!inSettings && (
          <Link to="/settings" search={{ tab: "arcade" }} className="btn btn-sm arcade-setup-settings" title="Arcade's settings">
            <Settings size={15} /> Settings
          </Link>
        )}
      </div>
      {tab === "launchers" && <LaunchersTab status={status} games={games.data} onRun={run} onAddProgram={onAddProgram} />}
      {tab === "emulators" && <EmulatorsTab status={status} onRun={run} />}
      {tab === "consoles" && <ConsolesTab status={status} games={games.data} />}
      {tab === "folders" && <FoldersTab status={status} games={games.data} onRun={run} />}
      {tab === "media" && <GameMediaTab games={games.data} onRun={run} />}
      {error && <p className="notice danger">{error}</p>}
    </section>
  );
}

/**
 * Launchers (D-183), laid out as Emulators and Consoles are: each one's logo and name with what was
 * found under it (sliding when it doesn't fit, so every box keeps its size), and for a launcher with
 * options of its own (Steam) an arrow that opens them under its row.
 */
function LaunchersTab({ status, games, onRun, onAddProgram }: { status: ArcadeStatus; games: ArcadeGame[] | undefined; onRun: Run; onAddProgram: () => void }) {
  const byHand = (games ?? []).filter((g) => g.platform === "pc" && !g.store && !g.missing).length;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="arcade-setup-pane">
      <p className="muted">Each store's installed games, following what you install or remove; each starts through its store.</p>
      <p className="launcher-note">
        <Info size={16} aria-hidden />
        <span>
          Minecraft's games are found too (Java Edition, Bedrock and your Prism Launcher or MultiMC instances): they show under <b>Xbox</b>, with its badge, and start through Minecraft's own launcher.
        </span>
      </p>
      <ul className="arcade-rows emulator-rows launcher-rows">
        {status.stores.map((store) => {
          const options = store.key === "steam" && store.found;
          const isOpen = !!options && open === store.key;
          return (
            <li key={store.key} className={`arcade-emulator-row${store.found ? " found" : " absent"}${isOpen ? " open" : ""}`}>
              <div className="arcade-emulator-line">
                {store.found ? <CheckCircle2 size={16} className="ok" /> : <CircleAlert size={16} className="warn" />}
                <LogoMark name={store.key} className="setup-logo" />
                <span className="launcher-name">
                  <strong>{store.name}</strong>
                  <Marquee className="muted" text={store.found ? `${store.games} installed ${store.games === 1 ? "game" : "games"}` : "not found on this computer"} />
                </span>
                {/* Its options, then Open at the box's right edge (D-240). */}
                {options && <DropButton label={`${store.name}'s options`} open={isOpen} onToggle={() => setOpen(isOpen ? null : store.key)} />}
                {store.found && <OpenButton name={store.name} onOpen={() => onRun(() => api.arcadeOpenLauncher(store.key))} />}
              </div>
              {isOpen && <SteamOptions onRun={onRun} />}
            </li>
          );
        })}
        <li className="arcade-emulator-row found">
          <div className="arcade-emulator-line">
            <AppWindow size={16} className="ok" />
            <span className="launcher-name">
              <strong>Added by you</strong>
              <Marquee className="muted" text={byHand === 1 ? "1 program" : `${byHand} programs`} />
            </span>
            <button type="button" className="btn btn-sm" onClick={onAddProgram}>
              Add a game…
            </button>
          </div>
        </li>
      </ul>
      {status.hidden > 0 && (
        <p className="arcade-hidden">
          {status.hidden} store {status.hidden === 1 ? "game is" : "games are"} off the list.
          <button type="button" className="btn btn-sm" onClick={() => void onRun(() => api.arcadeUnhide())}>
            Show {status.hidden === 1 ? "it" : "them"} again
          </button>
        </p>
      )}
    </div>
  );
}

/** Steam's options (D-183): its hours kept up to date by themselves (on by default), or brought in by hand. */
function SteamOptions({ onRun }: { onRun: Run }) {
  const { preferences, update } = usePreferences();
  const auto = preferences.arcade.steamHoursAuto;
  return (
    <div className="arcade-emulator-details setup-details">
      <p className="setup-eyebrow">Play time</p>
      <ul className="setup-options">
        <li>
          <OptionRow checked={auto} title="Keep Steam's hours up to date" onChange={(steamHoursAuto) => update((c) => ({ arcade: { ...c.arcade, steamHoursAuto } }))}>
            {auto
              ? "Digitify brings in the time Steam records for your games by itself, when it opens and every few minutes, so each game's total matches Steam's."
              : "Off: Steam's time comes in only when you bring it in."}
          </OptionRow>
        </li>
        <li className="setup-option-action">
          <span className="setup-option-text">
            <b>Steam's hours now</b>
            <small>See what Steam has recorded and bring it in.</small>
          </span>
          <SteamHoursButton onRun={onRun} />
        </li>
      </ul>
    </div>
  );
}

/**
 * Steam's hours (D-167): the time Steam has recorded for each of your Steam games, read from Steam's
 * own records, shown first and brought in only when you say so, as time played elsewhere, so each
 * game's total matches Steam's (a game where Digitify counts more keeps its time).
 */
function SteamHoursButton({ onRun }: { onRun: Run }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const hours = useQuery({ queryKey: ["arcade-steam-hours"], queryFn: api.arcadeSteamHours, enabled: open });
  const queryClient = useQueryClient();
  const list = hours.data ?? [];
  const extra = list.reduce((n, g) => n + g.steamSeconds - g.digitifySeconds, 0);
  const apply = () =>
    onRun(async () => {
      const changed = await api.arcadeSteamHoursApply();
      await queryClient.invalidateQueries({ queryKey: ["arcade-steam-hours"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
      setDone(`${changed} ${changed === 1 ? "game" : "games"} now count Steam's hours.`);
    });
  return (
    <>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
      >
        <Clock size={14} /> Steam's hours…
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Use Steam's hours"
        description="Steam keeps how long you've played each game. Bring that time in as time played elsewhere, so each game's total matches Steam's. Games where Digitify already counts more keep theirs; you can do this again later to add what Steam counts since."
        footer={
          <>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              {done ? "Close" : "Cancel"}
            </button>
            {!done && (
              <button type="button" className="btn btn-primary" disabled={!list.length} onClick={() => void apply()}>
                Use Steam's hours
              </button>
            )}
          </>
        }
      >
        {done ? (
          <p>{done}</p>
        ) : hours.isLoading ? (
          <p className="muted">Reading Steam's records…</p>
        ) : list.length === 0 ? (
          <p className="muted">Nothing to bring in: every Steam game here already counts at least Steam's time (or Steam hasn't recorded any).</p>
        ) : (
          <>
            <p>
              <b>{playTime(extra)}</b> more over <b>{list.length}</b> {list.length === 1 ? "game" : "games"}.
            </p>
            <ul className="steam-hours">
              {list.slice(0, 40).map((g) => (
                <li key={g.id}>
                  <span>{g.title}</span>
                  <span className="muted">{playTime(g.digitifySeconds)} →</span>
                  <b>{playTime(g.steamSeconds)}</b>
                </li>
              ))}
              {list.length > 40 && <li className="muted">and {list.length - 40} more</li>}
            </ul>
          </>
        )}
      </Dialog>
    </>
  );
}

function EmulatorsTab({ status, onRun }: { status: ArcadeStatus; onRun: Run }) {
  const [open, setOpen] = useState<ArcadeEmulator | null>(null);
  return (
    <div className="arcade-setup-pane">
      <p className="muted">Found where they're usually installed, or pointed to by hand (a portable copy). Their game folders come from their own settings unless you set them here.</p>
      {EMULATOR_GROUPS.map((group) => {
        const rank = (e: ArcadeEmulatorStatus) => (e.found ? 0 : e.ignored ? 2 : 1);
        const emulators = status.emulators.filter((e) => group.keys.includes(e.key)).sort((a, b) => rank(a) - rank(b));
        if (!emulators.length) return null;
        return (
          <div key={group.name} className="arcade-emulator-group">
            <h3>{group.name}</h3>
            <ul className="arcade-rows emulator-rows">
              {emulators.map((emulator) => (
                <EmulatorRow key={emulator.key} emulator={emulator} open={open === emulator.key} onToggle={() => setOpen(open === emulator.key ? null : emulator.key)} onRun={onRun} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function ConsolesTab({ status, games }: { status: ArcadeStatus; games: ArcadeGame[] | undefined }) {
  const { preferences, update } = usePreferences();
  const count = (key: string) => (games ?? []).filter((g) => !g.missing && g.platform === key && !g.retroarch).length;
  const name = (key: ArcadeEmulator) => status.emulators.find((e) => e.key === key)?.name ?? key;
  const isFound = (key: ArcadeEmulator) => !!status.emulators.find((e) => e.key === key)?.found;
  const rows = status.consoles.filter((c) => c.players.length > 0).map((c) => ({ ...c, games: count(c.key), found: c.players.filter(isFound) }));
  // By maker, as the views' menus are (D-177), each group's consoles with games first, then those
  // with an emulator found, then the rest; consoles of no listed maker go with "More consoles".
  const makerOf = (key: string) => CONSOLE_MAKERS.find(([, keys]) => keys.includes(key))?.[0] ?? "More consoles";
  const rank = (r: (typeof rows)[number]) => (r.games > 0 ? 0 : r.found.length > 0 ? 1 : 2);
  const groups = CONSOLE_MAKERS.map(([maker, keys]) => ({
    maker,
    rows: rows.filter((r) => makerOf(r.key) === maker).sort((a, b) => rank(a) - rank(b) || keys.indexOf(a.key) - keys.indexOf(b.key)),
  })).filter((g) => g.rows.length > 0);
  return (
    <div className="arcade-setup-pane">
      <p className="muted">Which emulator each console's games open in. Games from RetroArch's playlists always open in RetroArch, with their core.</p>
      {groups.map((group) => (
        <div key={group.maker} className="arcade-emulator-group">
          <h3>{group.maker}</h3>
          <ul className="arcade-rows arcade-console-cards">
            {group.rows.map((row) => {
              const chosen = preferences.arcade.playsIn[row.key];
              const current = chosen && row.found.includes(chosen) ? chosen : row.found[0];
              return (
                <li key={row.key} className={row.games > 0 ? "found" : "absent"}>
                  <LogoMark name={row.key} className="setup-logo" />
                  <span className="arcade-console-card-name">
                    {/* A name that doesn't fit slides to show the rest while its card is pointed at (D-205). */}
                    <strong>
                      <Marquee hover text={PLATFORM_NAMES[row.key]} />
                    </strong>
                    <span className="muted">{row.games === 1 ? "1 game" : `${row.games.toLocaleString()} games`}</span>
                  </span>
                  <span className="arcade-console-card-plays">
                    {row.found.length > 1 ? (
                      <select
                        className="select"
                        value={current}
                        aria-label={`${PLATFORM_NAMES[row.key]} games play in`}
                        onChange={(event) => update((c) => ({ arcade: { ...c.arcade, playsIn: { ...c.arcade.playsIn, [row.key]: event.target.value as ArcadeEmulator } } }))}
                      >
                        {row.found.map((key) => (
                          <option key={key} value={key}>
                            {name(key)}
                          </option>
                        ))}
                      </select>
                    ) : row.found.length === 1 ? (
                      <strong title="Plays in">
                        <Marquee hover text={name(row.found[0])} />
                      </strong>
                    ) : (
                      <Marquee hover className="muted" text={`Needs ${listOf(row.players.map(name), "or")}`} />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function FoldersTab({ status, games, onRun }: { status: ArcadeStatus; games: ArcadeGame[] | undefined; onRun: Run }) {
  const { preferences, update } = usePreferences();
  // Look for games (D-146): here rather than on Arcade's page, beside the folders it looks in.
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const canScan = status.emulators.some((e) => e.found) || status.stores.some((s) => s.found) || status.folders.length > 0;
  const scan = () =>
    onRun(async () => {
      setScanning(true);
      setScanNote(null);
      try {
        setScanNote(scanSummary(await api.arcadeScan(preferences.arcade.downloadCovers)));
      } finally {
        setScanning(false);
      }
    });
  const addFolder = async () => {
    const path = await openDialog({ directory: true, multiple: false, title: "Choose a game folder" });
    if (typeof path === "string") await onRun(() => api.arcadeFolderAdd(path));
  };
  // Steam's and Epic Games' covers as their launchers show them (D-198): at once when switched on.
  const followLaunchers = (on: boolean) => {
    update((c) => ({ arcade: { ...c.arcade, followLauncherCovers: on } }));
    if (on) void onRun(() => api.arcadeFollowLauncherCovers(preferences.arcade.downloadCovers));
  };
  // Covers for every game that has none (D-108): from the emulators and launchers here, and online.
  const bare = (games ?? []).filter((g) => !g.missing && !g.coverKey);
  const [coverNote, setCoverNote] = useState<string | null>(null);
  const findMissing = () =>
    onRun(async () => {
      const queued = await api.arcadeFindCovers(bare.map((g) => g.id), true);
      setCoverNote(queued > 0 ? `Looking for ${queued} ${queued === 1 ? "cover" : "covers"}; they appear as they're found.` : "No cover found for them anywhere Arcade looks.");
    });
  const arcade = preferences.arcade;
  return (
    <div className="arcade-setup-pane fill">
      <div className="setup-grid">
        <SetupCard
          title="Game folders"
          count={status.folders.length}
          description="Searched for every kind of game, besides each emulator's and launcher's own folders."
          foot={
            <>
              <button type="button" className="btn btn-sm" onClick={() => void addFolder()}>
                <FolderPlus size={15} /> Add a folder…
              </button>
              <span className="muted">{scanNote ?? "Look for games looks again in every emulator's and launcher's folders and these, for games added or gone."}</span>
            </>
          }
          action={
            <button type="button" className="btn btn-sm" disabled={scanning || !canScan} onClick={() => void scan()}>
              {scanning ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Look for games
            </button>
          }
        >
          {status.folders.length > 0 ? (
            <ul className="setup-fields flat">
              {status.folders.map((folder) => (
                <li key={folder.id ?? folder.path}>
                  <FolderField path={folder.path} missing={!folder.exists} note={!folder.exists && <em>not found</em>}>
                    <button type="button" className="icon-btn" aria-label={`Remove ${folder.path}`} title="Stop looking in it" onClick={() => void onRun(() => api.arcadeFolderRemove(folder.id!))}>
                      <X size={15} />
                    </button>
                  </FolderField>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted setup-none">None added. Arcade already looks in your emulators' and launchers' folders.</p>
          )}
        </SetupCard>
        <SetupCard
          title="Covers"
          description="Where the games' covers come from, and their shape."
          foot={
            <>
              <button type="button" className="btn btn-sm" disabled={bare.length === 0} onClick={() => void findMissing()}>
                <ImageDown size={15} /> Find missing covers
              </button>
              <span className="muted">{coverNote ?? (bare.length === 0 ? "Every game has a cover." : `${bare.length} ${bare.length === 1 ? "game has" : "games have"} no cover yet. This looks online even when downloads are off.`)}</span>
            </>
          }
        >
          <ul className="setup-options">
            <li>
              <OptionRow checked={arcade.steamCovers} onChange={(on) => update((c) => ({ arcade: { ...c.arcade, steamCovers: on } }))} title="Steam-size covers">
                Every game's box the shape of Steam's covers (600 × 900). Epic's covers fill it; a cover of another shape shows whole, its edges filled with a blur of itself; one you framed keeps its framing. Find covers and Find missing covers look for that shape first.
              </OptionRow>
            </li>
            <li>
              <OptionRow checked={arcade.followLauncherCovers} onChange={followLaunchers} title="Keep launchers' covers up to date">
                Steam and Epic Games games showing their launcher's cover take the new one when the launcher changes it, each time Digitify opens and as games are installed. A cover you chose or found elsewhere stays.
              </OptionRow>
            </li>
            <li>
              <OptionRow checked={arcade.downloadCovers} onChange={(on) => update((c) => ({ arcade: { ...c.arcade, downloadCovers: on } }))} title="Download covers">
                For each game found: GameCube, Wii, 3DS and Wii U from GameTDB by the game's ID; every console from libretro-thumbnails by the game's name; Steam and GOG games from their stores; other PC games from Steam's store and the Microsoft Store by their name. With LaunchBox's database or a SteamGridDB key (Settings › Arcade), from them too. A launcher's own cover, and the ones on this computer (Dolphin's, RetroArch's), come first.
              </OptionRow>
            </li>
          </ul>
        </SetupCard>
      </div>
    </div>
  );
}

type Run = (action: () => Promise<unknown>) => Promise<void>;

/** Opens a launcher or an emulator by itself (D-238), from its row; it says so for a moment. */
/** A row's options or folders opening under it (D-240): its arrow alone, round, as Open is. */
function DropButton({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="btn btn-sm launcher-drop" title={label} aria-label={label} aria-expanded={open} onClick={onToggle}>
      <ChevronDown size={16} className="arcade-chevron" />
    </button>
  );
}

function OpenButton({ name, onOpen }: { name: string; onOpen: () => Promise<void> }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    await onOpen();
    window.setTimeout(() => setOpening(false), 1500);
  };
  return (
    <button type="button" className="btn btn-sm launcher-open" title={`Open ${name}`} aria-label={opening ? `Opening ${name}` : `Open ${name}`} aria-busy={opening} disabled={opening} onClick={() => void open()}>
      {opening ? <LoaderCircle size={15} className="spin" /> : <SquareArrowOutUpRight size={15} />}
    </button>
  );
}

/** The folder a file is in (a program's, a playlist's), to open. */

/** "GameCube and Wii"; RetroArch plays its playlists' consoles. */
function consolesOf(emulator: ArcadeEmulatorStatus): string {
  if (emulator.key === "retroarch") return "Many consoles";
  return listOf(emulator.platforms.map((p) => PLATFORM_NAMES[p]), "and");
}

async function locateEmulator(emulator: ArcadeEmulatorStatus, onRun: Run) {
  const path = await openDialog({
    multiple: false,
    title: `Where is ${emulator.name}?`,
    filters: onLinux ? undefined : [{ name: emulator.name, extensions: ["exe"] }],
  });
  if (typeof path === "string") await onRun(() => api.arcadeSetEmulator(emulator.key, path));
}

function LocateButton({ emulator, onRun }: { emulator: ArcadeEmulatorStatus; onRun: Run }) {
  return (
    <button type="button" className="btn btn-sm" onClick={() => void locateEmulator(emulator, onRun)}>
      Locate…
    </button>
  );
}

/** One emulator in the Emulators tab (D-113): found, with its program and folders opening beneath
 *  it; or not found, with Locate… (or "Windows only"). */
function EmulatorRow({ emulator, open, onToggle, onRun }: { emulator: ArcadeEmulatorStatus; open: boolean; onToggle: () => void; onRun: Run }) {
  const locate = () => locateEmulator(emulator, onRun);
  // RetroArch's games come from its playlists, not from folders (D-101).
  const playlists = emulator.key === "retroarch";
  // Folders set in Arcade replace the emulator's own (D-035): any change keeps the whole list here.
  const saveFolders = (folders: ArcadeFolder[]) => onRun(() => api.arcadeEmulatorFolders(emulator.key, folders.map((f) => ({ path: f.path, recursive: f.recursive }))));
  const pickFolder = async (title: string) => {
    const path = await openDialog({ directory: true, multiple: false, title });
    return typeof path === "string" ? path : null;
  };
  const changeFolder = async (index: number) => {
    const path = await pickFolder(`Where are ${emulator.name}'s games?`);
    if (path) await saveFolders(emulator.folders.map((f, i) => (i === index ? { ...f, path, exists: true } : f)));
  };
  const addFolder = async () => {
    const path = await pickFolder(`Add a folder of ${emulator.name} games`);
    if (path) await saveFolders([...emulator.folders, { id: null, path, recursive: true, exists: true }]);
  };
  const folders = emulator.folders.length;
  const summary = playlists ? (folders ? "its playlists" : "no playlists") : folders === 1 ? "1 folder" : `${folders} folders`;
  return (
    <li className={`arcade-emulator-row${emulator.found ? " found" : " absent"}${open && emulator.found ? " open" : ""}${emulator.available ? "" : " unavailable"}${emulator.ignored ? " ignored" : ""}`}>
      <div className="arcade-emulator-line">
        {emulator.found ? <CheckCircle2 size={16} className="ok" /> : emulator.ignored ? <CircleSlash size={16} className="muted" /> : <CircleAlert size={16} className="warn" />}
        <EmulatorMark emulator={emulator.key} name={emulator.name} icon={emulator.icon} />
        <strong>{emulator.name}</strong>
        {/* Every console it plays, its names sliding when they don't fit (D-169). */}
        {/* Its folders said after its consoles, as its button is an arrow alone (D-240). */}
        <Marquee className="muted arcade-emulator-consoles" text={emulator.ignored ? "Not used" : emulator.found ? `${consolesOf(emulator)} · ${summary}` : consolesOf(emulator)} />
        {emulator.found ? (
          <>
            <DropButton label={playlists ? `${emulator.name}'s program and playlists` : `${emulator.name}'s program and folders`} open={open} onToggle={onToggle} />
            <OpenButton name={emulator.name} onOpen={() => onRun(() => api.arcadeOpenEmulator(emulator.key))} />
          </>
        ) : emulator.ignored ? (
          // Set aside (D-117): Arcade looks for it again.
          <button type="button" className="btn btn-sm" onClick={() => void onRun(() => api.arcadeIgnoreEmulator(emulator.key, false))}>
            Use again
          </button>
        ) : emulator.available ? (
          <LocateButton emulator={emulator} onRun={onRun} />
        ) : (
          <span className="muted">Windows only</span>
        )}
      </div>
      {emulator.found && open && (
        <div className="arcade-emulator-details setup-details">
          <p className="setup-eyebrow">
            Program<span className="muted">{emulator.picked ? " · chosen by you" : " · found by itself"}</span>
          </p>
          <FolderField path={emulator.found} opens={folderOf(emulator.found)}>
            {/* Find it automatically first, then Change… and Don't use (D-184). */}
            {emulator.picked && (
              <button type="button" className="icon-btn" aria-label="Find it automatically" title="Find it automatically" onClick={() => void onRun(() => api.arcadeSetEmulator(emulator.key, null))}>
                <RotateCcw size={15} />
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => void locate()}>Change…</button>
            {/* D-117: one found that isn't wanted is set aside; its games stay, opening in another emulator if there is one. */}
            <button
              type="button"
              className="btn btn-sm"
              title={`Arcade stops using ${emulator.name}: it isn't looked for, its folders aren't searched, and no game opens in it. "Use again" brings it back.`}
              onClick={() => void onRun(() => api.arcadeIgnoreEmulator(emulator.key, true))}
            >
              <CircleSlash size={14} /> Don't use
            </button>
          </FolderField>
          {playlists ? (
            <>
              <p className="setup-eyebrow">
                Playlists<span className="muted"> · each game starts with the core its playlist names</span>
              </p>
              <ul className="setup-fields flat">
                {emulator.folders.map((folder) => (
                  <li key={folder.path}>
                    <FolderField path={folder.path} opens={folderOf(folder.path)} missing={!folder.exists} note={!folder.exists && <em>not found</em>} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="setup-eyebrow">
                Game folders<span className="muted">{emulator.customFolders ? " · set here" : ` · from ${emulator.name}'s settings`}</span>
              </p>
              {emulator.folders.length > 0 ? (
                <ul className="setup-fields flat">
                  {emulator.folders.map((folder, index) => (
                    <li key={folder.path}>
                      <FolderField path={folder.path} missing={!folder.exists} note={!folder.exists && <em>not found</em>}>
                        <button type="button" className="icon-btn" aria-label={`Change ${folder.path}`} title="Change…" onClick={() => void changeFolder(index)}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" className="icon-btn" aria-label={`Remove ${folder.path}`} title="Remove" onClick={() => void saveFolders(emulator.folders.filter((_, i) => i !== index))}>
                          <X size={14} />
                        </button>
                      </FolderField>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted setup-none">No game folder yet.</p>
              )}
              <div className="setup-card-foot">
                <button type="button" className="btn btn-sm" onClick={() => void addFolder()}>
                  <FolderPlus size={14} /> Add folder…
                </button>
                {emulator.customFolders && (
                  <button type="button" className="btn btn-sm" onClick={() => void onRun(() => api.arcadeEmulatorFolders(emulator.key, null))}>
                    Use {emulator.name}'s folders
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
