import { Fragment, useMemo } from "react";
import { usePreferences } from "../../lib/preferences";
import { allCollections, arcadeTag, belongsTo, defaultCollection, gamesOf, useArcadeCollections } from "../arcade/Collections";
import { LogoMark } from "../arcade/logos";
import { consoleKey, FILTER_LABELS, useArcade, useArcadeFilters, useLaunch, useShownGames } from "../arcade/shared";
import { gameOnSet, gameThing, GameTile, SetTile, SetWall, TILE } from "./library";
import { Empty, Grid, Page, spanOf, Tabs, useGo, useSection } from "./kit";

/** The games in a row, close together and without their names (D-412). */
const ACROSS = 8;

const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? "game" : "games"}`;

/** "A", "A and B", "A, B and C" (D-360: the games being played). */
function listTitles(titles: string[]): string {
  return titles.length < 2 ? (titles[0] ?? "") : `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
}

/**
 * Big Picture's Arcade (D-390): its collections, then a tab for each console view one has, the games in the
 * boxes they came in. A opens a game's page, where it's played from.
 */
export function ArcadeSection({ scope }: { scope?: string }) {
  useSection("arcade");
  const go = useGo();
  const { status, games, starting } = useArcade();
  const collections = useArcadeCollections();
  const inCollections = scope === "collections" || !!scope?.startsWith("collection:");
  const openId = scope?.startsWith("collection:") ? Number(scope.slice("collection:".length)) : null;
  const open = openId != null ? (defaultCollection(openId) ?? collections.data?.find((c) => c.id === openId)) : undefined;
  const inOpen = useMemo(() => (open ? belongsTo(open) : null), [open]);
  const shown = useShownGames(games.data, "", inOpen);
  const { error } = useLaunch();
  const view = useArcadeFilters();
  const { preferences } = usePreferences();
  // By console, each one's games are under its name.
  const startsConsole = (index: number) => preferences.arcade.sort === "console" && (index === 0 || consoleKey(shown[index - 1]) !== consoleKey(shown[index]));
  const tabs = [{ key: "collections", name: "Collections" }, ...view.filters.map((filter, i) => ({ key: filter as string, name: FILTER_LABELS[filter], apart: i === 0 }))];
  const at = inCollections ? "collections" : view.current;
  const playing = (status.data?.playing ?? []).flatMap((id) => games.data?.find((g) => g.id === id) ?? []);
  return (
    <>
      <Tabs
        tabs={tabs}
        current={at}
        onChoose={(key, how) => {
          if (key !== "collections") view.choose(key as (typeof view.filters)[number]);
          go(key === "collections" ? { screen: "arcade", scope: "collections" } : { screen: "arcade" }, how, true);
        }}
      />
      <Page key={inCollections ? (open ? `c${open.id}` : "collections") : view.current}>
        {open && (
          <header className="bp-heading">
            <h2>{open.name}</h2>
            <span>{count(shown.length)}</span>
          </header>
        )}
        {playing.length > 0 && <p className="bp-note playing">Playing {listTitles(playing.map((g) => g.title))}. Digitify's music is silent until the game closes (the menu brings it back).</p>}
        {starting && !playing.length && <p className="bp-note">Starting through {starting.store}…</p>}
        {error && <p className="bp-note error">{error}</p>}
        {inCollections && !open ? (
          <SetWall of={allCollections(collections.data)} kind="cube">
            {(collection, index, height) => {
              const inIt = gamesOf(collection, games.data);
              return (
                <SetTile
                  key={collection.id}
                  id={`games:${collection.id}`}
                  kind="cube"
                  name={collection.name}
                  detail={count(inIt.length)}
                  sort={`${arcadeTag(collection, 16).label} collection`}
                  covers={inIt.filter((g) => g.coverKey).map(gameOnSet)}
                  icon="arcade"
                  height={height}
                  autofocus={index === 0}
                  onOpen={() => go({ screen: "arcade", scope: `collection:${collection.id}` })}
                />
              );
            }}
          </SetWall>
        ) : games.data && shown.length === 0 ? (
          <Empty>{games.data.length === 0 ? "No games yet. Set up Arcade from the regular app: Arcade › Configuration." : open ? "No games in this collection." : "No games for this console."}</Empty>
        ) : (
          <Grid of={shown} span={(game) => spanOf(gameThing(game))} height={TILE} across={ACROSS} gap={30} starts={startsConsole} className="games">
            {(game, index, height) => (
              <Fragment key={game.id}>
                {startsConsole(index) && (
                  <h2 className="bp-console">
                    <LogoMark name={consoleKey(game) === "others" ? "pc" : consoleKey(game)} size={22} />
                    {FILTER_LABELS[consoleKey(game)]}
                  </h2>
                )}
                <GameTile game={game} height={height} autofocus={index === 0} bare />
              </Fragment>
            )}
          </Grid>
        )}
      </Page>
    </>
  );
}
