import { useEffect, useRef, useState } from "react";
import { ReviewPanel } from "../../components/Review";
import { createPortal } from "react-dom";
import { DropdownMenu } from "radix-ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Info, Tag, ChevronDown, Clock, FolderOpen, Heart, ImagePlus, Layers, Pencil, Play, RotateCcw, Trash, X } from "lucide-react";
import { api, errorText, type ArcadeEmulator, type ArcadeGame } from "../../lib/api";
import { usePreferences } from "../../lib/preferences";
import { useGameCover } from "./GameCoverMenu";
import { GamePanelMedia } from "./GameMedia";
import { CollectionMenu } from "./Collections";
import { chooseGameIcon } from "./GameMenu";
import { GameIcon, ICONS_KEY } from "./GameList";
import { consoleOf, gameAspect, GameCover, lastPlayed, PLATFORM_NAMES, playTime, playsIn, STORE_NAMES } from "./shared";

/** A game's panel in Arcade (D-034 onward): its cover, Play, time played, review, keywords, the
 *  emulator it plays in, its file, favorites, completed, cover and collections. */

/**
 * A game's time played (D-043, D-378). You set its whole total; what Digitify counted stays apart,
 * so the total keeps rising as you play. Reset goes back to what was counted: Digitify's time, or
 * for a Steam game Steam's when it's more.
 */
function TimePlayedEditor({ game, onSave }: { game: ArcadeGame; onSave: (extraSeconds: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const steamGame = game.store === "steam";
  const counted = useQuery({
    queryKey: ["arcade-counted-time", game.id, game.playSeconds],
    queryFn: () => api.arcadeCountedTime(game.id),
    enabled: editing && steamGame,
  });
  if (!editing) {
    return (
      <button
        type="button"
        className="btn btn-sm btn-ghost arcade-extra-edit"
        onClick={() => {
          setHours(String(Math.floor(game.playSeconds / 3600)));
          setMinutes(String(Math.floor((game.playSeconds % 3600) / 60)));
          setEditing(true);
        }}
      >
        <Pencil size={13} /> Edit time played
      </button>
    );
  }
  const digitify = game.playSeconds - game.extraSeconds;
  const steam = counted.data?.steamSeconds ?? null;
  // What Reset brings back: Steam's time when it's more than Digitify's, as Steam's hours does (D-167).
  const resetExtra = Math.max(0, (steam ?? 0) - digitify);
  const total = (Math.max(0, Math.floor(Number(hours)) || 0) * 60 + Math.max(0, Math.floor(Number(minutes)) || 0)) * 60;
  const unchanged = total === Math.floor(game.playSeconds / 60) * 60;
  const tooLow = total < Math.floor(digitify / 60) * 60;
  const canReset = game.extraSeconds !== resetExtra && (!steamGame || counted.isSuccess);
  return (
    <form
      className="arcade-extra-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (tooLow) return;
        if (!unchanged) onSave(Math.max(0, total - digitify));
        setEditing(false);
      }}
    >
      <span>Time played in all</span>
      <label>
        <input className="input" type="number" min={0} inputMode="numeric" value={hours} onChange={(event) => setHours(event.target.value)} aria-label="Hours" autoFocus /> h
      </label>
      <label>
        <input className="input" type="number" min={0} max={59} inputMode="numeric" value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-label="Minutes" /> min
      </label>
      <button type="submit" className="btn btn-sm btn-primary" disabled={tooLow}>
        Save
      </button>
      <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
        Cancel
      </button>
      {canReset && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          title="Take out the time you set, back to what was counted"
          onClick={() => {
            onSave(resetExtra);
            setEditing(false);
          }}
        >
          <RotateCcw size={13} /> Reset
        </button>
      )}
      <small className={tooLow ? "arcade-extra-hint warn" : "arcade-extra-hint"}>
        {tooLow ? `At least ${playTime(digitify)}: what Digitify counted.` : digitify >= 60 ? `Digitify counted ${playTime(digitify)}` : "Digitify hasn't counted any yet"}
        {steamGame && !tooLow && (counted.isLoading ? " · reading Steam's…" : steam !== null ? ` · Steam has ${playTime(steam)}` : "")}
        {!tooLow && ". It keeps adding the time you play."}
      </small>
    </form>
  );
}

/**
 * A game's own keywords (D-160): words it's found by in the search and in dynamic collections, as if
 * they were in its name. Enter or a comma adds one; × or Backspace in the empty field takes one out.
 */
