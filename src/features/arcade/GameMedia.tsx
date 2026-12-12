import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Dialog as RadixDialog, DropdownMenu } from "radix-ui";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Library, ExternalLink, Film, Files, FolderOpen, FolderPlus, Image, Link2, LoaderCircle, Maximize2, MoreHorizontal, Pause, Play, Plus, RefreshCw, RotateCcw, Unlink, Volume2, VolumeX, X } from "lucide-react";
import { api, errorText, gameClipUrl, pictureUrl, type ArcadeGame, type GameMediaFile, type GameMediaLookReport, type GameMediaSource } from "../../lib/api";
import { libraryChanged, useCategories } from "../../lib/queries";
import { clock, folderOf, plural } from "../../lib/format";
import { useKeptVolume } from "../../lib/sound";
import { Cover, Dialog, Switch } from "../../components/common";
import { GameCover } from "./shared";
import { FolderField, OpenFolderButton } from "./SetupParts";

/**
 * Game media (D-274): the clips and screenshots of the games, from Medal, Steam, Other folders of a
 * game's own and files linked one by one (D-293), in a collection per game in Videos and Pictures.
 * Configuration › Game media holds the sources, the names to link and the games' folders; a game's
 * details show its own, to add to, move to another game or unlink (back to the Library as any
 * other picture or video, D-294).
 */

type Run = (action: () => Promise<unknown>) => Promise<void>;

const SOURCE_TEXT: Record<GameMediaSource["key"], string> = {
  medal: "Clips and screenshots Medal saves, each in its game's folder, and the edits you make in it.",
  steam: "Screenshots taken in Steam (F12), for the Steam games in Arcade.",
};

const SOURCE_NAMES: Record<string, string> = { medal: "Medal", steam: "Steam", folder: "Game media watched folder", library: "From the Library", added: "Added to the game" };

/** Where a file linked one by one came from (D-294). */
const singleOrigin = (source: string) => SOURCE_NAMES[source] ?? source;
/** What a file from Medal, Steam or a Game media watched folder goes with (D-298): it isn't moved or unlinked by itself. */
const goesWith = (source: string) => (source === "folder" ? "Goes with its watched folder: unlink the folder to take it off" : `Goes with ${SOURCE_NAMES[source] ?? source}: turn it off, or unlink its name, to take it off`);

/** A file's name, from its path. */
const nameOf = (path: string) => path.slice(folderOf(path).length + 1) || path;

/** A watched folder's state, as Library watched folders show theirs: a Game media watched folder's (D-302), Medal's and Steam's (D-304). */
function FolderState({ missing }: { missing: boolean }) {
  return (
    <span className={`downloads-folder-state${missing ? " off" : ""}`} title={missing ? "The folder isn't there now (a drive not connected, moved or renamed): what came from it waits until it's back" : "Watched: new clips and screenshots come in by themselves"}>
      <i aria-hidden /> {missing ? "Not connected" : "Watching"}
    </span>
  );
}

/** What Look now did, as it was (D-281): never "Nothing new" when something was found. */
function lookText(report: GameMediaLookReport) {
  const done = [
    report.added > 0 && `${plural(report.added, "clip or screenshot", "clips and screenshots")} brought in`,
    report.matched > 0 && `${plural(report.matched, "file", "files")} back with their game`,
    report.moved > 0 && `${plural(report.moved, "file", "files")} found in a new place`,
    report.removed > 0 && `${plural(report.removed, "file", "files")} deleted where they were, taken off`,
    report.newNames > 0 && `${plural(report.newNames, "new name", "new names")} in Not matched`,
  ].filter(Boolean);
  const first = done.length ? `${done.join(", ")}.` : report.waiting > 0 ? `Nothing to bring in: ${plural(report.waiting, "file waits", "files wait")} in Not matched for a game.` : "Nothing new.";
  const settling = report.settling > 0 ? ` ${plural(report.settling, "file is", "files are")} still being saved: next look.` : "";
  return `${first}${settling} ${plural(report.detected, "file", "files")} detected.`;
}

/** A source's clips, screenshots and files detected (D-281). */
function SourceCounts({ source }: { source: GameMediaSource }) {
  return (
    <span className="game-media-source-counts">
      <span>
        <Clapperboard size={12} aria-hidden /> {plural(source.clips, "clip", "clips")}
      </span>
      <span>
        <Image size={12} aria-hidden /> {plural(source.screenshots, "screenshot", "screenshots")}
      </span>
      <span>
        <Files size={12} aria-hidden /> {!source.enabled ? "Off: nothing detected" : source.detected != null ? `${plural(source.detected, "file", "files")} detected` : "Looking…"}
      </span>
    </span>
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["game-media"] });
    void queryClient.invalidateQueries({ queryKey: ["game-media-overview"] });
    libraryChanged(queryClient);
  };
}

