import { type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Award, ChartColumn, Gamepad2, LibraryBig, Joystick } from "lucide-react";
import { photoContext } from "../../lib/routes";
import { api, type ArcadeGame, type ItemCard } from "../../lib/api";
import { ArcadeTile } from "../arcade/ArcadeScreen";
import { consoleOf, GameBadge, GameCover, GameMarks, gameAspect, playTime } from "../arcade/shared";
import { useHomeGames } from "../home/GameSections";
import { useCoverShape, usePreferences, type HomeSection, homeSectionHidden } from "../../lib/preferences";
import { StatsPanel } from "../home/Stats";
import { SCREENS, SectionTitle, TileBody, shortcutColumns } from "../home/HomePage";
import { sourceProps } from "../../components/SourceTag";
import { useCategories, useDashboard } from "../../lib/queries";
import { CategoryIcon, Cover } from "../../components/common";
import { CoverMarks } from "../../components/MediaCard";
import { Tile, Scroller, Row } from "./BpTiles";
import type { BigPictureSearch } from "./BigPicture";

/** "Featured today", as on Home: one item, big, with its description; half of the Spotlight (D-184). */
export function FeaturedCard({ item }: { item: ItemCard }) {
  const navigate = useNavigate();
  const blurb = useQuery({ queryKey: ["blurb", item.id], queryFn: () => api.blurbs([item.id]).then((list) => list[0] ?? null) });
  const { shape, aspect } = useCoverShape()(item);
  return (
      <button type="button" className="bp-featured" data-bp-focus onClick={() => void navigate({ to: "/bp", search: { screen: "item", id: item.id } })}>
        {item.coverKey && (
          <span className="bp-featured-backdrop" aria-hidden>
            <Cover item={item} size="cover" />
          </span>
        )}
        <span className="bp-featured-art" data-shape={shape} style={{ ["--a" as string]: aspect }} {...sourceProps(item.source)}>
          <Cover item={item} size="cover" />
          <CoverMarks item={item} />
        </span>
        <span className="bp-featured-body">
          <span className="bp-featured-eyebrow">
            <Award size={20} /> Featured today <span className="section-source">(Library)</span>
          </span>
          <strong>{item.title}</strong>
          {(item.subtitle || item.year) && <span className="bp-featured-sub">{[item.subtitle, item.year].filter(Boolean).join(" · ")}</span>}
          {blurb.data && blurb.data.facts.length > 0 && <span className="bp-featured-facts">{blurb.data.facts.join(" · ")}</span>}
          {blurb.data?.description && <span className="bp-featured-description">{blurb.data.description}</span>}
        </span>
      </button>
  );
}

/** Opens a game's own screen in Big Picture (D-120), where it's played from. */
export function useOpenGame() {
  const navigate = useNavigate();
  return (game: ArcadeGame) => void navigate({ to: "/bp", search: { screen: "game", id: game.id } });
}

/** Home's game rows in Big Picture (D-041): A opens a game's screen, as in Arcade (D-120). */
export function GameRowBP({ title, games }: { title: ReactNode; games: ArcadeGame[] }) {
  const open = useOpenGame();
  if (!games.length) return null;
  return (
    <section className="bp-row">
      <h2>{title}</h2>
      <Scroller>
        {games.map((game) => (
          <ArcadeTile key={game.id} game={game} autofocus={false} height={240} onPlay={() => open(game)} />
        ))}
      </Scroller>
    </section>
  );
}

/** "Up next" in Big Picture (D-050): what comes next, mixed; A opens an item or plays a game. */
export function UpNextBP({ watching, reading, next, games }: { watching: ItemCard[]; reading: ItemCard[]; next: ItemCard[]; games: ArcadeGame[] }) {
  const open = useOpenGame();
  const lists = [watching.slice(0, 4), reading.slice(0, 4), next.slice(0, 4)];
  const items: ItemCard[] = [];
  const seen = new Set<number>();
  for (let n = 0; n < 4; n++) for (const list of lists) if (list[n] && !seen.has(list[n].id)) (seen.add(list[n].id), items.push(list[n]));
  if (!items.length && !games.length) return null;
  return (
    <section className="bp-row">
      <h2>
        <SectionTitle section="upNext" />
      </h2>
      <Scroller>
        {items.map((item) => (
          <Tile key={`i${item.id}`} item={item} height={240} />
        ))}
        {games.slice(0, 4).map((game) => (
          <ArcadeTile key={`g${game.id}`} game={game} autofocus={false} height={240} onPlay={() => open(game)} />
        ))}
      </Scroller>
    </section>
  );
}

/** "Game of the day" in Big Picture: A opens its screen (D-120); half of the Spotlight (D-184). */
export function FeaturedGameBP({ game }: { game: ArcadeGame }) {
  const open = useOpenGame();
  return (
      <button type="button" className="bp-featured" data-bp-focus onClick={() => open(game)}>
        {game.coverKey && (
          <span className="bp-featured-backdrop" aria-hidden>
            <GameCover game={game} size="cover" fill />
          </span>
        )}
        <span className="bp-featured-art arcade-bp-art" style={{ ["--a" as string]: gameAspect(game) }}>
          <GameCover game={game} size="cover" />
          <GameBadge game={game} />
          <GameMarks game={game} big />
        </span>
        <span className="bp-featured-body">
          <span className="bp-featured-eyebrow">
            <Gamepad2 size={20} /> Game of the day <span className="section-source">(Arcade)</span>
          </span>
          <strong>{game.title}</strong>
          <span className="bp-featured-sub">{consoleOf(game)}</span>
          <span className="bp-featured-facts">{game.playSeconds > 0 ? `${playTime(game.playSeconds)} played` : "Not played yet"}</span>
        </span>
      </button>
  );
}

