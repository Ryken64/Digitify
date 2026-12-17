import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { arrayMove, useReorder } from "../../lib/reorder";
import { usePreferences, type ArcadeFilter } from "../../lib/preferences";
import { Switch } from "../../components/common";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../lib/api";
import { date } from "../../lib/format";
import { addProgramGame, ALWAYS, arcadeFilters, CONSOLE_MAKERS, FILTER_LABELS, filledFilters } from "../arcade/shared";
import { LogoMark } from "../arcade/logos";
import { Setup } from "../arcade/Setup";
import { Setting } from "./Setting";

/** Settings › Arcade (D-038): the views' order, which ones show, and one "All games" or two. */
export function ArcadeSettings() {
  const { preferences, update } = usePreferences();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus });
  const [addError, setAddError] = useState<string | null>(null);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
    void queryClient.invalidateQueries({ queryKey: ["arcade-status"] });
  };
  const addGame = async () => {
    setAddError(null);
    try {
      if ((await addProgramGame(preferences.arcade.downloadCovers)) != null) refresh();
    } catch (reason) {
      setAddError(errorText(reason));
    }
  };
  const arcade = preferences.arcade;
  // The rows in their order, hidden ones included: every store and console this system has, with
  // or without games, so all of them can be arranged ahead (D-237); those with none are greyed.
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const rows = arcadeFilters(arcade, true);
  const filled = filledFilters(games.data);
  const empty = (filter: ArcadeFilter) => !!filled && !ALWAYS.includes(filter) && !filled.has(filter);

  const arrange = (next: ArcadeFilter[]) =>
    update((c) => {
      // Back to the saved order: views this system doesn't have keep their place after the one before them.
      const order = [...next];
      c.arcade.filterOrder.forEach((filter, index) => {
        if (order.includes(filter)) return;
        const before = c.arcade.filterOrder.slice(0, index).reverse().find((f) => order.includes(f));
        order.splice(before ? order.indexOf(before) + 1 : 0, 0, filter);
      });
      return { arcade: { ...c.arcade, filterOrder: order } };
    });
  // A maker's consoles are one row with its consoles inside (D-183), as in Arcade's own menu: the
  // groups and the views move among themselves, and a group's consoles within it.
  const entries = groupViews(rows);
  const flatten = (list: ViewEntry[]) => list.flatMap((e) => (typeof e === "string" ? [e] : e.filters));
  const move = (index: number, delta: number) => arrange(flatten(arrayMove(entries, index, index + delta)));
  const order = useReorder((from, to) => arrange(flatten(arrayMove(entries, from, to))));
  const arrangeIn = (maker: string, filters: ArcadeFilter[]) => arrange(flatten(entries.map((e) => (typeof e !== "string" && e.maker === maker ? { maker, filters } : e))));
  const show = (filter: ArcadeFilter, shown: boolean) =>
    update((c) => {
      const hidden = c.arcade.hiddenFilters.filter((f) => f !== filter);
      return { arcade: { ...c.arcade, hiddenFilters: shown ? hidden : [...hidden, filter] } };
    });

  return (
    <section className="panel" id="arcade">
      <h2>Arcade</h2>
      <Setting
        title="While a game runs"
        text={
          arcade.whilePlaying === "quit"
            ? "Digitify closes once the game starts and stays closed until you open it again. Time played isn't counted, since Digitify isn't running."
            : arcade.whilePlaying === "hide"
              ? "Digitify hides, then comes back when the game ends; a song you're playing goes on."
              : "Digitify stays open and silences its menu music until the game ends; a song you're playing goes on. You can turn the menu music back on (or off again) meanwhile."
        }
      >
        <select
          className="select"
          style={{ width: 260 }}
          aria-label="While a game runs"
          value={arcade.whilePlaying}
          onChange={(event) => update((c) => ({ arcade: { ...c.arcade, whilePlaying: event.target.value as typeof arcade.whilePlaying } }))}
        >
          <option value="stay">Stay open and mute the music</option>
          <option value="hide">Hide, and come back after</option>
          <option value="quit">Close Digitify completely</option>
        </select>
      </Setting>
      <Setting
        title="Games at once"
        text={
          arcade.maxGames === 0
            ? "Start as many games as you like at the same time. Games started outside Digitify are counted too, though they're never stopped."
            : `Up to ${arcade.maxGames === 1 ? "one game" : `${arcade.maxGames} games`} started from Digitify can run at the same time; another waits until one closes. Games started outside Digitify are counted too, though they're never stopped.`
        }
      >
        <select
          className="select"
          style={{ width: 260 }}
          aria-label="Games at once"
          value={arcade.maxGames}
          onChange={(event) => update((c) => ({ arcade: { ...c.arcade, maxGames: Number(event.target.value) } }))}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n === 1 ? "One at a time" : `Up to ${n}`}
              {n === 3 ? " (default)" : ""}
            </option>
          ))}
          <option value={0}>No limit</option>
        </select>
      </Setting>
      <Setting title="Games' badges" text="What the little tab in the corner of each game's box shows: its console's or store's logo, with its name when you point at the game; the logo and name; the logo alone; or nothing.">
        <div className="segmented" role="group" aria-label="Games' badges">
          {(
            [
              ["hover", "Name when pointed at"],
              ["full", "Logo and name"],
              ["logo", "Logo only"],
              ["none", "No badge"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={arcade.badge === value} onClick={() => update((c) => ({ arcade: { ...c.arcade, badge: value } }))}>
              {label}
            </button>
          ))}
        </div>
      </Setting>
      <Setting
        title="“All games” view"
        text="Every game together in one view, first in Arcade and shown when it opens, in place of PC games and ROM games. Switched off, PC games and ROM games are two views instead."
      >
        <Switch checked={!arcade.hiddenFilters.includes("all")} label="Show All games" onChange={(shown) => show("all", shown)} />
      </Setting>
      <Setting title="Every console and launcher" text="Show a view for every store and console Digitify knows, even those you have no games for yet. Off, a view shows once Arcade has one of its games.">
        <Switch checked={arcade.showEmptyViews} label="Show every console and launcher" onChange={(showEmptyViews) => update((c) => ({ arcade: { ...c.arcade, showEmptyViews } }))} />
      </Setting>
      {/* Titled as Library's categories are in Settings (D-184). */}
      <h3 className="settings-subhead">Categories</h3>
      <p className="hint" style={{ margin: "4px 0 10px" }}>
        Every store and console is here, with games or not: drag them (or use the arrows) to set the order of Arcade's buttons, and the consoles inside a maker's group the same way; switch off the ones you don't use. Greyed ones have no games yet, and take their place once they do.
      </p>
      <ul ref={order.listRef} className="category-list">
        {entries.map((entry, index) => {
          if (typeof entry !== "string") {
            const allHidden = entry.filters.every((f) => arcade.hiddenFilters.includes(f));
            const withGames = entry.filters.filter((f) => !empty(f)).length;
            return (
              <li key={`maker:${entry.maker}`} className={`maker-group${allHidden ? " hidden" : ""}${withGames === 0 ? " no-games" : ""}`} data-reorder style={order.style(index)}>
                <div className="maker-group-head">
                  <span {...order.handle(index)} aria-label={`Drag ${entry.maker}`}>
                    <GripVertical size={18} />
                  </span>
                  <span className="label">
                    <strong>{entry.maker}</strong>
                    <span className="muted">
                      {entry.filters.length} consoles · {withGames === 0 ? "no games yet" : `${withGames} with games`}
                    </span>
                  </span>
                  <button type="button" className="icon-btn" aria-label={`Move ${entry.maker} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Move ${entry.maker} down`} disabled={index === entries.length - 1} onClick={() => move(index, 1)}>
                    <ArrowDown size={16} />
                  </button>
                  <Switch
                    checked={!allHidden}
                    label={`Show ${entry.maker}`}
                    onChange={(shown) =>
                      update((c) => {
                        const rest = c.arcade.hiddenFilters.filter((f) => !entry.filters.includes(f));
                        return { arcade: { ...c.arcade, hiddenFilters: shown ? rest : [...rest, ...entry.filters] } };
                      })
                    }
                  />
                </div>
                <MakerConsoles maker={entry.maker} filters={entry.filters} hidden={arcade.hiddenFilters} empty={empty} onArrange={arrangeIn} onShow={show} />
              </li>
            );
          }
          const filter = entry;
          const hidden = arcade.hiddenFilters.includes(filter);
          const label = FILTER_LABELS[filter];
          const none = empty(filter);
          return (
            <li key={filter} className={[hidden && "hidden", none && "no-games"].filter(Boolean).join(" ") || undefined} data-reorder style={order.style(index)}>
              <span {...order.handle(index)} aria-label={`Drag ${label}`}>
                <GripVertical size={18} />
              </span>
              <span className="label">
                <strong>{label}</strong>
                {none && <span className="muted">{filter === "others" ? "No games added by you yet" : "Not found on this computer yet"}</span>}
              </span>
              <button type="button" className="icon-btn" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                <ArrowUp size={16} />
              </button>
              <button type="button" className="icon-btn" aria-label={`Move ${label} down`} disabled={index === entries.length - 1} onClick={() => move(index, 1)}>
                <ArrowDown size={16} />
              </button>
              <Switch checked={!hidden} label={`Show ${label}`} onChange={(shown) => show(filter, shown)} />
            </li>
          );
        })}
      </ul>
      <LaunchBoxSetting />
      <SteamGridDbSetting />
      {/* Configuration here too (D-124; Emulators & folders until D-197): the same panel as in Arcade. */}
      <h3 className="settings-subtitle">Configuration</h3>
      {status.data && <Setup status={status.data} onChanged={refresh} onAddProgram={() => void addGame()} inSettings />}
      {addError && <p className="notice danger">{addError}</p>}
    </section>
  );
}

