import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, CalendarHeart, Joystick, LibraryBig, Star } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api, type ArcadeGame, type ItemCard, type TileCover } from "../../lib/api";
import { plural } from "../../lib/format";
import { homeSectionHidden, shortcutColor, useCoverShape, usePreferences, type HomeSection as HomePart } from "../../lib/preferences";
import { useCategories, useDashboard } from "../../lib/queries";
import { CategoryIcon } from "../../components/common";
import { Marquee } from "../../components/Marquee";
import { consoleOf, lastPlayed, playTime } from "../arcade/shared";
import { useHomeGames } from "../home/GameSections";
import { shortcutColumns } from "../home/HomePage";
import { timeLabel } from "../home/Stats";
import { weekChange } from "../home/Week";
import { useAchievements } from "../home/YearViews";
import { bodyOf, type ThingSpec } from "./gl/things";
import { DaysChart, FigurePanel, Legend, MonthGoals, RankList, SERIES, timeFigure, useYear, YearCalendar } from "./figures";
import { GameTile, gameInfo, gameThing, itemInfo, itemKind, itemSort, ItemTile, useItemThing } from "./library";
import { Button, Page, Panel, Row, tellOf, useGo, useSection, type Info } from "./kit";
import { Thing } from "./Stage";
import type { BigPictureSearch } from "./BigPicture";

/** A cover of a shortcut's as the thing it is. */
function useCoverThings() {
  const shapeOf = useCoverShape();
  return (covers: TileCover[]): ThingSpec[] =>
    covers
      .filter((cover, i) => covers.findIndex((other) => other.key === cover.key) === i)
      .map((cover) => {
        const { shape, aspect } = shapeOf({ handler: cover.handler, category: cover.category ?? null, coverShape: cover.coverShape ?? null, aspect: cover.aspect ?? null });
        const kind = cover.box ? "case" : itemKind(cover, shape);
        return {
          id: `cover:${cover.key}`,
          kind,
          aspect: bodyOf(kind, cover.box ?? aspect),
          color: cover.box ? "#14161d" : cover.color,
          print: { key: cover.key, color: cover.color, view: cover.view?.key === cover.key ? cover.view : null, whole: cover.whole },
        };
      });
}

interface Shortcut {
  tile: string;
  name: string;
  count: number;
  covers: TileCover[];
  icon: ReactNode;
  to: BigPictureSearch;
}

/**
 * Home's shortcuts (D-074, D-390): a block of its section's colour (or the user's picture on it, D-184)
 * with what it holds standing in front, three at a time.
 */
function Shortcuts({ shortcuts }: { shortcuts: Shortcut[] }) {
  const go = useGo();
  const things = useCoverThings();
  const { preferences } = usePreferences();
  return (
    <section className="bp-shortcuts" aria-label="Shortcuts" data-bp-ends style={{ ["--cols" as string]: shortcutColumns(shortcuts.length) }}>
      {shortcuts.map((shortcut, i) => {
        const background = preferences.tileBackgrounds[shortcut.tile];
        const color = shortcutColor(shortcut.tile, preferences.sectionColors) ?? "#5b62d6";
        return (
          <button
            key={shortcut.tile}
            type="button"
            className="bp-shortcut"
            data-bp-focus
            data-bp-autofocus={i === 0 || undefined}
            ref={tellOf({ title: shortcut.name, facts: [shortcut.tile === "arcade" ? plural(shortcut.count, "game") : plural(shortcut.count, "item")] })}
            onClick={() => go(shortcut.to)}
          >
            <Thing
              spec={{
                id: `shortcut:${shortcut.tile}`,
                kind: "stand",
                color,
                tint: color,
                print: background ? { key: background.key, view: background.view } : { key: null, title: shortcut.name, color, icon: "library" },
                things: things(shortcut.covers),
              }}
            />
            <span className="bp-shortcut-name">
              {shortcut.icon}
              <strong>
                <Marquee text={shortcut.name} />
              </strong>
              <span>{shortcut.count.toLocaleString()}</span>
            </span>
          </button>
        );
      })}
    </section>
  );
}