/** The Spotlight in Big Picture (D-184): Featured today and Game of the day, side by side as on Home. */
export function SpotlightBP({ item, game }: { item: ItemCard | null; game: ArcadeGame | null }) {
  if (!item && !game) return null;
  return (
    <section className={`bp-row bp-spotlight${item && game ? " both" : ""}`} aria-label="Spotlight">
      {item && <FeaturedCard item={item} />}
      {game && <FeaturedGameBP game={game} />}
    </section>
  );
}

/** Home in Big Picture: the same sections as Home, in the order (and with the ones hidden) set in "Customize Home". */
export function HomeScreen() {
  // Items opened from Big Picture's Home step through no list (D-145).
  photoContext.params = null;
  const dashboard = useDashboard();
  const categories = useCategories();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const games = useHomeGames();
  const data = dashboard.data;
  if (!data) return null;
  const sections: Partial<Record<HomeSection, ReactNode>> = {
    // Home Shortcuts (D-184): the same cards as on Home, the covers fanning out when selected.
    tiles: (() => {
      const shown = categories.data?.filter((c) => !c.isHidden) ?? [];
      const columns = shortcutColumns(shown.length + (preferences.showEverything ? 2 : 1));
      const go = (search: BigPictureSearch) => void navigate({ to: "/bp", search });
      return (
        <section className="bp-row">
          <h2>
            <SectionTitle section="tiles" />
          </h2>
          <div className="bp-shortcuts" style={{ ["--cols" as string]: columns }}>
            {preferences.showEverything && (
              <button type="button" className="bp-shortcut" data-bp-focus data-bp-autofocus onClick={() => go({ screen: "library", scope: "all" })}>
                <TileBody label="Everything" screen={SCREENS.all} covers={data.tileCovers.all ?? []} icon={<LibraryBig size={36} />} count={data.totals.items} tile="all" />
              </button>
            )}
            {shown.map((category, index) => (
              <button key={category.key} type="button" className="bp-shortcut" data-bp-focus onClick={() => go({ screen: "library", scope: category.key })}>
                <TileBody
                  label={category.name}
                  screen={SCREENS[category.key] ?? index % 5}
                  covers={data.tileCovers[category.key] ?? []}
                  icon={<CategoryIcon icon={category.icon} size={36} />}
                  count={category.itemCount}
                  turn={index + 1}
                  tile={category.key}
                 
                />
              </button>
            ))}
            <button type="button" className="bp-shortcut" data-bp-focus onClick={() => go({ screen: "arcade" })}>
              <TileBody label="Arcade" screen={SCREENS.arcade} covers={games.covers} icon={<Joystick size={36} />} count={games.count} turn={shown.length + 1} tile="arcade" />
            </button>
          </div>
        </section>
      );
    })(),
    continuePlaying: <GameRowBP title={<SectionTitle section="continuePlaying" />} games={games.recent} />,
    because: data.because && (
      <Row
        title={
          <>
            Because you liked {data.because.seed.title} <span className="section-source">(Library)</span>
          </>
        }
        items={data.because.items}
      />
    ),
    upNext: <UpNextBP watching={data.continueWatching} reading={data.continueItems} next={data.nextVolumes} games={games.recent} />,
    favoriteGames: <GameRowBP title={<SectionTitle section="favoriteGames" />} games={games.favorites} />,
    featured: <SpotlightBP item={preferences.home.hidden.includes("featured") ? null : data.featured} game={preferences.home.hidden.includes("featuredGame") ? null : games.featured ?? null} />,
    favorites: <Row title={<SectionTitle section="favorites" />} items={data.favorites} />,
    // Smaller than the other rows, as before.
    continueWatching: <Row title={<SectionTitle section="continueWatching" />} items={data.continueWatching} height={190} />,
    continueReading: <Row title={<SectionTitle section="continueReading" />} items={data.continueItems} height={190} />,
    recentlyOpened: <Row title={<SectionTitle section="recentlyOpened" />} items={data.recentlyOpened} />,
    recentlyAdded: <Row title={<SectionTitle section="recentlyAdded" />} items={data.recent} />,
    stats: (data.totals.items > 0 || games.count > 0) && (
      <section className="bp-row bp-stats">
        <h2>
          <ChartColumn size={26} /> <SectionTitle section="stats" />
        </h2>
        <StatsPanel bigPicture />
      </section>
    ),
  };
  return (
    <>
      {preferences.home.order
        .filter((section) => !homeSectionHidden(preferences.home, section))
        .map((section) => (sections[section] ? <div key={section}>{sections[section]}</div> : null))}
    </>
  );
}
