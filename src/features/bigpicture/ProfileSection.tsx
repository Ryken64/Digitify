import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronLeft, ChevronRight, Clapperboard, Gamepad2, Headphones, Music2, Trophy } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api, type Achievement, type ArcadeGame, type Profile, type ProfileEvent } from "../../lib/api";
import { date, plural } from "../../lib/format";
import { CategoryIcon } from "../../components/common";
import { LogoMark } from "../arcade/logos";
import { FILTER_LABELS } from "../arcade/shared";
import { families, useAchievements } from "../home/YearViews";
import { timeLabel } from "../home/Stats";
import { hours, sinceLabel, useProfile, useProfileExtras, useProfileSummary, type ProfileSummary } from "../profile/data";
import { ProfileAvatar, ProfileBanner } from "../profile/Picture";
import { dayLabel, EVENT_ICON, eventText, KIND_VERB, useCards, useGames, useGoalKinds, useInsights, useNowDoing, useTimeline, useYearGoals } from "../profile/ProfileMore";
import { arranged, useProfileColor, type ProfileSectionKey } from "../profile/sections";
import { ColumnsChart, FigurePanel, longDay, Meter, RankList, SERIES, timeFigure, useYear, YearCalendar } from "./figures";
import { drawing, MEDAL, medal, type Cell } from "./gl/glyphs";
import { glowing } from "./gl/sections";
import { Button, Layer, Line, Page, Panel, Row, Tabs, ThingTile, useGo, useSection, type Tab } from "./kit";
import { JEWEL } from "./gl/things";
import { gameInfo, gameThing, GameTile, itemInfo, ItemTile, useItemThing } from "./library";
import { Blocks, Figure, Thing } from "./Stage";

type ProfileScreen = "profile" | "achievements" | "year";
const TABS: Tab[] = [
  { key: "profile", name: "Profile" },
  { key: "achievements", name: "Achievements" },
  { key: "year", name: "Your year" },
];

/** The profile's own part of Big Picture (D-149, D-390): who you are, what you've reached and your year, in your page's colour. It's edited in the regular app. */
export function ProfileSection({ screen, year }: { screen: ProfileScreen; year: number }) {
  const go = useGo();
  useSection("profile", glowing(useProfileColor(useProfile().data)));
  // What's opened from here steps through no list.
  photoContext.params = null;
  return (
    <>
      <Tabs tabs={TABS} current={screen} onChoose={(key, how) => go({ screen: key as ProfileScreen }, how, true)} />
      {screen === "profile" ? <ProfilePage /> : screen === "achievements" ? <AchievementsPage /> : <YearPage year={year} />}
    </>
  );
}

// ------------------------------------------------------------------ medals

const units = (n: number) => `calc(${n} * var(--u))`;

/** An achievement's medal, in cubes: it turns once around as what it's in is chosen. */
function Medal({ level, reached, size }: { level: number; reached: boolean; size: number }) {
  const cells = useMemo(() => medal(level, reached), [level, reached]);
  return (
    <Blocks spec={{ id: `medal:${level}:${reached}`, cells, across: MEDAL, down: MEDAL, coin: true, tilt: 0.06 }} className={`bp-medal${reached ? " on" : ""}`} style={{ width: units(size), height: units(size) }} />
  );
}
/** Which of its family's levels an achievement is: "read-10" is Bookworm II. */
const levelOf = (achievement: Achievement) => Math.max(0, ["I", "II", "III", "IV", "V"].indexOf(achievement.title.split(" ").pop() ?? ""));

// ------------------------------------------------------------------ the profile

/** What's going on right now, or the line of your own (D-354). */
function Status({ profile }: { profile: Profile }) {
  const now = useNowDoing();
  const live = profile.statusAuto && now.length ? now : null;
  if (!live && !profile.status) return null;
  return (
    <p className={`bp-card-status${live ? " live" : ""}`}>
      {live
        ? live.map((doing) => (
            <span key={doing.kind}>
              {doing.kind === "song" ? <Music2 aria-hidden /> : doing.kind === "game" ? <Gamepad2 aria-hidden /> : <Clapperboard aria-hidden />}
              <span>
                {doing.verb} <b>{doing.title}</b>
                {doing.sub && ` · ${doing.sub}`}
              </span>
            </span>
          ))
        : profile.status}
    </p>
  );
}