type ViewEntry = ArcadeFilter | { maker: string; filters: ArcadeFilter[] };

/** The views with each maker's consoles together, where the first of them stands (D-183). */
function groupViews(filters: ArcadeFilter[]): ViewEntry[] {
  const out: ViewEntry[] = [];
  for (const filter of filters) {
    const maker = CONSOLE_MAKERS.find(([, keys]) => keys.includes(filter));
    const together = maker ? filters.filter((f) => maker[1].includes(f)) : [];
    if (!maker || together.length < 2) out.push(filter);
    else if (together[0] === filter) out.push({ maker: maker[0], filters: together });
  }
  return out;
}

/** A maker's consoles, in their order inside its group: dragged or moved with the arrows, each one shown or not. */
function MakerConsoles({
  maker,
  filters,
  hidden,
  empty,
  onArrange,
  onShow,
}: {
  maker: string;
  filters: ArcadeFilter[];
  hidden: ArcadeFilter[];
  empty: (filter: ArcadeFilter) => boolean;
  onArrange: (maker: string, filters: ArcadeFilter[]) => void;
  onShow: (filter: ArcadeFilter, shown: boolean) => void;
}) {
  const order = useReorder((from, to) => onArrange(maker, arrayMove(filters, from, to)));
  return (
    <ul ref={order.listRef} className="category-list maker-consoles">
      {filters.map((filter, index) => {
        const off = hidden.includes(filter);
        const label = FILTER_LABELS[filter];
        const none = empty(filter);
        return (
          <li key={filter} className={[off && "hidden", none && "no-games"].filter(Boolean).join(" ") || undefined} data-reorder style={order.style(index)}>
            <span {...order.handle(index)} aria-label={`Drag ${label}`}>
              <GripVertical size={16} />
            </span>
            <LogoMark name={filter} className="setup-logo" />
            <span className="label">
              <strong>{label}</strong>
              {none && <span className="muted">No games yet</span>}
            </span>
            <button type="button" className="icon-btn" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onArrange(maker, arrayMove(filters, index, index - 1))}>
              <ArrowUp size={15} />
            </button>
            <button type="button" className="icon-btn" aria-label={`Move ${label} down`} disabled={index === filters.length - 1} onClick={() => onArrange(maker, arrayMove(filters, index, index + 1))}>
              <ArrowDown size={15} />
            </button>
            <Switch checked={!off} label={`Show ${label}`} onChange={(shown) => onShow(filter, shown)} />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * SteamGridDB (D-128): its community's box art for any game by its name, with the user's own key.
 * The key is checked with SteamGridDB, then kept on this computer; it can be removed.
 */
function SteamGridDbSetting() {
  const status = useQuery({ queryKey: ["steamgriddb"], queryFn: api.arcadeSteamGridDbStatus });
  const queryClient = useQueryClient();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (value: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await api.arcadeSteamGridDbSet(value);
      setKey("");
      void queryClient.invalidateQueries({ queryKey: ["steamgriddb"] });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Setting
      title="Covers from SteamGridDB"
      text={
        <>
          Box art from SteamGridDB's community for any game, found by its name (emulated games too), in Find covers and for games without a cover. It needs your own free key: sign in at
          SteamGridDB, then Preferences › API. The key stays on this computer and goes only to SteamGridDB. A launcher's own cover still comes first.
          {error && <span className="setting-error"> {error}</span>}
        </>
      }
    >
      {status.data ? (
        <div className="steamgriddb-row">
          <span className="steamgriddb-ok">Key saved</span>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void save(null)}>
            Remove
          </button>
        </div>
      ) : (
        <form
          className="steamgriddb-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (key.trim()) void save(key);
          }}
        >
          <input className="input" type="password" autoComplete="off" placeholder="Your API key" value={key} onChange={(event) => setKey(event.target.value)} aria-label="SteamGridDB API key" />
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !key.trim()}>
            {busy ? "Checking…" : "Save"}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void api.arcadeSteamGridDbOpen().catch((reason) => setError(errorText(reason)))}>
            Get a key
          </button>
        </form>
      )}
    </Setting>
  );
}

