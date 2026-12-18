import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Marquee } from "../../components/Marquee";
import { Award, BadgeCheck, BookOpen, Clapperboard, Flame, Gamepad2, Headphones, LibraryBig, Star, Trophy } from "lucide-react";
import { api } from "../../lib/api";
import { moveFocus } from "../../lib/bigpicture";
import { usePad } from "../../lib/gamepad";
import { CategoryIcon, Cover } from "../../components/common";
import { FILTER_LABELS, GameCover, gameAspect } from "../arcade/shared";
import type { ArcadeGame } from "../../lib/api";
import { LogoMark } from "../arcade/logos";
import { hours, sinceLabel, useProfile, useProfileExtras, useProfileSummary } from "./data";
import { ProfileAvatar, ProfileBanner } from "./Picture";
import { LevelBar } from "./ProfilePage";
import { ActivitySection, BacklogSection, BadgesRow, GoalsSection, InsightsSection, ShowcaseSection, StatusLine, StreaksSection, TimelineSection } from "./ProfileMore";
import { arranged, rows, sectionWidth, useProfileTheme, type ProfileSectionKey } from "./sections";

/** What can be used inside a part of the regular profile: its links and buttons. */
const INTERACTIVE = "a[href], button:not([disabled])";
/** Rows of a list selected whole, one after another, a link in them or not (the timeline's entries):
 *  A uses the link in one. */
const ROWS = ".profile-event";
/** Other things that open with a click: the calendar's days that had time (any day can be picked
 *  with the mouse; the controller goes through those with something to see). */
const PICKABLE = ".calendar-day.pickable:not(.level-0)";

/**
 * A part of the regular profile shown as it is there (D-365), a little larger for the screen, and
 * used as there (D-368): the controller selects each of its favourites, entries and buttons, and A
 * uses them. What opens an item or a game opens Big Picture's page of it; a part with nothing to use
 * in it is selected as a whole, so the controller still reaches it. Its buttons for changing it
 * (Edit and the like) stay in the regular app.
 */