/** Your card: the banner, your picture in its frame, your name and words, the achievements by it, and your level. */
function Card({ profile, summary }: { profile: Profile; summary: ProfileSummary }) {
  const level = useProfileExtras().data?.level;
  const badges = profile.badges.map((key) => summary.achievements.find((a) => a.key === key && a.unlockedAt)).filter((a): a is Achievement => !!a);
  const since = sinceLabel(summary.since);
  return (
    <Panel className="bp-card" select autofocus>
      <span className="bp-card-banner" aria-hidden>
        <ProfileBanner profile={profile} />
      </span>
      <div className="bp-card-body">
        <ProfileAvatar profile={profile} size={220} ring />
        <div className="bp-card-words">
          <h1>{profile.name || "My Digitify"}</h1>
          {profile.motto && <p className="bp-card-motto">{profile.motto}</p>}
          <Status profile={profile} />
          {badges.length > 0 && (
            <p className="bp-card-badges">
              {badges.map((badge) => (
                <span key={badge.key}>
                  <Medal level={levelOf(badge)} reached size={44} /> {badge.title}
                </span>
              ))}
            </p>
          )}
          <p className="bp-card-facts">
            {since && <span>Collecting since {since}</span>}
            {summary.streak > 0 && <span>{summary.streak}-day streak</span>}
            <span>
              {summary.reached.length} of {summary.achievements.length} achievements
            </span>
          </p>
          {level && (
            <p className="bp-card-xp">
              {level.xp.toLocaleString()} XP in all: {level.time.toLocaleString()} from time, {level.finished.toLocaleString()} from finishing, {level.achievements.toLocaleString()} from achievements and {level.ratings.toLocaleString()} from ratings
            </p>
          )}
        </div>
        {level && (
          <div className="bp-card-level">
            <span>Level</span>
            <Figure text={String(level.level)} height={92} />
            <Meter value={level.into / Math.max(1, level.step)} cubes={24} label={`Level ${level.level}: ${level.into} of ${level.step} XP to the next`} />
            <b>
              {level.into.toLocaleString()} / {level.step.toLocaleString()} XP
            </b>
          </div>
        )}
      </div>
    </Panel>
  );
}

function Glance({ summary }: { summary: ProfileSummary }) {
  const [played, unit] = timeFigure(summary.played);
  return (
    <div className="bp-figures">
      <FigurePanel value={String(summary.items)} label="In your library" />
      <FigurePanel value={String(summary.games)} label="Games in Arcade" />
      <FigurePanel value={played} unit={unit} label="Played in Arcade" />
      <FigurePanel value={String(summary.completed.length)} label="Games completed" />
      <FigurePanel value={`${summary.reached.length}/${summary.achievements.length}`} label="Achievements" />
      <FigurePanel value={String(summary.bestStreak)} unit={summary.bestStreak === 1 ? "day" : "days"} label="Best streak" />
    </div>
  );
}

/** Up to five favourites, each as what it is, with your words (D-354). */
function Showcase({ profile }: { profile: Profile }) {
  const go = useGo();
  const thing = useItemThing();
  const games = useGames().data;
  const cards = useCards(profile.showcase.filter((entry) => entry.kind === "item").map((entry) => entry.id)).data;
  if (!profile.showcase.length)
    return (
      <Panel title="Showcase" select>
        <p className="bp-panel-note">Pin up to five favourites on your profile, games or anything in your library, each with a few words of yours, and they stand here.</p>
      </Panel>
    );
  return (
    <Row title="Showcase" className="bp-showcase">
      {profile.showcase.map((entry) => {
        const game = entry.kind === "game" ? games?.find((g) => g.id === entry.id) : undefined;
        const card = entry.kind === "item" ? cards?.find((c) => c.id === entry.id) : undefined;
        if (!game && !card) return null;
        const words = entry.note && <span className="bp-tile-note">“{entry.note}”</span>;
        return game ? (
          <ThingTile key={`g${game.id}`} spec={gameThing(game)} info={gameInfo(game)} height={310} name={game.title} game={game.id} favorite={game.isFavorite} completed={!!game.completedAt} onOpen={() => go({ screen: "game", id: game.id })}>
            {words}
          </ThingTile>
        ) : (
          <ThingTile key={`i${card!.id}`} spec={thing(card!)} info={itemInfo(card!)} height={310} name={card!.title} item={card!.id} favorite={card!.isFavorite} completed={card!.completed} onOpen={() => go({ screen: "item", id: card!.id })}>
            {words}
          </ThingTile>
        );
      })}
    </Row>
  );
}

// ------------------------------------------------------------------ a day of the calendar