/** One thing of the day, large: its object, what it is and a few words of it. */
function Spot({ eyebrow, icon, spec, title, sub, facts, text, info, item, game, favorite, onOpen }: { eyebrow: string; icon: ReactNode; spec: ThingSpec; title: string; sub?: string | null; facts?: string | null; text?: string | null; info: Info; item?: number; game?: number; favorite?: boolean; onOpen: () => void }) {
  return (
    <Panel className="bp-spot" onOpen={onOpen} info={info} mark={{ item, game, favorite }}>
      <Thing spec={spec} />
      <span className="bp-spot-words">
        <span className="bp-eyebrow">
          {icon} {eyebrow}
        </span>
        <strong>{title}</strong>
        {sub && <span>{sub}</span>}
        {facts && <span className="bp-spot-facts">{facts}</span>}
        {text && <span className="bp-spot-text">{text}</span>}
      </span>
    </Panel>
  );
}

function Spotlight({ item, game }: { item: ItemCard | null; game: ArcadeGame | null }) {
  const go = useGo();
  const thing = useItemThing();
  const blurb = useQuery({ queryKey: ["blurb", item?.id], queryFn: () => api.blurbs([item!.id]).then((list) => list[0] ?? null), enabled: !!item });
  if (!item && !game) return null;
  const when = game && lastPlayed(game.lastPlayedAt);
  return (
    <section className={`bp-spots${item && game ? " both" : ""}`} aria-label="Spotlight">
      {item && (
        <Spot
          eyebrow="Featured today"
          icon={<Star />}
          spec={thing(item)}
          title={item.title}
          sub={[item.subtitle, item.year, itemSort(item)].filter(Boolean).join(" · ")}
          facts={blurb.data?.facts.join(" · ")}
          text={blurb.data?.description}
          info={itemInfo(item)}
          item={item.id}
          favorite={item.isFavorite}
          onOpen={() => go({ screen: "item", id: item.id })}
        />
      )}
      {game && (
        <Spot
          eyebrow="Game of the day"
          icon={<Joystick />}
          spec={gameThing(game)}
          title={game.title}
          sub={consoleOf(game)}
          facts={game.playSeconds > 0 ? `${playTime(game.playSeconds)} played${when ? ` · last ${when}` : ""}` : "Not played yet"}
          info={gameInfo(game)}
          game={game.id}
          favorite={game.isFavorite}
          onOpen={() => go({ screen: "game", id: game.id })}
        />
      )}
    </section>
  );
}

const Items = ({ title, items, height }: { title: string; items: ItemCard[]; height?: number }) =>
  items.length ? (
    <Row title={title}>
      {items.map((item) => (
        <ItemTile key={item.id} item={item} height={height} />
      ))}
    </Row>
  ) : null;
const Games = ({ title, games }: { title: string; games: ArcadeGame[] }) =>
  games.length ? (
    <Row title={title}>
      {games.map((game) => (
        <GameTile key={game.id} game={game} />
      ))}
    </Row>
  ) : null;

/** What comes next, mixed (D-050): each kind's first ones near the front. */
function UpNext({ watching, reading, next, games }: { watching: ItemCard[]; reading: ItemCard[]; next: ItemCard[]; games: ArcadeGame[] }) {
  const lists: ({ item: ItemCard } | { game: ArcadeGame })[][] = [watching, reading, next].map((list) => list.slice(0, 4).map((item) => ({ item })));
  lists.push(games.slice(0, 4).map((game) => ({ game })));
  const seen = new Set<number>();
  const entries: (typeof lists)[number] = [];
  for (let n = 0; n < 4; n++)
    for (const list of lists) {
      const entry = list[n];
      if (!entry || ("item" in entry && seen.has(entry.item.id))) continue;
      if ("item" in entry) seen.add(entry.item.id);
      entries.push(entry);
    }
  if (!entries.length) return null;
  return <Row title="Up next">{entries.map((entry) => ("item" in entry ? <ItemTile key={`i${entry.item.id}`} item={entry.item} /> : <GameTile key={`g${entry.game.id}`} game={entry.game} />))}</Row>;
}

