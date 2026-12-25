import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Award, BadgeCheck, BookOpen, CalendarDays, Check, Clapperboard, Flame, Gamepad2, Headphones, Library, Music2, Pencil, Play, Plus, Search, Target, Trash, Trophy, X } from "lucide-react";
import { api, errorText, type Achievement, type ArcadeGame, type ItemCard, type Profile, type ProfileEvent, type Showcased, type YearGoal } from "../../lib/api";
import { useCategories } from "../../lib/queries";
import { useCoverShape } from "../../lib/preferences";
import { useMusic } from "../../lib/music/MusicProvider";
import { useVideoNow } from "../../lib/discord";
import { plural } from "../../lib/format";
import { Cover, Dialog } from "../../components/common";
import { Marquee } from "../../components/Marquee";
import { ActivityCalendar } from "../home/YearViews";
import { timeLabel } from "../home/Stats";
import { consoleKey, consoleOf, FILTER_LABELS, gameAspect, GameCover, useLaunch } from "../arcade/shared";
import { LogoMark } from "../arcade/logos";
import { PROFILE_KEY } from "./data";

/** Everything Arcade has, for the parts that show games by their ids. */
export function useGames() {
  return useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
}

/** Library items by their ids, as cards. */
export function useCards(ids: number[]) {
  return useQuery({ queryKey: ["cards", ids], queryFn: () => (ids.length ? api.cards(ids) : Promise.resolve([] as ItemCard[])), staleTime: 30_000 });
}

/** A category's name from its key. */
function useCategoryName() {
  const categories = useCategories();
  return (key: string) => categories.data?.find((c) => c.key === key)?.name ?? key;
}

export const KIND_VERB: Record<string, string> = { read: "Read", watch: "Watched", listen: "Listened to", play: "Played" };

// ---------------------------------------------------------------------------------------------
// The status line and the achievements by the name

/** What's going on in Digitify right now: a game running, a video or a song playing. */
type Doing = { kind: "game" | "video" | "song"; verb: string; title: string; sub: string | null };

/** What's going on now: a game running or a video playing, and a song of the library playing, both
 *  at once if they are (D-358: listening while playing). */
export function useNowDoing(): Doing[] {
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus });
  const games = useGames();
  const music = useMusic();
  const video = useVideoNow();
  const out: Doing[] = [];
  const running = [...(status.data?.playing ?? [])].reverse().flatMap((id) => games.data?.find((g) => g.id === id) ?? []);
  if (running.length) out.push({ kind: "game", verb: "Playing", title: running.map((g) => g.title).join(", "), sub: running.length === 1 ? consoleOf(running[0]) : null });
  else if (video && !video.paused) out.push({ kind: "video", verb: "Watching", title: video.title, sub: video.episode });
  const track = music.current;
  if (track && !music.paused && !music.idle) out.push({ kind: "song", verb: "Listening to", title: track.title, sub: track.artist ? `by ${track.artist}` : null });
  return out;
}

/** The status (D-354): what's playing or running while it does (if asked), else the line of the user's. */
export function StatusLine({ profile }: { profile: Profile }) {
  const now = useNowDoing();
  const live = profile.statusAuto && now.length ? now : null;
  if (!live && !profile.status) return null;
  return (
    <p className={`profile-status${live ? " live" : ""}`} aria-live="polite">
      <span className="profile-status-dot" aria-hidden />
      {live
        ? live.map((doing, i) => (
            <span key={doing.kind} className={`profile-status-part ${doing.kind}`}>
              {i > 0 && <span className="profile-status-divider" aria-hidden />}
              {doing.kind === "song" ? <Music2 size={13} aria-hidden /> : doing.kind === "game" ? <Gamepad2 size={13} aria-hidden /> : <Clapperboard size={13} aria-hidden />}
              <span className="profile-status-text">
                {doing.verb} <b>{doing.title}</b>
                {doing.sub && <span className="muted"> · {doing.sub}</span>}
              </span>
            </span>
          ))
        : profile.status}
    </p>
  );
}