/** What you did on a day (D-354): each thing with its time, then what was finished and added. */
function Day({ day, onClose }: { day: string; onClose: () => void }) {
  const go = useGo();
  const thing = useItemThing();
  const detail = useQuery({ queryKey: ["activity-day", day], queryFn: () => api.activityDay(day) }).data;
  const games = useGames().data;
  const cards = useCards((detail?.items ?? []).map((entry) => entry.id)).data;
  const total = detail ? [...detail.items, ...detail.games].reduce((sum, entry) => sum + entry.seconds, 0) : 0;
  const more = detail ? [detail.tracks > 0 && `${plural(detail.tracks, "song")} played`, detail.finished.length > 0 && `finished ${detail.finished.join(", ")}`, detail.added > 0 && `${plural(detail.added, "item")} added`].filter(Boolean).join(" · ") : "";
  const open = (to: Parameters<typeof go>[0]) => {
    onClose();
    go(to);
  };
  return (
    <Layer label={longDay(day)} className="bp-day" onClose={onClose}>
      <h2>{longDay(day)}</h2>
      <p>{!detail ? "" : total > 0 ? `${timeLabel(total)} with your library and Arcade.` : "Nothing recorded this day."}</p>
      {detail && detail.items.length + detail.games.length > 0 && (
        <div className="bp-day-list" data-bp-scroll="y" data-bp-fade="50">
          {detail.games.map((entry) => {
            const game = games?.find((g) => g.id === entry.id);
            return <Line key={`g${entry.id}`} before={game ? <Thing spec={{ ...gameThing(game), id: `day:g${entry.id}` }} /> : <Gamepad2 aria-hidden />} title={game?.title ?? "A game"} sub="Played" end={timeLabel(entry.seconds)} onOpen={() => open({ screen: "game", id: entry.id })} />;
          })}
          {detail.items.map((entry) => {
            const card = cards?.find((c) => c.id === entry.id);
            const Icon = entry.kind === "read" ? BookOpen : entry.kind === "watch" ? Clapperboard : Headphones;
            return <Line key={`${entry.kind}${entry.id}`} before={card ? <Thing spec={{ ...thing(card), id: `day:${entry.kind}${entry.id}` }} /> : <Icon aria-hidden />} title={card?.title ?? "…"} sub={KIND_VERB[entry.kind] ?? entry.kind} end={timeLabel(entry.seconds)} onOpen={() => open({ screen: "item", id: entry.id })} />;
          })}
        </div>
      )}
      {more && <p className="bp-day-more">{more.charAt(0).toUpperCase() + more.slice(1)}</p>}
      <div className="bp-actions">
        <Button autofocus={!detail || total === 0} onPress={onClose}>
          Close
        </Button>
      </div>
    </Layer>
  );
}

function Activity() {
  const [year, setYear] = useYear();
  const [day, setDay] = useState<string | null>(null);
  return (
    <Panel title="Activity">
      <p className="bp-panel-note">Every day of the year, taller and brighter the more time it had. Open one to see what you did.</p>
      <YearCalendar year={year} onYear={setYear} onDay={setDay} />
      {day && <Day day={day} onClose={() => setDay(null)} />}
    </Panel>
  );
}