function KeywordsEditor({ keywords, onSave }: { keywords: string[]; onSave: (keywords: string[]) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    const words = text.split(",").map((w) => w.trim()).filter(Boolean);
    setText("");
    if (words.length) onSave([...keywords, ...words.filter((w) => !keywords.some((k) => k.toLowerCase() === w.toLowerCase()))]);
  };
  return (
    <div className="keywords">
      {keywords.map((keyword) => (
        <span key={keyword} className="keyword">
          {keyword}
          <button type="button" aria-label={`Take out ${keyword}`} onClick={() => onSave(keywords.filter((k) => k !== keyword))}>
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        className="keyword-input"
        value={text}
        placeholder={keywords.length ? "Add another" : "Add a keyword"}
        aria-label="Add a keyword"
        maxLength={80}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            add();
          } else if (event.key === "Backspace" && !text && keywords.length) {
            onSave(keywords.slice(0, -1));
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

export function GamePanel({ game, playing, onClose, onPlay }: { game: ArcadeGame; playing: number[]; onClose: () => void; onPlay: () => void }) {
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();
  const [error, setError] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const cover = useGameCover(game);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      refresh();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  // A window of its own over Arcade (D-199), as a game's page in Epic Games' library: it takes the
  // keys as it opens, and Escape closes it (one of its menus or dialogs first).
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, [game.id]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || naming != null) return;
      const above = [...document.querySelectorAll("[role=menu], [role=dialog]")].some((el) => el !== panel.current);
      if (!above) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, naming]);
  const rename = async () => {
    if (naming == null) return;
    await run(() => api.arcadeRename(game.id, naming));
    setNaming(null);
  };
  const pc = game.platform === "pc";
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus });
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const icons = useQuery({ queryKey: ICONS_KEY, queryFn: api.arcadeGameIcons, staleTime: 60_000 }).data ?? {};
  // Where a PC game starts: its own launcher's name (Minecraft's, though it shows as Xbox's, D-236).
  const emulator = pc ? (game.store ? STORE_NAMES[game.store] : consoleOf(game)) : playsIn(game, preferences.arcade, status.data);
  // The emulators found that play its console, to pick one for this game alone (D-148).
  const players = (status.data?.consoles.find((c) => c.key === game.platform)?.players ?? []).filter((key) => status.data?.emulators.find((e) => e.key === key)?.found);
  const consoleDefault = playsIn({ ...game, emulator: null }, preferences.arcade, status.data);
  const played = lastPlayed(game.lastPlayedAt);
  // On the page's own layer, so it stays put however the page scrolls.
  return createPortal(
    <div className="arcade-panel-scrim" onClick={onClose}>
      <section ref={panel} className="arcade-panel" role="dialog" aria-modal="true" aria-label={game.title} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="round-btn arcade-panel-close" aria-label="Close" onClick={onClose}>
          <X size={17} />
        </button>
        {/* Only this part scrolls, when a short window can't hold it all; the X stays (D-271). */}
        <div className="arcade-panel-scroll">
        {/* Its cover, its name and Play over its own cover, blurred (D-199). */}
        <div className="arcade-panel-hero">
          <div className="arcade-panel-backdrop" aria-hidden>
            <GameCover game={game} fill />
          </div>
          <div className="arcade-panel-art" style={{ aspectRatio: gameAspect(game), ["--aspect" as string]: gameAspect(game) }}>
            <GameCover game={game} size="cover" />
          </div>
          <div className="arcade-panel-head">
            {naming == null ? (
              <h2 className="arcade-panel-title">
                {game.title}
                <button type="button" className="icon-btn" aria-label="Rename" title="Rename" onClick={() => setNaming(game.title)}>
                  <Pencil size={15} />
                </button>
              </h2>
            ) : (
              <form
                className="arcade-rename"
                onSubmit={(event) => {
                  event.preventDefault();
                  void rename();
                }}
              >
                <input className="input" autoFocus value={naming} onChange={(event) => setNaming(event.target.value)} onKeyDown={(event) => event.key === "Escape" && setNaming(null)} aria-label="Name" />
                <button type="submit" className="btn btn-sm btn-primary">Save</button>
                <button type="button" className="btn btn-sm" onClick={() => setNaming(null)}>Cancel</button>
              </form>
            )}
            <p className="arcade-panel-sub">{pc ? (game.store ? `PC · starts through ${emulator}` : "PC · added by you · starts by itself") : `${PLATFORM_NAMES[game.platform]}${game.gameId ? ` · ${game.gameId}` : ""} · plays in ${emulator}`}</p>
            <div className="arcade-panel-main">
              <button type="button" className="btn btn-primary arcade-panel-play" disabled={playing.includes(game.id)} onClick={onPlay}>
                <Play size={17} fill="currentColor" /> {playing.includes(game.id) ? "Playing…" : "Play"}
              </button>
              <button type="button" className="btn" aria-pressed={game.isFavorite} onClick={() => void run(() => api.arcadeSetFavorite(game.id, !game.isFavorite))}>
                <Heart size={16} fill={game.isFavorite ? "currentColor" : "none"} /> {game.isFavorite ? "Favorite" : "Add to favorites"}
              </button>
              <button type="button" className="btn arcade-complete-btn" aria-pressed={!!game.completedAt} onClick={() => void run(() => api.arcadeSetCompleted([game.id], !game.completedAt))}>
                <BadgeCheck size={16} /> {game.completedAt ? "Completed" : "Mark as completed"}
              </button>
            </div>
            {game.path === "store://minecraft/java" && (
              // Mojang's launcher can't be asked to start the game itself (D-155); Prism Launcher's instances can.
              <p className="arcade-panel-note">
                <Info size={15} aria-hidden />
                <span>
                  Play opens the Minecraft Launcher, where you press Play. To start Minecraft straight away, use <b>Prism Launcher</b>: sign in there once with your Microsoft account, and each of its instances shows here and starts directly.
                </span>
              </p>
            )}
          </div>
        </div>
        <div className="arcade-panel-body">
          <dl className="arcade-panel-facts">
            <div>
              <dt>
                <Clock size={14} /> Played
              </dt>
              <dd>
                {playTime(game.playSeconds)}
                {game.playCount > 0 ? ` · ${game.playCount} ${game.playCount === 1 ? "session" : "sessions"}` : ""}
                {game.extraSeconds > 0 && <span className="arcade-extra"> · {playTime(game.extraSeconds)} added by you</span>}
                <TimePlayedEditor game={game} onSave={(seconds) => void run(() => api.arcadeSetExtraTime(game.id, seconds))} />
              </dd>
            </div>
            <div>
              <dt>Last played</dt>
              <dd>{played ?? "Not yet"}</dd>
            </div>
            {game.completedAt && (
              <div>
                <dt>
                  <BadgeCheck size={14} /> Completed
                </dt>
                <dd>{new Date(game.completedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</dd>
              </div>
            )}
            {!pc && !game.retroarch && players.length > 0 && (
              <div>
                <dt>Plays in</dt>
                <dd>
                  <select
                    className="input arcade-emulator-pick"
                    aria-label="Emulator for this game"
                    value={game.emulator ?? ""}
                    onChange={(event) => void run(() => api.arcadeSetGameEmulator(game.id, (event.target.value || null) as ArcadeEmulator | null))}
                  >
                    <option value="">{`${PLATFORM_NAMES[game.platform]}'s emulator (${consoleDefault})`}</option>
                    {players.map((key) => (
                      <option key={key} value={key}>
                        {status.data?.emulators.find((e) => e.key === key)?.name ?? key}
                      </option>
                    ))}
                    {game.emulator && !players.includes(game.emulator) && <option value={game.emulator}>{`${game.emulator} (not found)`}</option>}
                  </select>
                  <small className="muted">Only this game; the console's other games keep theirs.</small>
                </dd>
              </div>
            )}
            {(!pc || !game.store) && (
              <div>
                <dt>{pc ? "Program" : "File"}</dt>
                <dd title={game.path}>
                  {game.path.split(/[\\/]/).pop()}
                  {game.size ? ` · ${fileSize(game.size)}` : ""}
                </dd>
              </div>
            )}
            <div className="wide">
              <dt>Your review</dt>
              <dd>
                <ReviewPanel compact rating={game.rating} note={game.note} onSave={(rating, note) => void run(() => api.arcadeSetReview(game.id, rating, note))} />
              </dd>
            </div>
            <div className="wide">
              <dt>
                <Tag size={13} aria-hidden /> Keywords
              </dt>
              <dd>
                <KeywordsEditor keywords={game.keywords} onSave={(keywords) => void run(() => api.arcadeSetKeywords(game.id, keywords))} />
              </dd>
            </div>
          </dl>
          {/* Its clips and screenshots (D-274). */}
          <GamePanelMedia game={game} onClose={onClose} />
          <div className="arcade-panel-actions">
            {/* One menu for its cover (D-121): covers found to choose from, a picture of yours, or its own back. */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="btn">
                  <ImagePlus size={16} /> Cover <ChevronDown size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="menu" align="start" sideOffset={8}>
                  {cover.items}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            {cover.dialogs}
            {/* Its icon in the list (D-203), as in its ⋯. */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button type="button" className="btn arcade-panel-icon">
                  <GameIcon game={game} icon={icons[game.id]} /> Icon <ChevronDown size={14} />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="menu" align="start" sideOffset={8}>
                  <DropdownMenu.Item className="menu-item" onSelect={() => void run(() => chooseGameIcon(game))}>
                    <ImagePlus size={17} /> Choose an icon…
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="menu-item" disabled={!game.hasIcon} onSelect={() => void run(() => api.arcadeSetIcon(game.id, null))}>
                    <RotateCcw size={17} /> Use default icon
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <CollectionMenu ids={[game.id]} games={games.data}>
              <button type="button" className="btn">
                <Layers size={16} /> Collections <ChevronDown size={14} />
              </button>
            </CollectionMenu>
            <button type="button" className="btn" onClick={() => void run(() => api.arcadeReveal(game.id))}>
              <FolderOpen size={16} /> {pc ? "Show folder" : "Show file"}
            </button>
            <button
              type="button"
              className="btn btn-danger arcade-panel-remove"
              title={pc ? "Takes it off Arcade's list; it stays installed (Configuration can show it again)" : "Takes it off Arcade's list; the file stays where it is"}
              onClick={() =>
                void run(async () => {
                  await api.arcadeForget(game.id);
                  onClose();
                })
              }
            >
              <Trash size={16} /> Remove from Digitify
            </button>
          </div>
          {(error ?? cover.error) && <p className="notice danger">{error ?? cover.error}</p>}
        </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

function fileSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