/** Up to three achievements by the name (D-354). */
export function BadgesRow({ profile, achievements }: { profile: Profile; achievements: Achievement[] }) {
  const shown = profile.badges.map((key) => achievements.find((a) => a.key === key && a.unlockedAt)).filter((a): a is Achievement => !!a);
  if (!shown.length) return null;
  return (
    <span className="profile-badges">
      {shown.map((a) => (
        <span key={a.key} className="profile-badge" title={a.description}>
          <Award size={14} aria-hidden /> {a.title}
        </span>
      ))}
    </span>
  );
}

export function BadgesDialog({ profile, achievements, onClose }: { profile: Profile; achievements: Achievement[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<string[]>(profile.badges);
  const [error, setError] = useState<string | null>(null);
  const reached = achievements.filter((a) => a.unlockedAt);
  const save = () =>
    void api.profileSetBadges(chosen).then(
      async () => {
        await queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
        onClose();
      },
      (reason) => setError(errorText(reason)),
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Achievements by your name"
      description="Choose up to three to show under your name."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      {reached.length === 0 ? (
        <p className="muted">None reached yet: they come by themselves as you read, watch, listen and play.</p>
      ) : (
        <ul className="profile-badge-choices">
          {reached.map((a) => {
            const on = chosen.includes(a.key);
            return (
              <li key={a.key}>
                <button type="button" aria-pressed={on} disabled={!on && chosen.length >= 3} onClick={() => setChosen(on ? chosen.filter((k) => k !== a.key) : [...chosen, a.key])}>
                  <span className="achievement-medal" aria-hidden>
                    <Award size={18} />
                  </span>
                  <span>
                    <strong>{a.title}</strong>
                    <span className="muted">{a.description}</span>
                  </span>
                  {on && <Check size={16} className="profile-badge-check" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Showcase

/** One favourite: its cover, its title and the user's words. Pointed at, the cover rises and its
 *  whole name comes up from its foot. */
function ShowcaseCard({ entry, card, game }: { entry: Showcased; card?: ItemCard; game?: ArcadeGame }) {
  const shapeOf = useCoverShape();
  if (entry.kind === "game" && game) {
    return (
      <li className="profile-showcase-card" style={{ ["--a" as string]: gameAspect(game) } as CSSProperties}>
        <Link to="/arcade" search={{ game: game.id }} className="profile-showcase-art" aria-label={game.title}>
          <GameCover game={game} size="cover" />
          <span className="profile-showcase-caption" aria-hidden>
            {game.title}
          </span>
        </Link>
        <strong title={game.title}>{game.title}</strong>
        {entry.note && <p>“{entry.note}”</p>}
      </li>
    );
  }
  if (entry.kind === "item" && card) {
    return (
      <li className="profile-showcase-card" style={{ ["--a" as string]: shapeOf(card).aspect } as CSSProperties}>
        <Link to="/item/$id" params={{ id: String(card.id) }} className="profile-showcase-art" aria-label={card.title}>
          <Cover item={card} />
          <span className="profile-showcase-caption" aria-hidden>
            {card.title}
          </span>
        </Link>
        <strong title={card.title}>{card.title}</strong>
        {entry.note && <p>“{entry.note}”</p>}
      </li>
    );
  }
  return null;
}

/**
 * The showcase's one height for all its covers: as tall as it can be (at most 230 px) with every
 * favourite in a single row, each as wide as its cover's shape (and never narrower than its words).
 */
function useShowcaseHeight(ready: unknown[]) {
  const list = useRef<HTMLUListElement>(null);
  const [height, setHeight] = useState(230);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const fit = () => {
      const aspects = [...el.children].map((li) => parseFloat((li as HTMLElement).style.getPropertyValue("--a")) || 2 / 3);
      if (!aspects.length) return;
      const room = el.clientWidth - 26 * (aspects.length - 1);
      let h = 230;
      while (h > 130 && aspects.reduce((sum, a) => sum + Math.min(420, Math.max(150, h * a)), 0) > room) h -= 4;
      setHeight(h);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, ready);
  return { list, height };
}

export function ShowcaseSection({ profile }: { profile: Profile }) {
  const games = useGames();
  const cards = useCards(profile.showcase.filter((s) => s.kind === "item").map((s) => s.id));
  const [editing, setEditing] = useState(false);
  const { list, height } = useShowcaseHeight([profile.showcase, cards.data, games.data]);
  return (
    <section className="panel profile-section profile-showcase">
      <div className="profile-section-head">
        <h2>Showcase</h2>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
          <Pencil size={14} /> {profile.showcase.length ? "Edit" : "Choose favourites"}
        </button>
      </div>
      {profile.showcase.length === 0 ? (
        <p className="muted">Pin up to five favourites, games or anything in your library, each with a few words of yours.</p>
      ) : (
        <ul ref={list} className="profile-showcase-list" style={{ ["--h" as string]: `${height}px` } as CSSProperties}>
          {profile.showcase.map((entry) => (
            <ShowcaseCard key={`${entry.kind}-${entry.id}`} entry={entry} card={cards.data?.find((c) => c.id === entry.id)} game={games.data?.find((g) => g.id === entry.id)} />
          ))}
        </ul>
      )}
      {editing && <ShowcaseEditor profile={profile} onClose={() => setEditing(false)} />}
    </section>
  );
}

function ShowcaseEditor({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const queryClient = useQueryClient();
  const games = useGames();
  const categoryName = useCategoryName();
  const [list, setList] = useState<Showcased[]>(profile.showcase);
  const cards = useCards(list.filter((s) => s.kind === "item").map((s) => s.id));
  const [find, setFind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const term = find.trim();
  const items = useQuery({ queryKey: ["showcase-find", term], queryFn: () => api.query({ search: term || null, sort: "added", offset: 0, limit: 18 }), enabled: term.length > 0 });
  const foundGames = term ? (games.data ?? []).filter((g) => !g.missing && g.title.toLowerCase().includes(term.toLowerCase())).slice(0, 12) : [];
  const has = (kind: string, id: number) => list.some((s) => s.kind === kind && s.id === id);
  const add = (kind: "item" | "game", id: number) => !has(kind, id) && list.length < 5 && setList([...list, { kind, id, note: "" }]);
  const title = (s: Showcased) => (s.kind === "game" ? games.data?.find((g) => g.id === s.id)?.title : cards.data?.find((c) => c.id === s.id)?.title) ?? "…";
  const save = () =>
    void api.profileSetShowcase(list).then(
      async () => {
        await queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
        onClose();
      },
      (reason) => setError(errorText(reason)),
    );
  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Your showcase"
      description="Up to five favourites, in the order you like, each with a few words if you want."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <ol className="profile-showcase-edit">
        {list.map((entry, index) => (
          <li key={`${entry.kind}-${entry.id}`}>
            <span className="profile-showcase-edit-kind" aria-hidden>
              {entry.kind === "game" ? <Gamepad2 size={16} /> : <Library size={16} />}
            </span>
            <strong>
              <Marquee hover text={title(entry)} />
            </strong>
            <input className="input" value={entry.note} maxLength={80} placeholder="A few words (optional)" aria-label={`Your words for ${title(entry)}`} onChange={(event) => setList(list.map((s, i) => (i === index ? { ...s, note: event.target.value } : s)))} />
            <button type="button" className="icon-btn" aria-label="Move up" disabled={index === 0} onClick={() => setList(list.map((s, i) => (i === index - 1 ? list[index] : i === index ? list[index - 1] : s)))}>
              <ArrowUp size={15} />
            </button>
            <button type="button" className="icon-btn" aria-label="Move down" disabled={index === list.length - 1} onClick={() => setList(list.map((s, i) => (i === index + 1 ? list[index] : i === index ? list[index + 1] : s)))}>
              <ArrowDown size={15} />
            </button>
            <button type="button" className="icon-btn" aria-label={`Remove ${title(entry)}`} onClick={() => setList(list.filter((_, i) => i !== index))}>
              <Trash size={15} />
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="muted">Nothing yet: find something below.</li>}
      </ol>
      <label className="profile-pictures-find profile-showcase-find">
        <Search size={14} aria-hidden />
        <input className="input" value={find} onChange={(event) => setFind(event.target.value)} placeholder={list.length >= 5 ? "The showcase is full" : "Find a game, book, film, album…"} aria-label="Find a favourite" disabled={list.length >= 5} />
      </label>
      {term && (
        <ul className="profile-showcase-found">
          {foundGames.map((g) => (
            <li key={`g${g.id}`}>
              <button type="button" disabled={has("game", g.id)} onClick={() => add("game", g.id)}>
                <Gamepad2 size={15} aria-hidden />
                <Marquee hover text={g.title} />
                <span className="muted">{consoleOf(g)}</span>
                {has("game", g.id) ? <Check size={15} /> : <Plus size={15} />}
              </button>
            </li>
          ))}
          {(items.data?.items ?? []).map((item) => (
            <li key={`i${item.id}`}>
              <button type="button" disabled={has("item", item.id)} onClick={() => add("item", item.id)}>
                <Library size={15} aria-hidden />
                <Marquee hover text={item.title} />
                <span className="muted">{categoryName(item.category)}</span>
                {has("item", item.id) ? <Check size={15} /> : <Plus size={15} />}
              </button>
            </li>
          ))}
          {foundGames.length === 0 && items.data && items.data.items.length === 0 && <li className="muted">Nothing found.</li>}
        </ul>
      )}
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// The activity calendar, a day at a time

export function ActivitySection() {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [day, setDay] = useState<string | null>(null);
  return (
    <section className="panel profile-section profile-activity">
      <h2>Activity</h2>
      <p className="muted">Every day of the year, darker the more time it had. Click a day to see what you did.</p>
      <ActivityCalendar year={year} onYear={setYear} onDay={setDay} />
      {day && <DayDialog day={day} onClose={() => setDay(null)} />}
    </section>
  );
}

function DayDialog({ day, onClose }: { day: string; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["activity-day", day], queryFn: () => api.activityDay(day) });
  const games = useGames();
  const cards = useCards((detail.data?.items ?? []).map((i) => i.id));
  const d = detail.data;
  const total = d ? [...d.items, ...d.games].reduce((sum, e) => sum + e.seconds, 0) : 0;
  const when = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={when} description={d ? (total > 0 ? `${timeLabel(total)} with your library and Arcade.` : "Nothing recorded this day.") : "…"}>
      {d && (
        <div className="profile-day">
          {(d.items.length > 0 || d.games.length > 0) && (
            <ul className="profile-day-list">
              {d.games.map((g) => {
                const game = games.data?.find((x) => x.id === g.id);
                return (
                  <li key={`g${g.id}`}>
                    <Gamepad2 size={16} aria-hidden />
                    <Link to="/arcade" search={{ game: g.id }}>
                      <Marquee hover text={game?.title ?? "A game"} />
                    </Link>
                    <span className="muted">Played · {timeLabel(g.seconds)}</span>
                  </li>
                );
              })}
              {d.items.map((i) => {
                const card = cards.data?.find((c) => c.id === i.id);
                const Icon = i.kind === "read" ? BookOpen : i.kind === "watch" ? Clapperboard : Headphones;
                return (
                  <li key={`${i.kind}${i.id}`}>
                    <Icon size={16} aria-hidden />
                    <Link to="/item/$id" params={{ id: String(i.id) }}>
                      <Marquee hover text={card?.title ?? "…"} />
                    </Link>
                    <span className="muted">
                      {KIND_VERB[i.kind] ?? i.kind} · {timeLabel(i.seconds)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="profile-day-facts">
            {[d.tracks > 0 && plural(d.tracks, "song") + " played", d.finished.length > 0 && `finished ${d.finished.join(", ")}`, d.added > 0 && plural(d.added, "item") + " added"].filter(Boolean).join(" · ") || ""}
          </p>
        </div>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Streaks

export const dayLabel = (day: string | null) => (day ? new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

export function StreaksSection() {
  const insights = useQuery({ queryKey: ["profile-insights"], queryFn: api.profileInsights, staleTime: 30_000 });
  const s = insights.data?.streaks;
  const days = Array.from({ length: 7 }, (_, n) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - n));
    return d.toLocaleDateString(undefined, { weekday: "narrow" });
  });
  return (
    <section className="panel profile-section profile-streaks">
      <h2>Streaks</h2>
      {!s ? (
        <p className="muted">…</p>
      ) : (
        <>
          <div className="profile-streak-now">
            <span className={`profile-streak-flame${s.current.days > 0 ? " lit" : ""}`} aria-hidden>
              <Flame size={30} />
            </span>
            <span>
              <strong>{plural(s.current.days, "day")}</strong>
              <span className="muted">{s.current.days === 0 ? "Read, watch, listen or play today to start one." : s.today ? "in a row, today included." : "in a row: do something today to keep it."}</span>
            </span>
          </div>
          <ol className="profile-streak-week" aria-label="The last seven days">
            {s.week.map((on, i) => (
              <li key={i} className={on ? "on" : undefined}>
                <span aria-hidden>{on && <Check size={13} strokeWidth={3} />}</span>
                {days[i]}
              </li>
            ))}
          </ol>
          <p className="profile-streak-best">
            <Trophy size={15} aria-hidden /> Best: <b>{plural(s.best.days, "day")}</b>
            {s.best.days > 0 && <span className="muted"> · {s.best.start === s.best.end ? dayLabel(s.best.start) : `${dayLabel(s.best.start)} to ${dayLabel(s.best.end)}`}</span>}
          </p>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Goals for the year

const HOURS_GOALS: [string, string][] = [
  ["read", "Hours of reading"],
  ["watch", "Hours of watching"],
  ["listen", "Hours of listening"],
  ["play", "Hours of playing"],
];

export function useGoalKinds(): [string, string][] {
  const categories = useCategories();
  return useMemo(
    () => [
      ["finished", "Things finished (all)"],
      ...(categories.data ?? []).filter((c) => !c.isHidden && c.handler !== "audio").map((c): [string, string] => [`finished:${c.key}`, `${c.name} finished`]),
      ["games", "Games completed"],
      ...HOURS_GOALS,
    ],
    [categories.data],
  );
}

/** The year's goals, last year's when this one has none yet, and how far along each is. */
export function useYearGoals(profile: Profile) {
  const year = new Date().getFullYear();
  const p = useQuery({ queryKey: ["profile-year", year], queryFn: () => api.profileYearProgress(year), staleTime: 30_000 }).data;
  const value = (g: YearGoal) => {
    if (!p) return 0;
    if (g.kind === "finished") return p.finished;
    if (g.kind === "games") return p.games;
    if (g.kind.startsWith("finished:")) return p.byCategory.find((c) => c.key === g.kind.slice(9))?.count ?? 0;
    return Math.floor((p[g.kind as "read" | "watch" | "listen" | "play"] ?? 0) / 3600);
  };
  return {
    year,
    goals: profile.yearGoals.year === year ? profile.yearGoals.goals : [],
    lastYears: profile.yearGoals.year === year - 1 ? profile.yearGoals.goals : [],
    value,
  };
}

export function GoalsSection({ profile }: { profile: Profile }) {
  const { year, goals, lastYears, value } = useYearGoals(profile);
  const kinds = useGoalKinds();
  const [editing, setEditing] = useState(false);
  return (
    <section className="panel profile-section profile-goals">
      <div className="profile-section-head">
        <h2>Goals for {year}</h2>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
          <Target size={14} /> {goals.length ? "Change" : "Set goals"}
        </button>
      </div>
      {goals.length === 0 ? (
        <p className="muted">{lastYears.length ? `New year, new goals: set yours for ${year}, or start from last year's.` : "How many books to finish this year, games to complete, hours to play…"}</p>
      ) : (
        <ul className="goal-list profile-goal-list">
          {goals.map((g) => {
            const done = value(g);
            const fraction = Math.min(1, done / g.target);
            const reached = done >= g.target;
            const name = kinds.find(([k]) => k === g.kind)?.[1] ?? g.kind;
            return (
              <li key={g.kind} className={reached ? "reached" : undefined}>
                <span className="goal-name">{name}</span>
                <span className="goal-meter" role="progressbar" aria-valuenow={Math.round(fraction * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${name}: ${Math.round(fraction * 100)}%`}>
                  <span className="goal-finished" style={{ width: `${fraction * 100}%` }} />
                </span>
                <b>
                  {done.toLocaleString()} / {g.target.toLocaleString()}
                  {reached && " ✓"}
                </b>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <GoalsDialog year={year} start={goals.length ? goals : lastYears} kinds={kinds} onClose={() => setEditing(false)} />}
    </section>
  );
}

function GoalsDialog({ year, start, kinds, onClose }: { year: number; start: YearGoal[]; kinds: [string, string][]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [goals, setGoals] = useState<YearGoal[]>(start.length ? start : [{ kind: "finished", target: 12 }]);
  const [error, setError] = useState<string | null>(null);
  const unused = kinds.find(([k]) => !goals.some((g) => g.kind === k));
  const save = () =>
    void api.profileSetGoals(year, goals.filter((g) => g.target > 0)).then(
      async () => {
        await queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
        onClose();
      },
      (reason) => setError(errorText(reason)),
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Goals for ${year}`}
      description="They count what you do this year; next year starts fresh."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save goals
          </button>
        </>
      }
    >
      <ul className="profile-goal-edit">
        {goals.map((goal, index) => (
          <li key={index}>
            <select className="input" value={goal.kind} aria-label="What it counts" onChange={(event) => setGoals(goals.map((g, i) => (i === index ? { ...g, kind: event.target.value } : g)))}>
              {kinds
                .filter(([k]) => k === goal.kind || !goals.some((g) => g.kind === k))
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
            <input className="input" type="number" min={1} max={100000} inputMode="numeric" value={goal.target} aria-label="How many" onChange={(event) => setGoals(goals.map((g, i) => (i === index ? { ...g, target: Math.max(0, Math.round(Number(event.target.value) || 0)) } : g)))} />
            <button type="button" className="icon-btn" aria-label="Remove this goal" onClick={() => setGoals(goals.filter((_, i) => i !== index))}>
              <X size={15} />
            </button>
          </li>
        ))}
      </ul>
      {unused && goals.length < 10 && (
        <button type="button" className="btn btn-sm" onClick={() => setGoals([...goals, { kind: unused[0], target: unused[0].includes(":") || unused[0] === "finished" || unused[0] === "games" ? 10 : 50 }])}>
          <Plus size={14} /> Add a goal
        </button>
      )}
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Started and not finished

export function BacklogSection() {
  const backlog = useQuery({ queryKey: ["profile-backlog"], queryFn: api.profileBacklog, staleTime: 30_000 });
  const games = useGames();
  const cards = useCards((backlog.data?.items ?? []).map((i) => i.id));
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus });
  const { launch, error, clearError } = useLaunch();
  const shapeOf = useCoverShape();
  const categoryName = useCategoryName();
  const started = (backlog.data?.games ?? []).map((g) => games.data?.find((x) => x.id === g.id)).filter((g): g is ArcadeGame => !!g);
  const items = (backlog.data?.items ?? []).map((i) => ({ ...i, card: cards.data?.find((c) => c.id === i.id) })).filter((i) => i.card);
  return (
    <section className="panel profile-section profile-backlog">
      <h2>Pick up where you left off</h2>
      {error && (
        <p className="home-game-note error" role="alert" onClick={clearError}>
          {error}
        </p>
      )}
      {items.length + started.length === 0 ? (
        <p className="muted">Books, comics, films and games you've started and not finished show here.</p>
      ) : (
        <ul className="profile-backlog-list">
          {items.map(({ card, fraction }) => (
            <li key={`i${card!.id}`}>
              <span className="profile-backlog-art" style={{ aspectRatio: shapeOf(card!).aspect }}>
                <Cover item={card!} />
              </span>
              <span className="profile-backlog-text">
                <strong>
                  <Marquee hover text={card!.title} />
                </strong>
                <span className="muted">
                  {categoryName(card!.category)} · {Math.round(fraction * 100)}%
                </span>
                <span className="meter" aria-hidden>
                  <span style={{ width: `${Math.round(fraction * 100)}%` }} />
                </span>
              </span>
              <Link to={card!.handler === "video" ? "/watch/$id" : "/read/$id"} params={{ id: String(card!.id) }} className="btn btn-sm btn-primary">
                <Play size={14} /> Continue
              </Link>
            </li>
          ))}
          {started.map((game) => (
            <li key={`g${game.id}`}>
              <span className="profile-backlog-art" style={{ aspectRatio: gameAspect(game) }}>
                <GameCover game={game} />
              </span>
              <span className="profile-backlog-text">
                <strong>
                  <Marquee hover text={game.title} />
                </strong>
                <span className="muted">
                  {consoleOf(game)} · {timeLabel(game.playSeconds)} played
                </span>
              </span>
              <button type="button" className="btn btn-sm btn-primary" disabled={!!status.data?.playing.includes(game.id)} onClick={() => void launch(game)}>
                <Gamepad2 size={14} /> {status.data?.playing.includes(game.id) ? "Playing" : "Play"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Where the time goes

function Bars({ rows, label }: { rows: { key: string; name: ReactNode; seconds: number; note?: string }[]; label: string }) {
  const most = Math.max(1, ...rows.map((r) => r.seconds));
  if (!rows.length) return <p className="muted">Nothing yet.</p>;
  return (
    <ul className="profile-bars profile-insight-bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="profile-bar-label">{r.name}</span>
          <span className="profile-bar-track">
            <span style={{ width: `${(r.seconds / most) * 100}%` }} />
          </span>
          <span className="profile-bar-value">
            {timeLabel(r.seconds)}
            {r.note && <small className="muted"> · {r.note}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Columns({ values, labels, label, highlight }: { values: number[]; labels: string[]; label: string; highlight?: number }) {
  const most = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div className="profile-columns-chart" role="img" aria-label={`${label}: ${total ? labels.map((l, i) => `${l} ${timeLabel(values[i])}`).join(", ") : "nothing yet"}`}>
      {values.map((v, i) => (
        <span key={i} className={`profile-col${i === highlight ? " top" : ""}`} title={`${labels[i]}: ${timeLabel(v)}`}>
          <span className="profile-col-bar" style={{ height: `${Math.max(v > 0 ? 4 : 0, (v / most) * 100)}%` }} />
          <span className="profile-col-label">{labels[i]}</span>
        </span>
      ))}
    </div>
  );
}

/** Where the time goes: the insights, with the time played put together by console and store, the most first. */
export function useInsights() {
  const i = useQuery({ queryKey: ["profile-insights"], queryFn: api.profileInsights, staleTime: 30_000 }).data;
  const consoles = useMemo(() => {
    const out = new Map<string, { seconds: number; games: number }>();
    for (const c of i?.consoles ?? []) {
      const key = consoleKey({ platform: c.platform, store: c.store } as ArcadeGame);
      const was = out.get(key) ?? { seconds: 0, games: 0 };
      out.set(key, { seconds: was.seconds + c.seconds, games: was.games + c.games });
    }
    return [...out.entries()].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, 8);
  }, [i]);
  return { insights: i, consoles };
}

export function InsightsSection() {
  const { insights: i, consoles } = useInsights();
  const weekdays = Array.from({ length: 7 }, (_, d) => new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: "short" }));
  const hours = Array.from({ length: 24 }, (_, h) => (h % 6 === 0 ? new Date(2023, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" }) : ""));
  const topHour = i && i.hours.some((h) => h > 0) ? i.hours.indexOf(Math.max(...i.hours)) : undefined;
  const topDay = i && i.weekdays.some((h) => h > 0) ? i.weekdays.indexOf(Math.max(...i.weekdays)) : undefined;
  return (
    <section className="panel profile-section profile-insights">
      <h2>Where your time goes</h2>
      {!i ? (
        <p className="muted">…</p>
      ) : (
        <div className="profile-insights-grid">
          <div>
            <h3>By console and store</h3>
            <Bars
              label="Time played per console or store"
              rows={consoles.map(([key, v]) => ({
                key,
                name: (
                  <>
                    <LogoMark name={key} className="setup-logo" /> {FILTER_LABELS[key as keyof typeof FILTER_LABELS] ?? key}
                  </>
                ),
                seconds: v.seconds,
                note: plural(v.games, "game"),
              }))}
            />
          </div>
          <div>
            <h3>By kind</h3>
            <Bars label="Time per category" rows={i.categories.map((c) => ({ key: c.name, name: c.name, seconds: c.seconds }))} />
            {i.genres.length > 0 && (
              <>
                <h3>By genre</h3>
                <Bars label="Time per genre" rows={i.genres.map((g) => ({ key: g.name, name: g.name, seconds: g.seconds }))} />
              </>
            )}
          </div>
          <div>
            <h3>By day of the week</h3>
            <Columns values={i.weekdays} labels={weekdays} label="Time per day of the week" highlight={topDay} />
            {topDay !== undefined && <p className="muted">Your busiest day: {new Date(2023, 0, 1 + topDay).toLocaleDateString(undefined, { weekday: "long" })}.</p>}
          </div>
          <div>
            <h3>By time of day</h3>
            <Columns values={i.hours} labels={hours} label="Time per hour of the day" highlight={topHour} />
            <p className="muted">
              {topHour !== undefined
                ? `Mostly around ${new Date(2023, 0, 1, topHour).toLocaleTimeString(undefined, { hour: "numeric" })}${i.hoursSince ? `, since ${dayLabel(i.hoursSince)}` : ""}.`
                : "Counted by the hour from now on: it fills in as you go."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Timeline

export const EVENT_ICON: Record<ProfileEvent["kind"], typeof Award> = { finished: BadgeCheck, completed: Trophy, started: Gamepad2, added: Plus, achievement: Award };

export function eventText(e: ProfileEvent, games: ArcadeGame[] | undefined): ReactNode {
  const game = e.id != null ? games?.find((g) => g.id === e.id) : undefined;
  const console = game ? consoleOf(game) : (e.place ?? "");
  switch (e.kind) {
    case "finished":
      return (
        <>
          Finished <b>{e.title}</b> <span className="muted">· {e.place}</span>
        </>
      );
    case "completed":
      return (
        <>
          Completed <b>{e.title}</b> <span className="muted">· {console}</span>
        </>
      );
    case "started":
      return (
        <>
          Started playing <b>{e.title}</b> <span className="muted">· {console}</span>
        </>
      );
    case "added":
      return e.count === 1 ? (
        <>
          Added <b>{e.title}</b> <span className="muted">to {e.place}</span>
        </>
      ) : (
        <>
          Added <b>{e.count.toLocaleString()}</b> to {e.place}
        </>
      );
    case "achievement":
      return (
        <>
          Reached <b>{e.title}</b>
        </>
      );
  }
}

/** What has happened, by month, the newest first; more of it as it's asked for. */
export function useTimeline() {
  const timeline = useInfiniteQuery({
    queryKey: ["profile-timeline"],
    queryFn: ({ pageParam }) => api.profileTimeline(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length >= 30 ? last[last.length - 1].at : undefined),
    staleTime: 30_000,
  });
  const events = timeline.data?.pages.flat() ?? [];
  const months: [string, ProfileEvent[]][] = [];
  for (const e of events) {
    const month = new Date(e.at).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const last = months[months.length - 1];
    if (last && last[0] === month) last[1].push(e);
    else months.push([month, [e]]);
  }
  return { timeline, events, months };
}

export function TimelineSection() {
  const games = useGames();
  const { timeline, events, months } = useTimeline();
  return (
    <section className="panel profile-section profile-timeline">
      <h2>Timeline</h2>
      {events.length === 0 ? (
        <p className="muted">{timeline.isPending ? "…" : "What you finish, complete, start and add shows here as it happens."}</p>
      ) : (
        <div className="profile-timeline-scroll">
          {months.map(([month, list]) => (
            <div key={month} className="profile-timeline-month">
              <h3>
                <CalendarDays size={14} aria-hidden /> {month}
              </h3>
              <ol>
                {list.map((e, n) => {
                  const Icon = EVENT_ICON[e.kind];
                  const text = eventText(e, games.data);
                  const linked =
                    e.id == null || e.kind === "added" ? (
                      text
                    ) : e.kind === "completed" || e.kind === "started" ? (
                      <Link to="/arcade" search={{ game: e.id }}>
                        {text}
                      </Link>
                    ) : (
                      <Link to="/item/$id" params={{ id: String(e.id) }}>
                        {text}
                      </Link>
                    );
                  return (
                    <li key={`${e.kind}-${e.at}-${n}`} className={`profile-event ${e.kind}`}>
                      <span className="profile-event-icon" aria-hidden>
                        <Icon size={15} />
                      </span>
                      <span className="profile-event-text">{linked}</span>
                      <time className="muted" dateTime={e.at}>
                        {new Date(e.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </time>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          {timeline.hasNextPage && (
            <button type="button" className="btn btn-sm" disabled={timeline.isFetchingNextPage} onClick={() => void timeline.fetchNextPage()}>
              Show older
            </button>
          )}
        </div>
      )}
    </section>
  );
}