/** A day under a cover, in the room there is: this year's without the year, the others' without the day. */
const shortDay = (at: string | number) => {
  const date = new Date(at);
  return date.toLocaleDateString(undefined, date.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", year: "numeric" });
};

// ------------------------------------------------------------------ streaks, the year so far and its goals

const FLAME = [
  ".....o.....",
  ".....oo....",
  "....ooo....",
  "...oooo.o..",
  "..ooyoo.oo.",
  ".ooyyoooooo",
  ".ooyyyooyoo",
  "oooywyyyyoo",
  "ooyywwyyyoo",
  "ooyywwwyyoo",
  ".ooywwwyoo.",
  "..ooywyoo..",
];
const COLD: Cell = { x: 0, y: 0, z: 0, color: "#39405e", shade: 0.8 };

function Streaks() {
  const streaks = useInsights().insights?.streaks;
  const lit = !!streaks && streaks.current.days > 0;
  const flame = useMemo(() => {
    const cold: Partial<Cell> = { color: COLD.color, shade: COLD.shade };
    return drawing(FLAME, lit ? { o: { color: "#ff6a1a", glow: 0.18 }, y: { color: "#ffb52e", glow: 0.3, tall: 1.5 }, w: { color: "#fff0c2", glow: 0.45, tall: 1.9 } } : { o: cold, y: cold, w: cold });
  }, [lit]);
  const week = useMemo(() => (streaks?.week ?? []).flatMap((on, i): Cell[] => Array.from({ length: 9 }, (_, k) => ({ x: i * 4 - 12 + (k % 3) - 1, y: Math.floor(k / 3) - 1, z: 0, color: on ? "#ff9d2e" : "#2b3044", glow: on ? 0.2 : 0, tall: on ? 1.5 : 0.6, size: 0.48 }))), [streaks?.week]);
  const days = Array.from({ length: 7 }, (_, n) => {
    const at = new Date();
    at.setDate(at.getDate() - (6 - n));
    return at.toLocaleDateString(undefined, { weekday: "narrow" });
  });
  return (
    <Panel title="Streaks" select>
      {streaks && (
        <>
          <div className="bp-streak">
            <Blocks spec={{ id: `flame:${lit}`, cells: flame, across: 11, down: 12, tilt: 0.08 }} style={{ width: units(112), height: units(122) }} />
            <span>
              <span className="bp-figure-line">
                <Figure text={String(streaks.current.days)} height={54} color="#ffb02e" />
                <b>{streaks.current.days === 1 ? "day" : "days"}</b>
              </span>
              <small>{streaks.current.days === 0 ? "Read, watch, listen or play today to start one." : streaks.today ? "In a row, today included." : "In a row: do something today to keep it."}</small>
            </span>
          </div>
          <div className="bp-days bp-streak-week">
            <Blocks spec={{ id: `week:${streaks.week.join()}`, cells: week, across: 28, down: 3, tilt: 0.12, come: "wave" }} label={`The last seven days: ${streaks.week.filter(Boolean).length} with something.`} style={{ height: units(46) }} />
            <span className="bp-days-names" aria-hidden>
              {days.map((day, i) => (
                <span key={i}>{day}</span>
              ))}
            </span>
          </div>
          <p className="bp-panel-note">
            Best: <b>{plural(streaks.best.days, "day")}</b>
            {streaks.best.days > 0 && `, ${streaks.best.start === streaks.best.end ? dayLabel(streaks.best.start) : `${dayLabel(streaks.best.start)} to ${dayLabel(streaks.best.end)}`}`}
          </p>
        </>
      )}
    </Panel>
  );
}

/** A few amounts one under another, each with its row of cubes. */
function Bars({ rows }: { rows: { key: string; name: ReactNode; value: ReactNode; part: number; color?: string; label: string }[] }) {
  return (
    <ul className="bp-bars">
      {rows.map((row) => (
        <li key={row.key}>
          <span>{row.name}</span>
          <b>{row.value}</b>
          <Meter value={row.part} color={row.color} cubes={26} label={row.label} />
        </li>
      ))}
    </ul>
  );
}

const DONE: Record<string, string> = { read: "Read", watch: "Watched", listen: "Listened", play: "Played" };

function SoFar({ summary }: { summary: ProfileSummary }) {
  const total = summary.read + summary.watch + summary.listen + summary.play;
  const most = Math.max(1, summary.read, summary.watch, summary.listen, summary.play);
  return (
    <Panel title={`${summary.year} so far`} select>
      <p className="bp-panel-note">{total > 0 ? `${hours(total)} with your library this year, and ${summary.finishedYear.toLocaleString()} finished.` : "Your time with the library this year shows here."}</p>
      <Bars rows={SERIES.map((series) => ({ key: series.key, name: DONE[series.key], value: hours(summary[series.key]), part: summary[series.key] / most, color: series.color, label: `${DONE[series.key]}: ${hours(summary[series.key])}` }))} />
    </Panel>
  );
}

function Goals({ profile }: { profile: Profile }) {
  const { year, goals, lastYears, value } = useYearGoals(profile);
  const kinds = useGoalKinds();
  return (
    <Panel title={`Goals for ${year}`} select>
      {goals.length === 0 ? (
        <p className="bp-panel-note">{lastYears.length ? `New year, new goals: set yours for ${year} on your profile in the regular app.` : "How many books to finish this year, games to complete, hours to play… Set them on your profile in the regular app."}</p>
      ) : (
        <Bars
          rows={goals.map((goal) => {
            const done = value(goal);
            const name = kinds.find(([kind]) => kind === goal.kind)?.[1] ?? goal.kind;
            return {
              key: goal.kind,
              name,
              value: (
                <>
                  {done.toLocaleString()} / {goal.target.toLocaleString()}
                  {done >= goal.target && <i className="bp-mark check" aria-label="Reached" />}
                </>
              ),
              part: done / goal.target,
              color: SERIES.find((series) => series.key === goal.kind)?.color,
              label: `${name}: ${Math.round(Math.min(1, done / goal.target) * 100)}%`,
            };
          })}
        />
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------ what you have, and what you've done with it

function YourLibrary({ summary }: { summary: ProfileSummary }) {
  const go = useGo();
  if (!summary.categories.length)
    return (
      <Panel title="Your library" select>
        <p className="bp-panel-note">Nothing in your library yet.</p>
      </Panel>
    );
  return (
    <Panel title="Your library">
      <div className="bp-actions">
        {summary.categories.map(({ category, count }) => (
          <Button key={category.key} icon={<CategoryIcon icon={category.icon} size={24} />} onPress={() => go(category.handler === "audio" ? { screen: "music", scope: category.key } : { screen: "library", scope: category.key })}>
            {category.name} <b className="bp-count">{count.toLocaleString()}</b>
          </Button>
        ))}
      </div>
      {summary.topArtists.length > 0 && (
        <p className="bp-panel-note">
          Most played artists this year: <b>{summary.topArtists.map((artist) => artist.name).join(", ")}</b>
        </p>
      )}
    </Panel>
  );
}

function Backlog() {
  const backlog = useQuery({ queryKey: ["profile-backlog"], queryFn: api.profileBacklog, staleTime: 30_000 }).data;
  const games = useGames().data;
  const cards = useCards((backlog?.items ?? []).map((entry) => entry.id)).data;
  const started = (backlog?.games ?? []).flatMap((entry) => games?.find((game) => game.id === entry.id) ?? []);
  const items = (backlog?.items ?? []).flatMap((entry) => cards?.find((card) => card.id === entry.id) ?? []);
  if (!backlog) return null;
  if (!started.length && !items.length)
    return (
      <Panel title="Pick up where you left off" select>
        <p className="bp-panel-note">Books, comics, films and games you've started and not finished show here.</p>
      </Panel>
    );
  return (
    <Row title="Pick up where you left off">
      {items.map((item) => (
        <ItemTile key={`i${item.id}`} item={item} />
      ))}
      {started.map((game) => (
        <GameTile key={`g${game.id}`} game={game} />
      ))}
    </Row>
  );
}

const Games = ({ title, games, detail }: { title: string; games: ArcadeGame[]; detail: (game: ArcadeGame) => string }) =>
  games.length ? (
    <Row title={title}>
      {games.map((game) => (
        <GameTile key={game.id} game={game} detail={detail(game)} />
      ))}
    </Row>
  ) : null;

/** Where your time goes: by console and store, by kind, by genre, by day and by hour. */
function Insights() {
  const { insights, consoles } = useInsights();
  if (!insights) return null;
  const ranks = (title: string, rows: { key: string; name: ReactNode; seconds: number; note?: string }[]) => {
    const most = Math.max(1, ...rows.map((row) => row.seconds));
    return (
      <Panel title={title} select>
        {rows.length ? <RankList rows={rows.map((row) => ({ key: row.key, name: row.name, value: timeLabel(row.seconds), part: row.seconds / most, note: row.note }))} /> : <p className="bp-panel-note">Nothing yet.</p>}
      </Panel>
    );
  };
  const weekdays = Array.from({ length: 7 }, (_, d) => new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: "short" }));
  const hour = (h: number) => new Date(2023, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
  const top = (values: number[]) => (values.some((value) => value > 0) ? values.indexOf(Math.max(...values)) : -1);
  const [day, time] = [top(insights.weekdays), top(insights.hours)];
  return (
    <section className="bp-insights">
      <h2 className="bp-row-title">Where your time goes</h2>
      <div className="bp-two">
        {ranks(
          "By console and store",
          consoles.map(([key, of]) => ({
            key,
            name: (
              <>
                <LogoMark name={key} className="setup-logo" /> {FILTER_LABELS[key as keyof typeof FILTER_LABELS] ?? key}
              </>
            ),
            seconds: of.seconds,
            note: plural(of.games, "game"),
          })),
        )}
        {ranks("By kind", insights.categories.map((category) => ({ key: category.name, name: category.name, seconds: category.seconds })))}
        {insights.genres.length > 0 && ranks("By genre", insights.genres.map((genre) => ({ key: genre.name, name: genre.name, seconds: genre.seconds })))}
        <Panel title="By day of the week" select>
          <ColumnsChart values={insights.weekdays} labels={weekdays} label="Time per day of the week" wide={5} />
          {day >= 0 && <p className="bp-panel-note">Your busiest day: {new Date(2023, 0, 1 + day).toLocaleDateString(undefined, { weekday: "long" })}.</p>}
        </Panel>
        <Panel title="By time of day" select>
          <ColumnsChart values={insights.hours} labels={Array.from({ length: 24 }, (_, h) => (h % 6 === 0 ? hour(h) : ""))} label="Time per hour of the day" wide={insights.genres.length ? 3 : 1} />
          <p className="bp-panel-note">{time >= 0 ? `Mostly around ${hour(time)}${insights.hoursSince ? `, since ${dayLabel(insights.hoursSince)}` : ""}.` : "Counted by the hour from now on: it fills in as you go."}</p>
        </Panel>
      </div>
    </section>
  );
}

/** What has happened, the newest first: ten at a time, and older as it's asked for. */
function Timeline() {
  const go = useGo();
  const games = useGames().data;
  const { timeline, events, months } = useTimeline();
  const [most, setMost] = useState(10);
  let left = most;
  const older = () => {
    setMost(most + 20);
    if (events.length < most + 20 && timeline.hasNextPage) void timeline.fetchNextPage();
  };
  const opens = (event: ProfileEvent) => (event.id == null || event.kind === "added" ? undefined : () => go({ screen: event.kind === "completed" || event.kind === "started" ? "game" : "item", id: event.id! }));
  if (!events.length)
    return (
      <Panel title="Timeline" select>
        <p className="bp-panel-note">{timeline.isPending ? "" : "What you finish, complete, start and add shows here as it happens."}</p>
      </Panel>
    );
  return (
    <Panel title="Timeline" className="bp-timeline">
      {months.map(([month, list]) => {
        const some = list.slice(0, Math.max(0, left));
        left -= list.length;
        return some.length ? (
          <div key={month}>
            <h3>{month}</h3>
            {some.map((event, n) => {
              const Icon = EVENT_ICON[event.kind];
              return <Line key={`${event.kind}-${event.at}-${n}`} before={<Icon aria-hidden />} title={eventText(event, games)} end={new Date(event.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} onOpen={opens(event)} />;
            })}
          </div>
        ) : null;
      })}
      {(events.length > most || timeline.hasNextPage) && (
        <div className="bp-actions">
          <Button disabled={timeline.isFetchingNextPage} onPress={older}>
            Show older
          </Button>
        </div>
      )}
    </Panel>
  );
}

function Reached({ summary }: { summary: ProfileSummary }) {
  const go = useGo();
  return (
    <Panel title="Achievements">
      <Meter value={summary.reached.length / Math.max(1, summary.achievements.length)} cubes={72} label={`Achievements reached: ${summary.reached.length} of ${summary.achievements.length}`} />
      {summary.reached.length === 0 ? (
        <p className="bp-panel-note">They come by themselves as you read, watch, listen and play.</p>
      ) : (
        <ul className="bp-medals">
          {summary.reached.slice(0, 12).map((achievement) => (
            <li key={achievement.key}>
              <Medal level={levelOf(achievement)} reached size={92} />
              <strong>{achievement.title}</strong>
              <span>{new Date(achievement.unlockedAt!).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="bp-actions">
        <Button icon={<Trophy />} onPress={() => go({ screen: "achievements" }, "right", true)}>
          See all achievements
        </Button>
      </div>
    </Panel>
  );
}

function Listened() {
  const go = useGo();
  const tracks = useProfileExtras().data?.topTracks;
  if (!tracks) return null;
  if (!tracks.length)
    return (
      <Panel title="Most listened" select>
        <p className="bp-panel-note">Play some music and your favourite songs show here.</p>
      </Panel>
    );
  return (
    <Row title="Most listened">
      {tracks.map((track) => (
        <ThingTile
          key={track.id}
          spec={{ id: `item:${track.id}`, kind: "jewel", aspect: JEWEL, print: { key: track.coverKey, title: track.title, icon: "music", view: track.coverView && track.coverView.key === track.coverKey ? track.coverView : null } }}
          info={{ title: track.title, facts: [track.artist] }}
          height={196}
          item={track.id}
          name={track.title}
          detail={[track.artist, plural(track.plays, "play")].filter(Boolean).join(" · ")}
          onOpen={() => go({ screen: "item", id: track.id })}
        />
      ))}
    </Row>
  );
}

function Ratings() {
  const ratings = useProfileExtras().data?.ratings;
  const games = useGames().data;
  const cards = useCards((ratings ?? []).filter((entry) => entry.kind === "item").map((entry) => entry.id)).data;
  if (!ratings) return null;
  if (!ratings.length)
    return (
      <Panel title="Your ratings" select>
        <p className="bp-panel-note">Give a book, film, song or game your stars from its page or panel, and it shows here.</p>
      </Panel>
    );
  return (
    <Row title="Your ratings">
      {ratings.map((entry) => {
        const stars = (
          <span className="bp-stars" aria-label={`${entry.rating} of 5 stars`}>
            {"★".repeat(entry.rating)}
            <i>{"★".repeat(5 - entry.rating)}</i>
          </span>
        );
        const game = entry.kind === "game" ? games?.find((g) => g.id === entry.id) : undefined;
        const card = entry.kind === "item" ? cards?.find((c) => c.id === entry.id) : undefined;
        return game ? (
          <GameTile key={`g${entry.id}`} game={game}>
            {stars}
          </GameTile>
        ) : card ? (
          <ItemTile key={`i${entry.id}`} item={card}>
            {stars}
          </ItemTile>
        ) : null;
      })}
    </Row>
  );
}

/** The stores, consoles and emulators in use (D-183). */
function Systems() {
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus }).data;
  const playable = (useGames().data ?? []).filter((game) => !game.missing);
  const launchers = (status?.stores ?? []).filter((store) => store.found);
  const emulators = (status?.emulators ?? []).filter((emulator) => emulator.found && !emulator.ignored);
  const consoles = [...new Set(playable.filter((game) => game.platform !== "pc").map((game) => game.platform))];
  const list = (name: string, rows: { key: string; name: string; logo?: string; count?: number }[]) =>
    rows.length > 0 && (
      <div>
        <h3>{name}</h3>
        <ul>
          {rows.map((row) => (
            <li key={row.key}>
              {row.logo && <LogoMark name={row.logo} className="setup-logo" />} {row.name}
              {row.count != null && <b className="bp-count">{row.count.toLocaleString()}</b>}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <Panel title="Consoles & launchers" className="bp-systems" select>
      {launchers.length + consoles.length + emulators.length === 0 ? (
        <p className="bp-panel-note">Arcade shows here the stores, emulators and consoles it finds.</p>
      ) : (
        <>
          {list("Launchers", launchers.map((store) => ({ key: store.key, name: store.name, logo: store.key, count: store.games })))}
          {list("Consoles", consoles.map((console) => ({ key: console, name: FILTER_LABELS[console as keyof typeof FILTER_LABELS] ?? console, logo: console, count: playable.filter((game) => game.platform === console).length })))}
          {list("Emulators", emulators.map((emulator) => ({ key: emulator.key, name: emulator.name })))}
        </>
      )}
    </Panel>
  );
}

/** How much of the width a part takes, in sixths: these share a row; the rest have it whole. */
const WIDE: Partial<Record<ProfileSectionKey, number>> = { streaks: 2, year: 2, goals: 2 };

/** Your profile (D-149, D-365): its card, then every part of the page shown in the regular app, in the order it's arranged there (D-354). */
function ProfilePage() {
  const profile = useProfile().data;
  const summary = useProfileSummary();
  if (!profile || !summary) return <Page>{null}</Page>;
  const parts: Record<ProfileSectionKey, ReactNode> = {
    glance: <Glance summary={summary} />,
    showcase: <Showcase profile={profile} />,
    activity: <Activity />,
    streaks: <Streaks />,
    year: <SoFar summary={summary} />,
    goals: <Goals profile={profile} />,
    library: <YourLibrary summary={summary} />,
    backlog: <Backlog />,
    mostPlayed: summary.topGames.length > 0 && <Games title="Most played" games={summary.topGames} detail={(game) => hours(game.playSeconds)} />,
    completed: summary.completed.length > 0 && <Games title="Completed" games={summary.completed.slice(0, 10)} detail={(game) => shortDay(game.completedAt!)} />,
    insights: <Insights />,
    timeline: <Timeline />,
    achievements: <Reached summary={summary} />,
    listened: <Listened />,
    ratings: <Ratings />,
    systems: <Systems />,
    // Its years, its stories and its card to share are the regular app's (D-369).
    rewind: null,
  };
  const rows: { key: ProfileSectionKey; wide: number }[][] = [];
  let room = 0;
  for (const { key, shown } of arranged(profile.sections) as { key: ProfileSectionKey; shown: boolean }[]) {
    if (!shown || !parts[key]) continue;
    const wide = WIDE[key] ?? 6;
    if (rows.length && wide <= room) rows[rows.length - 1].push({ key, wide });
    else {
      rows.push([{ key, wide }]);
      room = 6;
    }
    room -= wide;
  }
  return (
    <Page className="bp-profile">
      <Card profile={profile} summary={summary} />
      {rows.map((row) => (
        <div key={row.map((part) => part.key).join("+")} className="bp-parts" style={{ ["--cols" as string]: row.map((part) => `minmax(0, ${part.wide}fr)`).join(" ") } as CSSProperties}>
          {row.map((part) => (
            <div key={part.key}>{parts[part.key]}</div>
          ))}
        </div>
      ))}
    </Page>
  );
}

// ------------------------------------------------------------------ achievements

/** Every achievement (D-093): each kind with its medals, reached ones in their metal, and how far to the next. */
function AchievementsPage() {
  const list = useAchievements().data;
  const all = useMemo(() => (list ? families(list) : []), [list]);
  if (!list) return <Page>{null}</Page>;
  const reached = list.filter((achievement) => achievement.unlockedAt).length;
  return (
    <Page className="bp-achievements">
      <Panel className="bp-achieved" select autofocus>
        <Figure text={`${reached}/${list.length}`} height={84} />
        <div>
          <strong>Achievements reached</strong>
          <p className="bp-panel-note">They come by themselves as you read, watch, listen and play.</p>
          <Meter value={reached / Math.max(1, list.length)} cubes={48} label={`Achievements reached: ${reached} of ${list.length}`} />
        </div>
      </Panel>
      {all.map(({ family, levels, next }) => (
        <Panel key={family} className="bp-family" select>
          <div className="bp-family-words">
            <h2>{levels[0].title.replace(/ I$/, "")}</h2>
            {next ? (
              <>
                <p className="bp-panel-note">Next: {next.description}</p>
                <Meter value={next.progress / next.goal} cubes={26} label={`${next.progress} of ${next.goal}`} />
                <b>
                  {next.progress.toLocaleString()} of {next.goal.toLocaleString()}
                </b>
              </>
            ) : (
              <p className="bp-panel-note">All {levels.length} levels reached.</p>
            )}
          </div>
          <ol>
            {levels.map((level, n) => (
              <li key={level.key} className={level.unlockedAt ? "on" : undefined}>
                <Medal level={n} reached={!!level.unlockedAt} size={108} />
                <strong>{level.description.replace(/ \(.*\)$/, "")}</strong>
                <span>{level.unlockedAt ? date(level.unlockedAt, "long") : "Not yet"}</span>
              </li>
            ))}
          </ol>
        </Panel>
      ))}
    </Page>
  );
}

// ------------------------------------------------------------------ your year

const monthName = (month: number) => new Date(2000, month - 1, 1).toLocaleDateString(undefined, { month: "long" });

/** Your year in Digitify (D-065): its time, what it held and what had the most of it. */
function YearPage({ year }: { year: number }) {
  const go = useGo();
  const review = useQuery({ queryKey: ["year-review", year], queryFn: () => api.yearReview(year), placeholderData: keepPreviousData }).data;
  const total = review ? review.read + review.watch + review.listen + review.play : 0;
  const to = (next: number) => go({ screen: "year", id: next }, next > year ? "right" : "left", true);
  const lists = review
    ? [
        { title: "Most time with", rows: review.topItems, value: (n: number) => timeLabel(n * 60) },
        { title: "Most played games", rows: review.topGames, value: (n: number) => timeLabel(n * 60) },
        { title: "Most played artists", rows: review.topArtists, value: (n: number) => plural(n, "play") },
      ].filter((list) => list.rows.length > 0)
    : [];
  return (
    <Page className="bp-year">
      <div className="bp-year-head">
        <Button round icon={<ChevronLeft />} label="Previous year" onPress={() => to(year - 1)} />
        <Figure text={String(year)} height={126} />
        <Button round icon={<ChevronRight />} label="Next year" autofocus disabled={year >= new Date().getFullYear()} onPress={() => to(year + 1)} />
        {review && (
          <p>
            {total === 0 && review.added === 0 ? (
              `Nothing recorded in ${year}. Time spent reading, watching, listening and playing shows up here.`
            ) : (
              <>
                <b>{timeLabel(total)}</b> with your library, over <b>{plural(review.daysActive, "day")}</b>.
              </>
            )}
          </p>
        )}
      </div>
      {review && (total > 0 || review.added > 0) && (
        <>
          <div className="bp-figures four">
            {SERIES.map((series) => {
              const [value, unit] = timeFigure(review[series.key]);
              return <FigurePanel key={series.key} value={value} unit={unit} label={series.label} color={series.color} />;
            })}
          </div>
          <div className="bp-figures">
            <FigurePanel value={String(review.finished)} label="Finished" />
            <FigurePanel value={String(review.added)} label="Added to the library" />
            <FigurePanel value={String(review.longestStreak)} unit={review.longestStreak === 1 ? "day" : "days"} label="Longest streak" color="#ffb02e" />
          </div>
          {(review.bestMonth || review.bestDay) && (
            <div className="bp-two">
              {review.bestMonth && (
                <Panel className="bp-word" select>
                  <strong>{monthName(review.bestMonth[0])}</strong>
                  <p className="bp-panel-note">Your busiest month: {timeLabel(review.bestMonth[1])}</p>
                </Panel>
              )}
              {review.bestDay && (
                <Panel className="bp-word" select>
                  <strong>{new Date(`${review.bestDay[0]}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" })}</strong>
                  <p className="bp-panel-note">Your busiest day: {timeLabel(review.bestDay[1])}</p>
                </Panel>
              )}
            </div>
          )}
          <div className="bp-two">
            {lists.map((list) => {
              const most = Math.max(1, ...list.rows.map((row) => row.count));
              return (
                <Panel key={list.title} title={list.title} select>
                  <RankList rows={list.rows.map((row) => ({ key: row.key, name: row.name, value: list.value(row.count), part: row.count / most }))} />
                </Panel>
              );
            })}
          </div>
        </>
      )}
    </Page>
  );
}