/** This week in a line (D-164): its time, what had the most and how it compares. */
function ThisWeek() {
  const week = useQuery({ queryKey: ["week-review"], queryFn: api.weekReview, staleTime: 60_000 }).data;
  if (!week) return null;
  const total = week.read + week.watch + week.listen + week.play;
  const change = weekChange(week);
  return (
    <p className="bp-week">
      <b>This week</b>
      {total > 0 ? ` ${timeLabel(total)}` : " Nothing yet: time reading, watching, listening and playing counts here."}
      {SERIES.filter((series) => week[series.key] > 0).sort((a, b) => week[b.key] - week[a.key]).map((series) => (
        <span key={series.key}>
          <i style={{ background: series.color }} aria-hidden /> {timeLabel(week[series.key])} {series.label.toLowerCase()}
        </span>
      ))}
      {week.finished > 0 && <span>{week.finished} finished</span>}
      {change && total > 0 && <span className="quiet">{change}</span>}
    </p>
  );
}

/** Home's statistics (D-023) in Big Picture's own figures. */
export function Statistics() {
  const go = useGo();
  const stats = useQuery({ queryKey: ["stats"], queryFn: api.stats, staleTime: 60_000 }).data;
  const achievements = useAchievements().data;
  const [year, setYear] = useYear();
  if (!stats) return null;
  const reached = (achievements ?? []).filter((a) => a.unlockedAt).sort((a, b) => (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? ""));
  const largest = Math.max(...stats.categories.map((category) => category.count), 1);
  const [mostPlays, mostMinutes] = [Math.max(1, ...stats.topArtists.map((a) => a.count)), Math.max(1, ...stats.topGames.map((g) => g.count))];
  return (
    <section className="bp-stats">
      <h2 className="bp-row-title">Statistics</h2>
      <ThisWeek />
      <div className="bp-figures">
        {SERIES.map((series) => {
          const [value, unit] = timeFigure(stats.month[series.key]);
          return <FigurePanel key={series.key} value={value} unit={unit} label={`${series.label} this month`} note={`${timeLabel(stats.year[series.key])} this year`} color={series.color} />;
        })}
        <FigurePanel value={String(stats.streak)} unit={stats.streak === 1 ? "day" : "days"} label="Streak" note={`Best: ${plural(stats.bestStreak, "day")} in a row`} color="#ffb02e" />
        <FigurePanel value={String(stats.finishedMonth)} label="Finished this month" note={`${stats.finishedYear.toLocaleString()} this year · ${stats.inProgress.toLocaleString()} in progress`} />
      </div>
      <MonthGoals stats={stats} />
      <Panel>
        <YearCalendar year={year} onYear={setYear}>
          <Button icon={<CalendarHeart />} onPress={() => go({ screen: "year", id: year })}>
            Your {year}
          </Button>
        </YearCalendar>
      </Panel>
      <div className="bp-two">
        <Panel title="Last 14 days" select>
          <Legend />
          <DaysChart days={stats.days} />
        </Panel>
        <Panel title="Your library" select>
          <RankList rows={stats.categories.map((category) => ({ key: category.key, name: category.name, value: category.count.toLocaleString(), part: category.count / largest }))} />
        </Panel>
      </div>
      <div className="bp-two">
        {stats.topArtists.length > 0 && (
          <Panel title="Most played artists this year" select>
            <RankList rows={stats.topArtists.map((artist) => ({ key: artist.key, name: artist.name, value: plural(artist.count, "play"), part: artist.count / mostPlays }))} />
          </Panel>
        )}
        {stats.topGames.length > 0 && (
          <Panel title="Most played games this year" select>
            <RankList rows={stats.topGames.map((game) => ({ key: game.key, name: game.name, value: timeLabel(game.count * 60), part: game.count / mostMinutes }))} />
          </Panel>
        )}
      </div>
      {achievements && (
        <div className="bp-actions">
          <Button icon={<Award />} onPress={() => go({ screen: "achievements" })}>
            {`Achievements: ${reached.length} of ${achievements.length}${reached[0] ? `, latest ${reached[0].title}` : ""}`}
          </Button>
        </div>
      )}
      <p className="bp-fine">
        {stats.since
          ? `Time counts while a reader is open and in use, while a video or music plays, or while a game from Arcade runs (since ${new Date(`${stats.since}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}). It stays on this computer.`
          : "Time spent reading, watching, listening and playing shows up here once you start. It stays on this computer."}
        {stats.playsMonth > 0 && ` ${plural(stats.playsMonth, "track")} played this month.`}
      </p>
    </section>
  );
}

/** Big Picture's Home (D-390): Home's sections, in the order and with the ones hidden set in Customize Home, each as what it is. */
export function HomeSection() {
  useSection("home");
  // Items opened from Big Picture's Home step through no list (D-145).
  photoContext.params = null;
  const data = useDashboard().data;
  const categories = useCategories();
  const { preferences } = usePreferences();
  const games = useHomeGames();
  const shortcuts = useMemo((): Shortcut[] => {
    if (!data) return [];
    const shown = categories.data?.filter((c) => !c.isHidden) ?? [];
    return [
      ...(preferences.showEverything ? [{ tile: "all", name: "Everything", count: data.totals.items, covers: data.tileCovers.all ?? [], icon: <LibraryBig />, to: { screen: "library", scope: "all" } as BigPictureSearch }] : []),
      ...shown.map((c): Shortcut => ({ tile: c.key, name: c.name, count: c.itemCount, covers: data.tileCovers[c.key] ?? [], icon: <CategoryIcon icon={c.icon} size={24} />, to: c.handler === "audio" ? { screen: "music", scope: c.key } : { screen: "library", scope: c.key } })),
      { tile: "arcade", name: "Arcade", count: games.count, covers: games.covers, icon: <Joystick />, to: { screen: "arcade" } },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, categories.data, preferences.showEverything, games.count, games.covers.map((cover) => cover.key).join()]);
  if (!data) return <Page>{null}</Page>;
  const hidden = preferences.home.hidden;
  const parts: Partial<Record<HomePart, ReactNode>> = {
    tiles: <Shortcuts shortcuts={shortcuts} />,
    continuePlaying: <Games title="Continue playing" games={games.recent} />,
    because: data.because && <Items title={`Because you liked ${data.because.seed.title}`} items={data.because.items} />,
    upNext: <UpNext watching={data.continueWatching} reading={data.continueItems} next={data.nextVolumes} games={games.recent} />,
    favoriteGames: <Games title="Favorite games" games={games.favorites} />,
    featured: <Spotlight item={hidden.includes("featured") ? null : data.featured} game={hidden.includes("featuredGame") ? null : (games.featured ?? null)} />,
    favorites: <Items title="Favorites" items={data.favorites} />,
    continueWatching: <Items title="Continue watching" items={data.continueWatching} height={200} />,
    continueReading: <Items title="Pick up where you left off" items={data.continueItems} height={200} />,
    recentlyOpened: <Items title="Recently opened" items={data.recentlyOpened} />,
    recentlyAdded: <Items title="Recently added" items={data.recent} />,
    stats: (data.totals.items > 0 || games.count > 0) && <Statistics />,
  };
  return (
    <Page className="bp-home">
      {preferences.home.order
        .filter((part) => !homeSectionHidden(preferences.home, part))
        .map((part) => (parts[part] ? <div key={part}>{parts[part]}</div> : null))}
    </Page>
  );
}