/**
 * LaunchBox Games Database (D-131): its front boxes for nearly every console and PC game, by name.
 * Its database is downloaded once (about 110 MB) and searched on this computer; no account.
 */
function LaunchBoxSetting() {
  const status = useQuery({ queryKey: ["launchbox"], queryFn: api.arcadeLaunchBoxStatus });
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      void queryClient.invalidateQueries({ queryKey: ["launchbox"] });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const here = status.data;
  return (
    <Setting
      title="Covers from LaunchBox Games Database"
      text={
        <>
          Front boxes for nearly every console's games and PC games, found by name, in Find covers and for games without a cover. Its database is downloaded once (about 110 MB) and searched on
          this computer; no account. Only the cover chosen is downloaded.
          {here && ` ${here.games.toLocaleString()} games, downloaded ${date(here.updated, "long")}.`}
          {busy && " Downloading and preparing it: a minute or two."}
          {error && <span className="setting-error"> {error}</span>}
        </>
      }
    >
      <div className="steamgriddb-row">
        {here ? (
          <>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(api.arcadeLaunchBoxDownload)}>
              {busy ? "Downloading…" : "Refresh"}
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(api.arcadeLaunchBoxRemove)}>
              Remove
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void run(api.arcadeLaunchBoxDownload)}>
            {busy ? "Downloading…" : "Download (110 MB)"}
          </button>
        )}
      </div>
    </Setting>
  );
}