function Shown({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [inner, setInner] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    // Its parts arrive (and change) as their figures load: each time, what's in it is made selectable.
    const mark = () => {
      const rows = [...element.querySelectorAll<HTMLElement>(ROWS)];
      rows.forEach((row) => {
        row.setAttribute("data-bp-focus", "");
        row.tabIndex = -1;
      });
      const pickable = [...element.querySelectorAll<HTMLElement>(PICKABLE)];
      pickable.forEach((day) => {
        day.setAttribute("data-bp-focus", "");
        day.tabIndex = -1;
      });
      // A button that can't be used now (the next year's arrow, in this year) isn't selected (D-369).
      element.querySelectorAll<HTMLElement>("button[disabled][data-bp-focus]").forEach((e) => e.removeAttribute("data-bp-focus"));
      const found = [...element.querySelectorAll<HTMLElement>(INTERACTIVE)].filter((e) => !e.closest(ROWS));
      found.forEach((e) => e.setAttribute("data-bp-focus", ""));
      found.push(...rows, ...pickable);
      setInner(found.some((e) => e.getClientRects().length > 0));
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(element, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  // An item's or a game's link goes to Big Picture's page of it, not the regular app's.
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const row = target.matches(ROWS) ? target : null;
    const link = target.closest<HTMLAnchorElement>("a[href]") ?? row?.querySelector<HTMLAnchorElement>("a[href]");
    if (!link) return;
    const href = link.getAttribute("href") ?? "";
    const url = new URL(href.includes("#") ? href.slice(href.indexOf("#") + 1) : href, "http://digitify.local");
    const item = /^\/item\/(\d+)/.exec(url.pathname);
    const game = url.pathname === "/arcade" ? Number(url.searchParams.get("game")) : 0;
    if (item) void navigate({ to: "/bp", search: { screen: "item", id: Number(item[1]) } });
    else if (game) void navigate({ to: "/bp", search: { screen: "game", id: game } });
    else {
      // A row's other link (a reader's, say) goes where it goes.
      if (row) link.click();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div ref={box} className="bp-profile-part" data-bp-focus={inner ? undefined : ""} data-bp-view={inner ? undefined : ""} tabIndex={inner ? undefined : -1} onClickCapture={onClickCapture}>
      <div className="bp-profile-reused">{children}</div>
    </div>
  );
}

/** The regular app's dialogs (D-368), as a day of the calendar opens: open over Big Picture. */
const OPEN_DIALOG = '.dialog[role="dialog"][data-state="open"]';

/**
 * A dialog opened from a part (a day of the calendar, with what you did that day) used with the
 * controller too (D-368): the D-pad goes through its links and buttons, A uses one (as anywhere in
 * Big Picture), B closes it.
 */
function useDialogPad() {
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => setDialog([...document.querySelectorAll<HTMLElement>(OPEN_DIALOG)].filter((d) => !d.closest(".bp")).pop() ?? null);
    find();
    const observer = new MutationObserver(find);
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);
  usePad((action) => {
    if (!dialog) return;
    if (action === "up" || action === "down" || action === "left" || action === "right") {
      moveFocus(dialog, action, "a[href], button:not([disabled])");
      return true;
    }
    if (action === "back") {
      dialog.querySelector<HTMLElement>('[aria-label="Close"]')?.click();
      return true;
    }
  }, !!dialog);
}

/**
 * Your profile in Big Picture (D-149, D-184): everything the regular profile shows (D-365) — the
 * banner, your picture, name, status, achievements by your name, level and chips, then every part of
 * the page in the order, and only those, the regular profile is arranged to show, in its colour.
 * Its own parts in Big Picture's look (the big figures, the year so far, your library, most played,
 * completed, consoles and launchers, most listened, ratings, achievements), the others as they are
 * there, used as there (D-368). Each block can be selected, so the controller reaches all of it;
 * games, songs, ratings, categories and the regular parts' favourites and entries open with A.
 * Edited in the regular app.
 */
export function BpProfileScreen() {
  useDialogPad();
  const profile = useProfile();
  const summary = useProfileSummary();
  const extras = useProfileExtras();
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus });
  const allGames = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const navigate = useNavigate();
  const name = profile.data?.name || "My Digitify";
  const figures: [ReactNode, string, string][] = summary
    ? [
        [<LibraryBig size={26} key="l" />, summary.items.toLocaleString(), "In your library"],
        [<Gamepad2 size={26} key="g" />, summary.games.toLocaleString(), "Games in Arcade"],
        [<Clapperboard size={26} key="p" />, hours(summary.played), "Played in Arcade"],
        [<BadgeCheck size={26} key="c" />, summary.completed.length.toLocaleString(), "Games completed"],
        [<Trophy size={26} key="a" />, `${summary.reached.length} of ${summary.achievements.length}`, "Achievements"],
        [<Flame size={26} key="s" />, `${summary.bestStreak}`, summary.bestStreak === 1 ? "Best streak (day)" : "Best streak (days)"],
      ]
    : [];
  const yearTotal = summary ? summary.read + summary.watch + summary.listen + summary.play : 0;
  const activities: [string, number, ReactNode, string][] = summary
    ? [
        ["Read", summary.read, <BookOpen size={20} key="r" />, "#f2b33d"],
        ["Watched", summary.watch, <Clapperboard size={20} key="w" />, "#e5484d"],
        ["Listened", summary.listen, <Headphones size={20} key="l" />, "#30a46c"],
        ["Played", summary.play, <Gamepad2 size={20} key="p" />, "var(--accent-bright)"],
      ]
    : [];
  const most = Math.max(1, ...activities.map(([, s]) => s));
  const launchers = (status.data?.stores ?? []).filter((s) => s.found);
  const emulators = (status.data?.emulators ?? []).filter((e) => e.found && !e.ignored);
  const playable = (allGames.data ?? []).filter((g) => !g.missing);
  const consoles = [...new Set(playable.filter((g) => g.platform !== "pc").map((g) => g.platform))];
  const ratings = extras.data?.ratings ?? [];
  const tracks = extras.data?.topTracks ?? [];
  const openGame = (id: number) => void navigate({ to: "/bp", search: { screen: "game", id } });
  const openItem = (id: number) => void navigate({ to: "/bp", search: { screen: "item", id } });
  const theme = useProfileTheme(profile.data);
  const shelf = (title: string, games: ArcadeGame[], detail: (game: ArcadeGame) => string) =>
    games.length === 0 ? null : (
      <section className="bp-row">
        <h2>{title}</h2>
        <div className="bp-profile-shelf">
          {games.map((game) => (
            <button key={game.id} type="button" className="bp-tile" data-bp-focus style={{ width: Math.round(240 * gameAspect(game)) }} onClick={() => openGame(game.id)}>
              <span className="bp-tile-art arcade-bp-art" style={{ width: Math.round(240 * gameAspect(game)), height: 240 }}>
                <GameCover game={game} size="cover" />
              </span>
              <span className="bp-tile-title">
                <Marquee hover text={game.title} />
              </span>
              <span className="bp-tile-sub">{detail(game)}</span>
            </button>
          ))}
        </div>
      </section>
    );
  // Every part of the page, in the order and the way the regular profile is arranged (D-354, D-365).
  const parts: Record<ProfileSectionKey, ReactNode> | null =
    summary && profile.data
      ? {
          showcase: <Shown><ShowcaseSection profile={profile.data} /></Shown>,
          glance: (
            <div className="bp-profile-figures">
              {figures.map(([icon, value, label], index) => (
                <div key={label} className="bp-profile-figure" data-bp-focus data-bp-view tabIndex={-1} data-bp-autofocus={index === 0 || undefined}>
                  {icon}
                  <strong>{value}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>          ),
          activity: <Shown><ActivitySection /></Shown>,
          streaks: <Shown><StreaksSection /></Shown>,
          year: (
            <section className="bp-profile-panel" data-bp-focus data-bp-view tabIndex={-1}>
              <h2>{summary.year} so far</h2>
              <p className="bp-profile-note">
                {yearTotal > 0 ? `${hours(yearTotal)} with your library this year, and ${summary.finishedYear.toLocaleString()} finished.` : "Your time with the library this year shows here."}
              </p>
              <ul className="bp-profile-bars">
                {activities.map(([label, seconds, icon, color]) => (
                  <li key={label}>
                    <span className="bp-profile-bar-label">
                      {icon} {label}
                    </span>
                    <span className="bp-profile-bar-track">
                      <span style={{ width: `${(seconds / most) * 100}%`, background: color }} />
                    </span>
                    <span className="bp-profile-bar-value">{hours(seconds)}</span>
                  </li>
                ))}
              </ul>
            </section>          ),
          goals: <Shown><GoalsSection profile={profile.data} /></Shown>,
          library: (
            <section className="bp-profile-panel">
              <h2>Your library</h2>
              {summary.categories.length === 0 ? (
                <p className="bp-profile-note" data-bp-focus data-bp-view tabIndex={-1}>
                  Nothing in your library yet.
                </p>
              ) : (
                <div className="bp-profile-categories">
                  {summary.categories.map(({ category, count }) => (
                    <button key={category.key} type="button" className="bp-button" data-bp-focus onClick={() => void navigate({ to: "/bp", search: { screen: "library", scope: category.key } })}>
                      <CategoryIcon icon={category.icon} size={22} />
                      <strong>{count.toLocaleString()}</strong> {category.name}
                    </button>
                  ))}
                </div>
              )}
              {summary.topArtists.length > 0 && (
                <>
                  <h3>Most played artists this year</h3>
                  <p className="bp-profile-note">{summary.topArtists.map((a) => a.name).join(" · ")}</p>
                </>
              )}
            </section>          ),
          backlog: <Shown><BacklogSection /></Shown>,
          mostPlayed: shelf("Most played", summary.topGames, (g) => hours(g.playSeconds)),
          completed: shelf("Completed", summary.completed.slice(0, 10), (g) => new Date(g.completedAt!).toLocaleDateString(undefined, { dateStyle: "medium" })),
          insights: <Shown><InsightsSection /></Shown>,
          timeline: <Shown><TimelineSection /></Shown>,
          achievements: (
            <section className="bp-row">
              <h2>Achievements</h2>
              <div className="bp-profile-panel" data-bp-focus data-bp-view tabIndex={-1}>
                <span className="profile-achievement-meter" role="progressbar" aria-valuenow={summary.reached.length} aria-valuemin={0} aria-valuemax={summary.achievements.length} aria-label="Achievements reached">
                  <span style={{ width: `${(summary.reached.length / Math.max(1, summary.achievements.length)) * 100}%` }} />
                </span>
                {summary.reached.length === 0 ? (
                  <p className="bp-profile-note">They come by themselves as you read, watch, listen and play.</p>
                ) : (
                  <div className="bp-profile-medals">
                    {summary.reached.slice(0, 12).map((a) => (
                      <div key={a.key} className="bp-profile-medal">
                        <span className="achievement-medal" aria-hidden>
                          <Award size={24} />
                        </span>
                        <span>
                          <strong>{a.title}</strong>
                          <small>{new Date(a.unlockedAt!).toLocaleDateString(undefined, { dateStyle: "medium" })}</small>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" className="bp-button bp-profile-more" data-bp-focus onClick={() => void navigate({ to: "/bp", search: { screen: "achievements" } })}>
                <Trophy size={22} /> See all achievements
              </button>
            </section>          ),
          listened: (
            <section className="bp-profile-panel">
              <h2>Most listened</h2>
              {tracks.length === 0 ? (
                <p className="bp-profile-note" data-bp-focus data-bp-view tabIndex={-1}>
                  Play some music and your favourite songs show here.
                </p>
              ) : (
                <ol className="bp-profile-tracks">
                  {tracks.map((t, i) => (
                    <li key={t.id}>
                      <button type="button" className="bp-profile-entry" data-bp-focus onClick={() => openItem(t.id)}>
                        <span className="bp-profile-rank">{i + 1}</span>
                        <span className="bp-profile-entry-art">
                          <Cover item={{ title: t.title, coverKey: t.coverKey, coverView: t.coverView, handler: "audio" }} iconOnly />
                        </span>
                        <span className="bp-profile-entry-text">
                          <Marquee hover text={t.title} />
                          <span>{t.artist ?? ""}</span>
                        </span>
                        <span className="bp-profile-entry-end">{t.plays === 1 ? "1 play" : `${t.plays} plays`}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>          ),
          ratings: (
            <section className="bp-row">
              <h2>Your ratings</h2>
              {ratings.length === 0 ? (
                <p className="bp-profile-note bp-profile-panel" data-bp-focus data-bp-view tabIndex={-1}>
                  Give a book, film, song or game your stars from its page or panel, and it shows here.
                </p>
              ) : (
                <div className="bp-profile-ratings">
                  {ratings.map((r) => (
                    <button key={`${r.kind}-${r.id}`} type="button" className="bp-profile-entry" data-bp-focus onClick={() => (r.kind === "game" ? openGame(r.id) : openItem(r.id))}>
                      <span className="bp-profile-entry-art">
                        <Cover item={{ title: r.title, coverKey: r.coverKey, coverView: r.coverView, handler: r.kind === "game" ? "generic" : "book" }} iconOnly />
                      </span>
                      <span className="bp-profile-entry-text">
                        <Marquee hover text={r.title} />
                        <span>{r.kind === "game" ? (FILTER_LABELS[r.place as keyof typeof FILTER_LABELS] ?? r.place) : r.place}</span>
                      </span>
                      <span className="bp-profile-stars" aria-label={`${r.rating} of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star key={n} size={18} fill={n <= r.rating ? "currentColor" : "none"} aria-hidden />
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>          ),
          systems: (
            <section className="bp-profile-panel" data-bp-focus data-bp-view tabIndex={-1}>
              <h2>Consoles &amp; launchers</h2>
              {launchers.length + consoles.length + emulators.length === 0 ? (
                <p className="bp-profile-note">Arcade shows here the stores, emulators and consoles it finds.</p>
              ) : (
                <>
                  {launchers.length > 0 && <h3>Launchers</h3>}
                  <ul className="bp-profile-systems">
                    {launchers.map((s) => (
                      <li key={s.key}>
                        <LogoMark name={s.key} className="setup-logo" /> {s.name} <span>{s.games.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                  {consoles.length > 0 && <h3>Consoles</h3>}
                  <ul className="bp-profile-systems">
                    {consoles.map((c) => (
                      <li key={c}>
                        <LogoMark name={c} className="setup-logo" /> {FILTER_LABELS[c as keyof typeof FILTER_LABELS] ?? c}{" "}
                        <span>{playable.filter((g) => g.platform === c).length.toLocaleString()}</span>
                      </li>
                    ))}
                  </ul>
                  {emulators.length > 0 && <h3>Emulators</h3>}
                  <ul className="bp-profile-systems">
                    {emulators.map((e) => (
                      <li key={e.key}>{e.name}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>          ),
          rewind: null,
        }
      : null;
  // Rewind is for the regular app (D-369): its years, its stories and its card to share.
  const shown = arranged(profile.data?.sections)
    .filter((part) => part.shown && part.key !== "rewind")
    .map((part) => part.key as ProfileSectionKey);
  return (
    <div className={`bp-profile${theme ? " themed" : ""}`} style={theme}>
      <div className="bp-profile-banner" aria-hidden>
        <ProfileBanner profile={profile.data} />
      </div>
      <div className="bp-profile-head">
        <ProfileAvatar profile={profile.data} size={190} ring />
        <div className="bp-profile-identity">
          <h1>{name}</h1>
          {profile.data?.motto && <p>{profile.data.motto}</p>}
          {profile.data && <StatusLine profile={profile.data} />}
          {profile.data && summary && <BadgesRow profile={profile.data} achievements={summary.achievements} />}
          <div className="bp-profile-chips">
            {summary && sinceLabel(summary.since) && <span className="bp-profile-since">Collecting since {sinceLabel(summary.since)}</span>}
            {summary && summary.streak > 0 && (
              <span className="bp-profile-since">
                <Flame size={16} /> {summary.streak}-day streak
              </span>
            )}
            {summary && (
              <span className="bp-profile-since">
                <Award size={16} /> {summary.reached.length} of {summary.achievements.length} achievements
              </span>
            )}
          </div>
          {extras.data && (
            <div className="bp-profile-level">
              <LevelBar level={extras.data.level} />
            </div>
          )}
        </div>
      </div>
      {summary && profile.data ? (
        <div className="bp-profile-body">
          {rows(shown).map((row) => (
            <div key={row.join("+")} className={`bp-profile-row${row.length > 1 ? " shared" : ""}`} style={{ ["--cols" as string]: row.map((key) => `minmax(0, ${sectionWidth(key)}fr)`).join(" ") } as CSSProperties}>
              {row.map((key) => (
                <Fragment key={key}>{parts![key]}</Fragment>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