/** Configuration › Game media (D-274). */
export function GameMediaTab({ games, onRun }: { games: ArcadeGame[] | undefined; onRun: Run }) {
  const overview = useQuery({ queryKey: ["game-media-overview"], queryFn: api.gameMediaOverview, refetchInterval: 10_000 });
  const refresh = useRefresh();
  const [looking, setLooking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const data = overview.data;
  // The names with the most first; the rest on asking (desktop recordings can be many).
  const unlinked = data?.unlinked ?? [];
  const links = data?.links ?? [];
  const sorted = [...(games ?? [])].sort((a, b) => a.title.localeCompare(b.title));
  const act = (action: () => Promise<unknown>) =>
    onRun(async () => {
      await action();
      refresh();
    });
  const setSource = (source: GameMediaSource, enabled: boolean, folder: string | null) => act(() => api.gameMediaSetSource(source.key, enabled, folder));
  const chooseFolder = async (source: GameMediaSource) => {
    const path = await openDialog({ directory: true, multiple: false, title: `Choose ${source.name}'s folder` });
    if (typeof path === "string") await setSource(source, source.enabled, path);
  };
  // A game's Folders & files (D-294), from Linked.
  const [managing, setManaging] = useState<ArcadeGame | null>(null);
  // Linked and Not matched larger, in a window of their own (D-302).
  const [larger, setLarger] = useState(false);
  const lookNow = () =>
    act(async () => {
      setLooking(true);
      setNote(null);
      try {
        setNote(lookText(await api.gameMediaLookNow()));
      } finally {
        setLooking(false);
      }
    });
  const total = data?.unlinked.length ?? 0;
  // Linked and Not matched (D-279), in their cards and larger in a window of their own (D-302).
  const linkedList = (
    <>
      {links.length === 0 ? (
        <p className="muted setup-none">{data?.looked === false ? "Looking…" : "Nothing linked yet."}</p>
      ) : (
        <ul className="setup-list">
          {links.map((link) => (
            <li key={`${link.single ? "single" : (link.folderId ?? "name")}:${link.name}:${link.gameId}`}>
              {link.folderId != null && <OpenFolderButton path={link.name} />}
              {link.single && (
                <span className="setup-list-icon" aria-hidden>
                  <Files size={15} />
                </span>
              )}
              <span className="setup-list-text">
                <span className="setup-list-name" title={link.name}>
                  {link.name}
                </span>
                <small className="muted">
                  {link.single ? "Added to the game, from the Library or from files" : link.sources.map((s) => SOURCE_NAMES[s] ?? s).join(", ") || "Linked by you"} · {link.count}{" "}
                  {link.count === 1 ? "file" : "files"} → <b>{link.title}</b>
                </small>
              </span>
              {!link.single && (link.folderId != null || link.sources.length > 0) && <FolderState missing={link.missing} />}
              {link.single ? (
                <button type="button" className="btn btn-sm btn-ghost" title="Each one to unlink or move to another game" onClick={() => setManaging(sorted.find((g) => g.id === link.gameId) ?? null)}>
                  <Files size={14} /> Manage…
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  title={link.folderId != null ? "Stop reading it; its clips and screenshots leave the game and the Library (their files stay)" : "Its clips and screenshots leave the game and the Library (their files stay); link it again from Not matched"}
                  onClick={() => void act(() => (link.folderId != null ? api.gameMediaFolderRemove(link.folderId) : api.gameMediaLink(link.name, null)))}
                >
                  <Unlink size={14} /> Unlink
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
  const notMatchedList = (
    <>
      {data && total === 0 && <p className="muted setup-none">{data.looked ? "Everything found has its game." : "Looking…"}</p>}
      {unlinked.length > 0 && (
        <ul className="setup-list">
          {unlinked.map((entry) => (
            <li key={entry.name}>
              <span className="setup-list-text">
                <span className="setup-list-name" title={entry.name}>
                  {entry.name}
                </span>
                <small className="muted">
                  {SOURCE_NAMES[entry.source] ?? entry.source} · {entry.count} {entry.count === 1 ? "file" : "files"}
                </small>
              </span>
              <GamePicker games={sorted} label={`Link ${entry.name} to a game`} onPick={(game) => void act(() => api.gameMediaLink(entry.name, game))}>
                <Link2 size={14} /> Link
              </GamePicker>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  return (
    <div className="arcade-setup-pane fill game-media-setup">
      <div className="setup-grid">
        <section className="setup-card">
          <header className="setup-card-head">
            <div>
              <h3>Where they come from</h3>
              <p className="muted">
                Medal's and Steam's folders are watched by themselves: new clips and screenshots come in seconds after they're saved, kept where they are, into a
                collection per game in Videos and Pictures.
              </p>
            </div>
            <button type="button" className="btn btn-sm" disabled={looking} onClick={() => void lookNow()}>
              {looking ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />} Look now
            </button>
          </header>
          <div className="setup-card-body">
            {data && (
              <div className="game-media-stats">
                <span>
                  <Clapperboard size={14} aria-hidden /> <b>{data.clips.toLocaleString()}</b> {data.clips === 1 ? "clip" : "clips"}
                </span>
                <span>
                  <Image size={14} aria-hidden /> <b>{data.screenshots.toLocaleString()}</b> {data.screenshots === 1 ? "screenshot" : "screenshots"}
                </span>
                <span title="Every clip and screenshot in the folders read, a game's or not">
                  <Files size={14} aria-hidden /> <b>{data.detected != null ? data.detected.toLocaleString() : "…"}</b> files detected
                </span>
                {note && <span className="muted game-media-note">{note}</span>}
              </div>
            )}
            {/* Each source alike (D-281): its switch and words, its counts, its folders, each to open. */}
            <ul className="setup-options">
              {(data?.sources ?? []).map((source) => (
                <li key={source.key} className={source.enabled ? undefined : "off"}>
                  <label className="setup-option">
                    <Switch checked={source.enabled} onChange={(on) => void setSource(source, on, source.folder)} label={source.name} />
                    <span className="setup-option-text">
                      <b>
                        {source.name}
                        {source.key === "medal" && !source.installed && <em className="muted"> · not on this computer</em>}
                        {source.enabled && <FolderState missing={source.missing} />}
                      </b>
                      <small>{SOURCE_TEXT[source.key]}</small>
                      <SourceCounts source={source} />
                    </span>
                  </label>
                  <ul className="setup-fields">
                    {source.folders.map((folder, index) => {
                      const first = index === 0;
                      return (
                        <li key={folder}>
                          <FolderField path={folder} quiet={!first} note={first && source.folder && <em className="muted">chosen</em>}>
                            {first && source.folder && (
                              <button type="button" className="btn btn-sm btn-ghost" title={`Back to the folder ${source.name} uses`} onClick={() => void setSource(source, source.enabled, null)}>
                                <RotateCcw size={14} /> Its own
                              </button>
                            )}
                            {first && (
                              <button type="button" className="btn btn-sm" onClick={() => void chooseFolder(source)}>
                                Change…
                              </button>
                            )}
                          </FolderField>
                        </li>
                      );
                    })}
                    {source.folders.length === 0 && (
                      <li>
                        <FolderField path={null}>
                          <button type="button" className="btn btn-sm" onClick={() => void chooseFolder(source)}>
                            Choose…
                          </button>
                        </FolderField>
                      </li>
                    )}
                  </ul>
                </li>
              ))}
            </ul>
            {/* Game media watched folders (D-301; were Other folders, D-282), under where they come from. */}
            <div className="setup-subsection">
              <header className="setup-subsection-head">
                <div>
                  <h4>
                    Game media watched folders{(data?.folders.length ?? 0) > 0 && <span className="count">{data!.folders.length}</span>}
                  </h4>
                  <p className="muted">
                    A folder you watch for one game, from any app or none (an emulator's screenshots, the Xbox Game Bar's captures…): every clip and screenshot in it is that game's, whatever its name. They show in Linked.
                  </p>
                </div>
                <GamePicker
                  games={sorted}
                  label="Watch a folder for a game"
                  onPick={async (game) => {
                    const path = await openDialog({ directory: true, multiple: false, title: "Choose the game's folder of clips and screenshots" });
                    if (typeof path === "string") await act(() => api.gameMediaFolderAdd(game, path));
                  }}
                >
                  <FolderPlus size={15} /> Add…
                </GamePicker>
              </header>
            </div>
          </div>
        </section>
        {/* Linked, then Not matched (D-279): both always there, each scrolling on its own. */}
        <div className="setup-side game-media-side">
          <section className="setup-card">
            <header className="setup-card-head">
              <div>
                <h3>
                  Linked{links.length > 0 && <span className="count">{links.length}</span>}
                </h3>
                <p className="muted">
                  What each game has, from every source. Unlink takes it off the game; your files stay where they are.
                </p>
              </div>
              <GamePicker games={sorted} label="A game's folders and files" onPick={(id) => setManaging(sorted.find((g) => g.id === id) ?? null)}>
                <Files size={14} /> A game's files…
              </GamePicker>
              <button type="button" className="icon-btn" aria-label="Linked and Not matched, larger" title="Linked and Not matched, larger" onClick={() => setLarger(true)}>
                <Maximize2 size={15} />
              </button>
            </header>
            <div className="setup-card-body">
              {linkedList}
            </div>
          </section>
          <section className="setup-card">
            <header className="setup-card-head">
              <div>
                <h3>
                  Not matched to a game{total > 0 && <span className="count">{total}</span>}
                </h3>
                <p className="muted">Names they were saved under that match no game in Arcade, or that you unlinked, left out until you link them to one.</p>
              </div>
            </header>
            <div className="setup-card-body">
              {notMatchedList}
            </div>
          </section>
        </div>
      </div>
      <Dialog open={larger} onOpenChange={setLarger} large title="Linked and Not matched" description="Every name, folder and file linked to a game, and the names waiting for one, side by side.">
        <div className="game-media-larger">
          <section>
            <h4>
              Linked{links.length > 0 && <span className="count">{links.length}</span>}
            </h4>
            <div className="game-media-larger-list">{linkedList}</div>
          </section>
          <section>
            <h4>
              Not matched to a game{total > 0 && <span className="count">{total}</span>}
            </h4>
            <div className="game-media-larger-list">{notMatchedList}</div>
          </section>
        </div>
      </Dialog>
      {managing && <GameFilesDialog game={managing} games={sorted} open onOpenChange={(open) => !open && setManaging(null)} onDone={refresh} />}
    </div>
  );
}

/** A button opening a list of the games to pick one. */
function GamePicker({ games, label, onPick, children }: { games: ArcadeGame[]; label: string; onPick: (game: number) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        {children}
      </button>
      <GamePickerDialog open={open} onOpenChange={setOpen} games={games} label={label} onPick={onPick} />
    </>
  );
}

/** The games to pick one from, found by name. */
function GamePickerDialog({ open, onOpenChange, games, label, onPick, exclude }: { open: boolean; onOpenChange: (open: boolean) => void; games: ArcadeGame[]; label: string; onPick: (game: number) => void; exclude?: number }) {
  const [filter, setFilter] = useState("");
  const shown = games.filter((g) => g.id !== exclude && g.title.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 200);
  return (
      <Dialog open={open} onOpenChange={onOpenChange} title={label}>
        <input className="input" autoFocus placeholder="Find a game" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Find a game" />
        <ul className="game-picker">
          {shown.map((game) => (
            <li key={game.id}>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onPick(game.id);
                }}
              >
                <span className="game-picker-art">{game.coverKey && <GameCover game={game} fill />}</span>
                {game.title}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="muted">No game by that name.</li>}
        </ul>
      </Dialog>
  );
}

/**
 * A game's clips and screenshots on its details (D-274): one row that scrolls sideways, so the
 * details keep their height. Add some, or a folder of its own; each one opens, moves to another
 * game or is unlinked, back into the Library (D-294). Folders & files lists where they come from
 * and every one of them.
 */
export function GamePanelMedia({ game, onClose }: { game: ArcadeGame; onClose: () => void }) {
  const media = useQuery({ queryKey: ["game-media", game.id], queryFn: () => api.gameMedia(game.id) });
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const refresh = useRefresh();
  const [picked, setPicked] = useState<"clips" | "screenshots" | null>(null);
  const [folders, setFolders] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [fromLibrary, setFromLibrary] = useState<"video" | "picture" | null>(null);
  const data = media.data;
  const clips = data?.clips ?? [];
  const screenshots = data?.screenshots ?? [];
  // Screenshots and Clips in the order of Pictures and Videos among the Library's categories (D-278).
  const categories = useCategories();
  const keys = (categories.data ?? []).map((c) => c.key);
  const picturesFirst = keys.indexOf("pictures") === -1 || keys.indexOf("videos") === -1 || keys.indexOf("pictures") < keys.indexOf("videos");
  const kinds: ("screenshots" | "clips")[] = picturesFirst ? ["screenshots", "clips"] : ["clips", "screenshots"];
  const counts = { clips: clips.length, screenshots: screenshots.length };
  const tab = picked ?? kinds.find((kind) => counts[kind] > 0) ?? kinds[0];
  const list = tab === "clips" ? clips : screenshots;
  const sorted = [...(games.data ?? [])].sort((a, b) => a.title.localeCompare(b.title));
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      refresh();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const addFiles = async () => {
    const paths = await openDialog({
      multiple: true,
      title: `Add clips or screenshots of ${game.title}`,
      filters: [{ name: "Clips and screenshots", extensions: ["mp4", "mkv", "webm", "mov", "avi", "png", "jpg", "jpeg", "bmp", "webp"] }],
    });
    const list = Array.isArray(paths) ? paths : typeof paths === "string" ? [paths] : [];
    if (list.length) await run(() => api.gameMediaAddFiles(game.id, list));
  };
  return (
    <div className="game-media">
      <div className="game-media-head">
        <div className="segmented game-media-tabs" role="tablist" aria-label="Screenshots and clips">
          {kinds.map((kind) => (
            <button key={kind} type="button" role="tab" aria-selected={tab === kind} aria-pressed={tab === kind} onClick={() => setPicked(kind)}>
              {kind === "clips" ? <Clapperboard size={14} aria-hidden /> : <Image size={14} aria-hidden />} {kind === "clips" ? "Clips" : "Screenshots"}{" "}
              <span className="count">{counts[kind]}</span>
            </button>
          ))}
        </div>
        <span className="game-media-tools">
          <button type="button" className="btn btn-sm" title="Where its clips and screenshots come from, and each one of them" onClick={() => setFolders(true)}>
            <FolderOpen size={14} /> Folders & files
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="btn btn-sm">
                <Plus size={14} /> Add <ChevronDown size={14} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="menu" align="end" sideOffset={4}>
                <DropdownMenu.Item className="menu-item" onSelect={() => void addFiles()}>
                  <FolderOpen size={15} /> From files…
                </DropdownMenu.Item>
                {kinds.map((kind) => (
                  <DropdownMenu.Item key={kind} className="menu-item" onSelect={() => setFromLibrary(kind === "clips" ? "video" : "picture")}>
                    <Library size={15} /> {kind === "clips" ? "From Videos…" : "From Pictures…"}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </span>
      </div>
      {/* One height whichever tab, empty or full, with its bar or without (D-306): the details keep their size. */}
      <div className="game-media-body">
        {list.length === 0 ? (
          <p className="muted game-media-empty">{tab === "clips" ? "No clips of it yet." : "No screenshots of it yet."}</p>
        ) : (
          <MediaStrip key={tab}>
            {list.map((file, index) => (
              <MediaTile key={file.id} file={file} games={sorted} game={game.id} onOpen={() => setViewing(index)} onRun={run} />
            ))}
          </MediaStrip>
        )}
      </div>
      {viewing != null && list.length > 0 && (
        <MediaViewer files={list} index={Math.min(viewing, list.length - 1)} onIndex={setViewing} onClose={() => setViewing(null)} onLeave={onClose} game={game.title} />
      )}
      {error && <p className="notice danger">{error}</p>}
      {fromLibrary && (
        <LibraryPickerDialog
          kind={fromLibrary}
          game={game.title}
          onClose={() => setFromLibrary(null)}
          onPick={(items) => {
            setPicked(fromLibrary === "video" ? "clips" : "screenshots");
            void run(() => api.gameMediaAddItems(game.id, items));
          }}
        />
      )}
      {folders && <GameFilesDialog game={game} games={sorted} open onOpenChange={setFolders} onDone={refresh} />}
    </div>
  );
}

/**
 * A game's Folders & files (D-282, D-294): the folders its clips and screenshots come from (its
 * Other folders, and the folders Medal's and Steam's were found in, by name), then every file,
 * those linked one by one first. A folder or a name unlinked takes what came from it off the game
 * and out of the Library (D-298); only a file linked one by one (from files or from the Library) is
 * unlinked or moved by itself, and unlinked it's back in the Library as any other picture or video.
 * Its file stays where it was; Digitify never deletes it.
 */
function GameFilesDialog({ game, games, open, onOpenChange, onDone }: { game: ArcadeGame; games: ArcadeGame[]; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const media = useQuery({ queryKey: ["game-media", game.id], queryFn: () => api.gameMedia(game.id) });
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<GameMediaFile | null>(null);
  const data = media.data;
  const files = [...(data?.clips ?? []), ...(data?.screenshots ?? [])];
  const singles = files.filter((f) => f.single);
  const fromFolders = files.filter((f) => !f.single);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      onDone();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const addFolder = async () => {
    const path = await openDialog({ directory: true, multiple: false, title: `Choose a folder of ${game.title}'s clips and screenshots` });
    if (typeof path === "string") await run(() => api.gameMediaFolderAdd(game.id, path));
  };
  const fileRow = (file: GameMediaFile) => (
    <li key={file.id}>
      <span className="game-files-kind" title={file.video ? "Clip" : "Screenshot"}>
        {file.video ? <Clapperboard size={15} aria-label="Clip" /> : <Image size={15} aria-label="Screenshot" />}
      </span>
      <span className="arcade-folder-text">
        <span title={file.path}>{nameOf(file.path)}</span>
        <small className="muted" title={folderOf(file.path)}>
          {file.video ? "Clip" : "Screenshot"} · {file.single ? singleOrigin(file.source) : (SOURCE_NAMES[file.source] ?? file.source)} · {folderOf(file.path)}
        </small>
      </span>
      {file.single && (
        <>
          <button type="button" className="icon-btn" aria-label={`Move ${nameOf(file.path)} to another game`} title="Move to another game" onClick={() => setMoving(file)}>
            <Link2 size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Unlink ${nameOf(file.path)}`}
            title={`Unlink: off this game, back to ${file.video ? "Videos" : "Pictures"} as any other; the file stays where it is`}
            onClick={() => void run(() => api.gameMediaUnassign([file.id]))}
          >
            <Unlink size={15} />
          </button>
        </>
      )}
    </li>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={`${game.title}'s folders & files`}
      description="Where its clips and screenshots come from, and each one of them. Those from Medal, Steam or a watched folder go with it: unlinking the name or folder takes them off the game and out of the Library. Those added one by one are moved or unlinked each by itself, back into the Library as any other. No file is ever touched."
    >
      <div className="game-files">
        {/* Its watched folders and its files, each in a box of its own (D-301). */}
        <section className="game-files-box">
          <h4>
            Watched folders <span className="count">{data?.locations.length ?? 0}</span>
          </h4>
          <ul className="arcade-folders">
            {(data?.locations ?? []).map((location) => (
              <li key={`${location.folderId ?? location.source}:${location.path}:${location.name ?? ""}`}>
                {/* A name's folders together (D-300): Medal's clips, screenshots and edits of it. */}
                <span className="arcade-folder-text">
                  {location.paths.map((path) => (
                    <span key={path} className="game-files-path">
                      <OpenFolderButton path={path} />
                      <span title={path}>{path}</span>
                    </span>
                  ))}
                  <small className="muted">
                    {location.folderId != null ? "Game media watched folder" : `${SOURCE_NAMES[location.source] ?? location.source} · automatic watched folder`}
                    {location.name && location.folderId == null ? ` · "${location.name}"` : ""} · {plural(location.clips, "clip", "clips")} · {plural(location.screenshots, "screenshot", "screenshots")}
                  </small>
                </span>
                <FolderState missing={location.missing} />
                {location.folderId != null ? (
                  <button type="button" className="icon-btn" aria-label={`Unlink ${location.path}`} title="Unlink: stop reading it; what came from it leaves this game and the Library (the files stay where they are)" onClick={() => void run(() => api.gameMediaFolderRemove(location.folderId!))}>
                    <Unlink size={15} />
                  </button>
                ) : location.name ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Unlink ${location.name}`}
                    title={`Unlink "${location.name}": every file saved under that name leaves this game and the Library until you link it again from Not matched (the files stay where they are)`}
                    onClick={() => void run(() => api.gameMediaLink(location.name!, null))}
                  >
                    <Unlink size={15} />
                  </button>
                ) : null}
              </li>
            ))}
            {data && !data.locations.length && <li className="muted">None yet.</li>}
          </ul>
          <button type="button" className="btn btn-sm" onClick={() => void addFolder()}>
            <FolderPlus size={15} /> Add a watched folder…
          </button>
        </section>
        <section className="game-files-box">
          <h4>
            Files <span className="count">{files.length}</span>
            <small className="muted">
              {plural(data?.clips.length ?? 0, "clip", "clips")} · {plural(data?.screenshots.length ?? 0, "screenshot", "screenshots")}
            </small>
          </h4>
          {data && files.length === 0 && <p className="muted">No clips or screenshots of it yet.</p>}
          <div className="game-files-list">
            {singles.length > 0 && (
              <>
                <h5>Linked one by one</h5>
                <ul className="arcade-folders">{singles.map(fileRow)}</ul>
              </>
            )}
            {fromFolders.length > 0 && (
              <>
                <h5>From Medal, Steam and its watched folders</h5>
                <ul className="arcade-folders">{fromFolders.map(fileRow)}</ul>
              </>
            )}
          </div>
        </section>
      </div>
      {error && <p className="notice danger">{error}</p>}
      <GamePickerDialog
        open={moving != null}
        onOpenChange={(next) => !next && setMoving(null)}
        games={games}
        exclude={game.id}
        label="Move to another game"
        onPick={(other) => {
          const file = moving;
          setMoving(null);
          if (file) void run(() => api.gameMediaMove([file.id], other));
        }}
      />
    </Dialog>
  );
}

/**
 * Videos or pictures already in the library, to give to a game (D-276): those no game has, newest
 * first, found by name, several ticked at once.
 */
function LibraryPickerDialog({ kind, game, onClose, onPick }: { kind: "video" | "picture"; game: string; onClose: () => void; onPick: (items: number[]) => void }) {
  const list = useQuery({ queryKey: ["game-media-candidates", kind], queryFn: () => api.gameMediaCandidates(kind) });
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const words = filter.trim().toLowerCase();
  const shown = (list.data ?? []).filter((c) => !words || c.title.toLowerCase().includes(words)).slice(0, 300);
  const toggle = (id: number) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const where = kind === "video" ? "Videos" : "Pictures";
  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={`Add from ${where}`}
      description={`${kind === "video" ? "Videos" : "Pictures"} of your library that no game has. They stay where they are and in ${where}, and also show as ${game}'s.`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={chosen.size === 0}
            onClick={() => {
              onPick([...chosen]);
              onClose();
            }}
          >
            {chosen.size ? `Add ${chosen.size}` : "Add"}
          </button>
        </>
      }
    >
      <input className="input" autoFocus placeholder={`Find in ${where}`} value={filter} onChange={(event) => setFilter(event.target.value)} aria-label={`Find in ${where}`} />
      {list.isLoading ? (
        <p className="muted">Looking…</p>
      ) : shown.length === 0 ? (
        <p className="muted">{words ? "Nothing by that name." : `Every one of ${where} already has its game, or there are none.`}</p>
      ) : (
        <ul className="library-picker">
          {shown.map((candidate) => (
            <li key={candidate.id}>
              <button type="button" aria-pressed={chosen.has(candidate.id)} title={candidate.title} onClick={() => toggle(candidate.id)}>
                <span className="library-picker-art">
                  <Cover item={{ title: candidate.title, coverKey: candidate.coverKey, handler: kind === "video" ? "video" : "image" }} />
                  {chosen.has(candidate.id) && (
                    <span className="library-picker-tick" aria-hidden>
                      <Check size={15} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="library-picker-title">{candidate.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/**
 * The row of clips or screenshots (D-275): it scrolls sideways by wheel, trackpad or its bar, and
 * by the round arrows at its ends, a screenful at a time, each showing only when there's more that way.
 */
function MediaStrip({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const strip = ref.current;
    if (!strip) return;
    setEnds({ left: strip.scrollLeft > 2, right: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2 });
  }, []);
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [measure, children]);
  const go = (way: -1 | 1) => {
    const strip = ref.current;
    if (strip) strip.scrollBy({ left: way * Math.max(160, strip.clientWidth - 160), behavior: "smooth" });
  };
  return (
    <div className="game-media-row">
      <ul ref={ref} className="game-media-strip" onScroll={measure}>
        {children}
      </ul>
      {ends.left && (
        <button type="button" className="round-btn game-media-arrow left" aria-label="Scroll left" onClick={() => go(-1)}>
          <ChevronLeft size={18} />
        </button>
      )}
      {ends.right && (
        <button type="button" className="round-btn game-media-arrow right" aria-label="Scroll right" onClick={() => go(1)}>
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}

/**
 * A clip or screenshot opened from a game's details (D-275): a simple viewer over the details,
 * with previous and next (and the arrow keys), and a way to the library's own player or viewer.
 */
function MediaViewer({ files, index, onIndex, onClose, onLeave, game }: { files: GameMediaFile[]; index: number; onIndex: (index: number) => void; onClose: () => void; onLeave: () => void; game: string }) {
  const navigate = useNavigate();
  const file = files[index];
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [file.id]);
  const step = useCallback((way: -1 | 1) => onIndex(Math.max(0, Math.min(files.length - 1, index + way))), [files.length, index, onIndex]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("input, textarea")) return;
      if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);
  const openInLibrary = () => {
    onClose();
    onLeave();
    // The game's collection in Videos or Pictures (D-277); its own page if it's in none.
    const scope = file.video ? "videos" : "pictures";
    if (file.collection != null) void navigate({ to: "/library/$scope", params: { scope }, search: { collection: file.collection } });
    else if (file.video) void navigate({ to: "/watch/$id", params: { id: String(file.id) } });
    else void navigate({ to: "/view/$id", params: { id: String(file.id) } });
  };
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="media-viewer-overlay" />
        <RadixDialog.Content className="media-viewer" aria-describedby={undefined}>
          <header className="media-viewer-head">
            <div className="media-viewer-title">
              <RadixDialog.Title>{file.title}</RadixDialog.Title>
              <small className="muted">
                {game} · {file.video ? "Clip" : "Screenshot"} {index + 1} of {files.length} · {SOURCE_NAMES[file.source] ?? file.source}
              </small>
            </div>
            <button type="button" className="btn btn-sm" onClick={openInLibrary}>
              <ExternalLink size={14} /> {file.video ? "Open in Videos" : "Open in Pictures"}
            </button>
            <RadixDialog.Close className="round-btn" aria-label="Close">
              <X size={18} />
            </RadixDialog.Close>
          </header>
          <div className="media-viewer-stage">
            {file.video ? (
              failed ? (
                <div className="media-viewer-cant">
                  <Film size={28} aria-hidden />
                  <p>This clip can't play here.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={openInLibrary}>
                    Play it in Videos
                  </button>
                </div>
              ) : (
                <ClipPlayer key={file.id} src={gameClipUrl(file.id)} onError={() => setFailed(true)} />
              )
            ) : (
              <img key={file.id} src={pictureUrl(file.id)} alt={file.title} draggable={false} />
            )}
            <button type="button" className="round-btn media-viewer-step left" aria-label="Previous" disabled={index === 0} onClick={() => step(-1)}>
              <ChevronLeft size={22} />
            </button>
            <button type="button" className="round-btn media-viewer-step right" aria-label="Next" disabled={index === files.length - 1} onClick={() => step(1)}>
              <ChevronRight size={22} />
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/**
 * A clip in the viewer (D-286): whole, at its own proportions, with its own controls below it rather
 * than over it: play, a timeline to see where it is and go anywhere in it, the time, and its volume.
 * Space plays and pauses; a click on the picture too.
 */
function ClipPlayer({ src, onError }: { src: string; onError: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  // Its volume (D-286): 50% to begin with, then as last set, kept with Settings › Sound's (D-289).
  const sound = useKeptVolume("clips");
  const toggle = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused || el.ended) void el.play().catch(() => {});
    else el.pause();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || (event.target instanceof Element && event.target.closest("input:not([type=range]), textarea, button"))) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  const seek = (to: number) => {
    const el = video.current;
    if (!el || !Number.isFinite(to)) return;
    el.currentTime = Math.max(0, Math.min(duration || 0, to));
    setTime(el.currentTime);
  };
  const shown = sound.muted ? 0 : sound.volume / 100;
  return (
    <div className="clip-player">
      <div className="clip-player-frame">
        <video
          ref={(element) => {
            video.current = element;
            sound.ref(element);
          }}
          src={src}
          autoPlay
          playsInline
          onClick={toggle}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          onEnded={() => setPaused(true)}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
          onVolumeChange={sound.onVolumeChange}
          onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onError={onError}
        />
      </div>
      <div className="clip-controls">
        <button type="button" className="round-btn clip-play" aria-label={paused ? "Play" : "Pause"} title={paused ? "Play (Space)" : "Pause (Space)"} onClick={toggle}>
          {paused ? <Play size={17} /> : <Pause size={17} />}
        </button>
        <span className="clip-time">{clock(time)}</span>
        <input
          type="range"
          className="clip-timeline"
          aria-label="Where in the clip"
          min={0}
          max={duration || 0}
          step={0.01}
          value={Math.min(time, duration || 0)}
          style={{ "--fill": `${duration ? (time / duration) * 100 : 0}%` } as CSSProperties}
          onChange={(event) => seek(Number(event.target.value))}
        />
        <span className="clip-time">{clock(duration)}</span>
        <button type="button" className="round-btn" aria-label={sound.muted ? "Unmute" : "Mute"} title={sound.muted ? "Unmute" : "Mute"} onClick={() => sound.setMuted(!sound.muted)}>
          {shown === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <input
          type="range"
          className="clip-volume"
          aria-label="Clip volume"
          min={0}
          max={100}
          value={Math.round(shown * 100)}
          style={{ "--fill": `${shown * 100}%` } as CSSProperties}
          onChange={(event) => sound.setVolume(Number(event.target.value))}
        />
        <span className="clip-time clip-volume-value">{Math.round(shown * 100)}%</span>
      </div>
    </div>
  );
}

function MediaTile({ file, games, game, onOpen, onRun }: { file: GameMediaFile; games: ArcadeGame[]; game: number; onOpen: () => void; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const [moving, setMoving] = useState(false);
  return (
    <li className={file.video ? "video" : undefined}>
      <button type="button" className="game-media-open" title={file.title} aria-label={file.title} onClick={onOpen}>
        <Cover item={{ title: file.title, coverKey: file.coverKey, handler: file.video ? "video" : "image" }} />
        {file.video && <Film size={14} className="game-media-kind" aria-hidden />}
      </button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" className="icon-btn game-media-more" aria-label={`More for ${file.title}`}>
            <MoreHorizontal size={15} />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu" align="end" sideOffset={4}>
            <DropdownMenu.Label className="menu-label" title={file.path}>
              {file.single ? singleOrigin(file.source) : (SOURCE_NAMES[file.source] ?? file.source)}
            </DropdownMenu.Label>
            {file.single ? (
              <>
                <DropdownMenu.Item className="menu-item" onSelect={() => setMoving(true)}>
                  <Link2 size={15} /> Move to another game…
                </DropdownMenu.Item>
                <DropdownMenu.Item className="menu-item" onSelect={() => void onRun(() => api.gameMediaUnassign([file.id]))}>
                  <Unlink size={15} /> Unlink (back to {file.video ? "Videos" : "Pictures"}, the file stays)
                </DropdownMenu.Item>
              </>
            ) : (
              <DropdownMenu.Label className="menu-label game-media-goes">{goesWith(file.source)}</DropdownMenu.Label>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <GamePickerDialog open={moving} onOpenChange={setMoving} games={games} exclude={game} label="Move to another game" onPick={(other) => void onRun(() => api.gameMediaMove([file.id], other))} />
    </li>
  );
}
