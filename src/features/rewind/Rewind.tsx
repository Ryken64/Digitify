import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { BookOpen, Clapperboard, Copy, Download, Gamepad2, Headphones, Image, Volume2, VolumeX, Pause, Play, RotateCcw, Rewind as RewindIcon, X } from "lucide-react";
import { api, errorText, rewindCoverUrl, type Rewind, type RewindEntry } from "../../lib/api";
import { plural } from "../../lib/format";
import { Marquee } from "../../components/Marquee";
import { motionAllowed } from "../reader/chrome";
import { usePad } from "../../lib/gamepad";
import { FILTER_LABELS, gameAspect } from "../arcade/shared";
import { framedStyle } from "../../components/common";
import { useCoverShape } from "../../lib/preferences";
import { useProfile } from "../profile/data";
import { useAmbient, useAmbientScene } from "../../lib/ambient/AmbientProvider";
import { useMusic } from "../../lib/music/MusicProvider";

/**
 * The Rewind's own music while it's open (D-355): its theme, or what Settings › Sound chooses. A
 * song of the library playing is paused for it, and goes on again when the Rewind closes.
 */
function useRewindMusic() {
  const ambient = useAmbient();
  const player = useMusic();
  const own = ambient.music.rewindMusic.source !== "off" && ambient.music.enabled;
  useAmbientScene("rewind");
  const paused = useRef<{ toggle: () => void } | null>(null);
  const playerRef = useRef(player);
  playerRef.current = player;
  useEffect(() => {
    const p = playerRef.current;
    if (!own || p.paused || p.idle) return;
    p.pause();
    paused.current = { toggle: () => playerRef.current.toggle() };
    return () => {
      const was = paused.current;
      paused.current = null;
      if (was && playerRef.current.paused) was.toggle();
    };
  }, [own]);
  return {
    own,
    muted: ambient.music.muted || ambient.music.volume === 0,
    toggleMute: () => ambient.updateMusic({ muted: !ambient.music.muted, ...(ambient.music.volume === 0 ? { volume: 70 } : {}) }),
  };
}

/**
 * Digitify Rewind (D-355): a year with the library and Arcade, told as a story of full-screen
 * slides that move on by themselves (or with a click, the arrows or the controller's buttons), and a
 * card at the end to keep as a picture. Slides with nothing to tell are left out.
 */

const SLIDE_MS = 7000;

const hoursOf = (seconds: number) => Math.round(seconds / 3600);
/** A year's total as a big number and its unit: hours, or minutes under two hours. */
const bigTime = (seconds: number): [number, string] => (seconds >= 7200 ? [hoursOf(seconds), "hours"] : [Math.max(1, Math.round(seconds / 60)), seconds >= 60 && seconds < 90 ? "minute" : "minutes"]);
const totalOf = (r: Rewind) => r.read + (r.pictures ?? 0) + r.watch + r.listen + r.play;
const timeText = (seconds: number) => (seconds >= 3600 ? `${hoursOf(seconds).toLocaleString()} h` : `${Math.max(1, Math.round(seconds / 60))} min`);
const monthName = (m: number, style: "long" | "short" = "long") => new Date(2000, m, 1).toLocaleDateString(undefined, { month: style });
const dayText = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" });
const weekdayName = (d: number) => new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: "long" });
const hourText = (h: number) => new Date(2023, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });

/** Who the year says you are, by where most of its time went. */
export function personality(r: Rewind): { name: string; line: string } {
  const total = Math.max(1, r.read + r.watch + r.listen + r.play);
  const shares: [string, number][] = [
    ["read", r.read / total],
    ["watch", r.watch / total],
    ["listen", r.listen / total],
    ["play", r.play / total],
  ];
  const [top, share] = shares.sort((a, b) => b[1] - a[1])[0];
  if (share < 0.45) return { name: "The All-Rounder", line: "A bit of everything: pages, screens, songs and games, all in their turn." };
  return {
    read: { name: "The Bookworm", line: "Pages before anything else. Your year was written in chapters." },
    watch: { name: "The Cinephile", line: "Lights down, screen on: your year came in scenes and episodes." },
    listen: { name: "The Audiophile", line: "Your year had a soundtrack, and you knew every song." },
    play: { name: "The Player", line: "Controller in hand: your year was played, level by level." },
  }[top]!;
}

/** A number counting up to its value while its slide shows (at once without motion). */
function Count({ to, active }: { to: number; active: boolean }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) return setValue(0);
    if (!motionAllowed()) return setValue(to);
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1400);
      setValue(Math.round(to * (1 - Math.pow(1 - t, 4))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, active]);
  return <>{value.toLocaleString()}</>;
}

/** Each entry's box, as the library shows its cover: a game's by its console or store, an item's
 *  by its category and the shape chosen for it, a photo's by its own proportions. */
export function useEntryAspect(): (entry: RewindEntry) => number {
  const shapeOf = useCoverShape();
  return (e) => {
    if (e.kind === "game" && e.platform) return gameAspect({ platform: e.platform, store: e.store ?? null });
    if (e.kind === "item" && e.handler) return shapeOf({ handler: e.handler, category: e.category, coverShape: e.shape, aspect: e.aspect }).aspect;
    return 1;
  };
}

/** The picture's shape, once drawn, for a game's cover of another shape than its box. */
const shapes = new Map<string, number>();

/**
 * An entry's cover in its own box (D-355), framed as it was adjusted (zoomed, moved, or whole
 * over its own picture blurred); a game's cover of another shape than its box whole over a blur of
 * itself, as Arcade shows it. Its height comes from the place it's in (`--h`), its width from its shape.
 */
function Art({ year, entry, className = "", style }: { year: number; entry: RewindEntry; className?: string; style?: CSSProperties }) {
  const aspectOf = useEntryAspect();
  const aspect = aspectOf(entry);
  const [shape, setShape] = useState<number | null>(() => (entry.cover ? (shapes.get(entry.cover) ?? null) : null));
  const box: CSSProperties = { aspectRatio: String(aspect), ...style };
  if (!entry.cover) {
    return (
      <span className={`rewind-art rewind-art-none ${className}`} style={box} aria-hidden>
        {entry.title.slice(0, 1)}
      </span>
    );
  }
  const src = rewindCoverUrl(year, entry.cover);
  const view = entry.view;
  const measure = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = event.currentTarget;
    if (w > 0 && h > 0 && entry.cover) {
      shapes.set(entry.cover, w / h);
      setShape(w / h);
    }
  };
  const whole = !view && entry.kind === "game" && entry.store !== "epic" && entry.store !== "heroic" && shape != null && Math.abs(shape / aspect - 1) > 0.06;
  return (
    <span className={`rewind-art ${className}`} style={box} aria-hidden>
      {(view?.fit === "fit" || whole) && <img className="rewind-art-back" src={src} alt="" draggable={false} />}
      <img src={src} alt="" draggable={false} onLoad={measure} style={view ? framedStyle(view) : whole ? { objectFit: "contain" } : undefined} />
    </span>
  );
}

/** Covers of the year drifting slowly behind the slides. */
function CoverDrift({ r, index }: { r: Rewind; index: number }) {
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...r.topGames, ...r.topReads, ...r.topWatches, ...r.topTracks, ...r.finishedList, ...r.completed].filter((e) => e.cover && !seen.has(e.cover) && seen.add(e.cover)).slice(0, 12);
  }, [r]);
  if (!all.length) return null;
  // Around the edges, away from the middle where the slide speaks.
  const spots = [[4, 12], [84, 16], [8, 64], [88, 58], [22, 84], [70, 86], [2, 38], [92, 36], [40, 90], [60, 10], [28, 8], [76, 72]];
  return (
    <div className="rewind-drift" aria-hidden style={{ ["--turn" as string]: index }}>
      {all.map((e, i) => (
        <Art key={e.cover} year={r.year} entry={e} className="rewind-drift-art" style={{ left: `${spots[i][0]}%`, top: `${spots[i][1]}%`, ["--i" as string]: i } as CSSProperties} />
      ))}
    </div>
  );
}

/** A burst of paper for the end of the story. */
function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.9,
        duration: 2.4 + Math.random() * 1.8,
        spin: (Math.random() < 0.5 ? -1 : 1) * (240 + Math.random() * 480),
        drift: (Math.random() - 0.5) * 30,
        color: ["#ffd66b", "#ff6f91", "#45b9ef", "#7cf0a8", "#b48cff", "#ffffff"][i % 6],
        wide: Math.random() < 0.5,
      })),
    [],
  );
  if (!motionAllowed()) return null;
  return (
    <div className="rewind-confetti" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{ left: `${p.left}%`, background: p.color, width: p.wide ? 12 : 7, height: p.wide ? 7 : 12, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, ["--spin" as string]: `${p.spin}deg`, ["--drift" as string]: `${p.drift}vw` } as CSSProperties}
        />
      ))}
    </div>
  );
}

/** A top-five list: the first big with its cover, the others in a column. */
function Ranked({ year, list, value, eyebrow }: { year: number; list: RewindEntry[]; value: (e: RewindEntry) => string; eyebrow: string }) {
  const [first, ...rest] = list;
  return (
    <div className="rewind-ranked">
      <div className="rewind-first">
        <span className="rewind-first-art rewind-flip" style={{ ["--d" as string]: 1 }}>
          <Art year={year} entry={first} className="big" />
        </span>
        <div className="rewind-rise" style={{ ["--d" as string]: 2 }}>
          <span className="rewind-eyebrow">{eyebrow}</span>
          <strong className={`rewind-first-title${first.title.length > 60 ? " longer" : first.title.length > 28 ? " long" : ""}`}>{first.title}</strong>
          <span className="rewind-first-value">
            {first.place ? `${first.place} · ` : ""}
            {value(first)}
          </span>
        </div>
      </div>
      {rest.length > 0 && (
        <ol className="rewind-rest" start={2}>
          {rest.map((e, i) => (
            <li key={`${e.title}-${i}`} className="rewind-slide-in" style={{ ["--d" as string]: i + 3 }}>
              <span className="rewind-rank">{i + 2}</span>
              <Art year={year} entry={e} />
              <Marquee className="rewind-rest-title" text={e.title} />
              <span className="rewind-rest-value">{value(e)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

interface Slide {
  key: string;
  tone: string;
  body: (active: boolean) => ReactNode;
}

function slidesOf(r: Rewind, name: string): Slide[] {
  const total = totalOf(r);
  const [big, unit] = bigTime(total);
  const kinds: [string, number, typeof BookOpen][] = [
    ["Reading", r.read, BookOpen],
    ["Watching", r.watch, Clapperboard],
    ["Listening", r.listen, Headphones],
    ["Playing", r.play, Gamepad2],
    ...(r.pictures > 0 ? [["Pictures", r.pictures, Image] as [string, number, typeof BookOpen]] : []),
  ];
  const most = Math.max(1, ...kinds.map((k) => k[1]));
  const bestMonth = r.months.indexOf(Math.max(...r.months));
  const bestWeekday = r.weekdays.indexOf(Math.max(...r.weekdays));
  const monthsMost = Math.max(1, ...r.months);
  const who = personality(r);
  const slides: (Slide | false)[] = [
    {
      key: "intro",
      tone: "intro",
      body: () => (
        <div className="rewind-center">
          <span className="rewind-logo rewind-pop">
            <span className="rewind-ring" aria-hidden />
            <span className="rewind-ring two" aria-hidden />
            <span className="rewind-tape">
              <RewindIcon size={44} />
            </span>
          </span>
          <span className="rewind-eyebrow rewind-rise" style={{ ["--d" as string]: 1 }}>
            Digitify Rewind
          </span>
          <h1 className="rewind-huge rewind-digits" aria-label={String(r.year)}>
            {String(r.year)
              .split("")
              .map((digit, i) => (
                <span key={i} className="rewind-drop" style={{ ["--d" as string]: i * 0.7 + 2 }} aria-hidden>
                  {digit}
                </span>
              ))}
          </h1>
          <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 3 }}>
            {name ? `${name}, here's` : "Here's"} your year with your library and Arcade.
          </p>
        </div>
      ),
    },
    total > 0 && {
      key: "total",
      tone: "blue",
      body: (active) => (
        <div className="rewind-center">
          <span className="rewind-eyebrow rewind-rise">You spent</span>
          <h1 className="rewind-huge rewind-rise rewind-glow" style={{ ["--d" as string]: 1 }}>
            <Count to={big} active={active} />
            <small> {unit}</small>
          </h1>
          <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 2 }}>
            reading, watching, listening and playing, over <b>{plural(r.daysActive, "day")}</b>.
          </p>
          {r.firstDay && (
            <p className="rewind-note rewind-rise" style={{ ["--d" as string]: 3 }}>
              It began on {dayText(r.firstDay)}.
            </p>
          )}
        </div>
      ),
    },
    total > 0 && {
      key: "split",
      tone: "violet",
      body: () => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">Where the time went</span>
          <ul className="rewind-split">
            {kinds.map(([label, seconds, Icon], i) => (
              <li key={label} className="rewind-rise" style={{ ["--d" as string]: i + 1 }}>
                <span className="rewind-split-label">
                  <Icon size={20} aria-hidden /> {label}
                </span>
                <span className="rewind-split-track">
                  <span className="rewind-grow" style={{ ["--w" as string]: `${(seconds / most) * 100}%`, ["--d" as string]: i + 2 } as CSSProperties} />
                </span>
                <b>{seconds > 0 ? timeText(seconds) : "—"}</b>
              </li>
            ))}
          </ul>
        </div>
      ),
    },
    r.topGames.length > 0 && {
      key: "games",
      tone: "teal",
      body: () => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">Your games of the year</span>
          <Ranked year={r.year} list={r.topGames.map((g) => ({ ...g, place: g.place ? (FILTER_LABELS[g.place as keyof typeof FILTER_LABELS] ?? null) : null }))} value={(e) => timeText(e.count)} eyebrow="Game of the year" />
          <p className="rewind-note rewind-rise" style={{ ["--d" as string]: 7 }}>
            {plural(r.gamesPlayed, "game")} played{r.newGames > 0 ? `, ${r.newGames.toLocaleString()} of them for the first time` : ""}.
          </p>
        </div>
      ),
    },
    r.topReads.length > 0 && {
      key: "reads",
      tone: "amber",
      body: () => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">What you read most</span>
          <Ranked year={r.year} list={r.topReads} value={(e) => timeText(e.count)} eyebrow="Most read" />
        </div>
      ),
    },
    r.topWatches.length > 0 && {
      key: "watches",
      tone: "red",
      body: () => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">What you watched most</span>
          <Ranked year={r.year} list={r.topWatches} value={(e) => timeText(e.count)} eyebrow="Most watched" />
        </div>
      ),
    },
    (r.topTracks.length > 0 || r.topArtists.length > 0) && {
      key: "music",
      tone: "green",
      body: (active) => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">Your year in music</span>
          <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 1 }}>
            <b>
              <Count to={r.tracksPlayed} active={active} />
            </b>{" "}
            songs played{r.artists > 0 ? `, by ${plural(r.artists, "artist")}` : ""}.
          </p>
          {r.topArtists[0] && (
            <p className="rewind-artist rewind-pop" style={{ ["--d" as string]: 2 }}>
              <span className="rewind-eyebrow">Your artist of the year</span>
              <strong>{r.topArtists[0].title}</strong>
              <span>{plural(r.topArtists[0].count, "play")}</span>
            </p>
          )}
          {r.topTracks.length > 0 && (
            <ol className="rewind-rest">
              {r.topTracks.map((t, i) => (
                <li key={`${t.title}-${i}`} className="rewind-rise" style={{ ["--d" as string]: i + 3 }}>
                  <span className="rewind-rank">{i + 1}</span>
                  <Art year={r.year} entry={t} />
                  <span className="rewind-rest-title">
                    <Marquee text={t.title} />
                    {t.place && <Marquee className="rewind-rest-place" text={t.place} />}
                  </span>
                  <span className="rewind-rest-value">{plural(t.count, "play")}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      ),
    },
    total > 0 && {
      key: "rhythm",
      tone: "indigo",
      body: () => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">Your rhythm</span>
          <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 1 }}>
            <b>{monthName(bestMonth)}</b> was your busiest month{r.weekdays.some((w) => w > 0) ? <>, and <b>{weekdayName(bestWeekday)}s</b> your favourite day</> : ""}.
          </p>
          <div className="rewind-months" aria-label={`Time per month: ${r.months.map((m, i) => `${monthName(i)} ${timeText(m)}`).join(", ")}`} role="img">
            {r.months.map((m, i) => (
              <span key={i} className={i === bestMonth ? "top" : undefined}>
                <span className="rewind-month-bar rewind-grow-up" style={{ ["--h" as string]: `${Math.max(m > 0 ? 3 : 0, (m / monthsMost) * 100)}%`, ["--d" as string]: i * 0.4 + 2 } as CSSProperties} />
                <small>{monthName(i, "short").slice(0, 3)}</small>
              </span>
            ))}
          </div>
          {r.peakHour != null && (
            <p className="rewind-note rewind-rise" style={{ ["--d" as string]: 8 }}>
              Most of it around {hourText(r.peakHour)}.
            </p>
          )}
        </div>
      ),
    },
    (r.streak > 1 || !!r.bestDay) && {
      key: "streak",
      tone: "orange",
      body: (active) => (
        <div className="rewind-center">
          {r.streak > 1 && (
            <>
              <span className="rewind-eyebrow rewind-rise">Your longest streak</span>
              <h1 className="rewind-huge rewind-rise rewind-glow" style={{ ["--d" as string]: 1 }}>
                <Count to={r.streak} active={active} />
                <small> days in a row</small>
              </h1>
              {r.streakStart && r.streakEnd && (
                <p className="rewind-note rewind-rise" style={{ ["--d" as string]: 2 }}>
                  {dayText(r.streakStart)} to {dayText(r.streakEnd)}
                </p>
              )}
            </>
          )}
          {r.bestDay && (
            <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 3 }}>
              Your biggest day: <b>{dayText(r.bestDay)}</b>, with {timeText(r.bestDaySeconds)}.
            </p>
          )}
        </div>
      ),
    },
    (r.finished > 0 || r.completed.length > 0) && {
      key: "finished",
      tone: "gold",
      body: (active) => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">Done and dusted</span>
          <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 1 }}>
            {r.finished > 0 && (
              <>
                <b>
                  <Count to={r.finished} active={active} />
                </b>{" "}
                {r.finished === 1 ? "thing" : "things"} finished
              </>
            )}
            {r.finished > 0 && r.completed.length > 0 && " and "}
            {r.completed.length > 0 && (
              <>
                <b>{r.completed.length.toLocaleString()}</b> {r.completed.length === 1 ? "game" : "games"} completed
              </>
            )}
            .
          </p>
          <div className="rewind-wall">
            {[...r.finishedList, ...r.completed].slice(0, 12).map((e, i) => (
              <span key={`${e.title}-${i}`} className="rewind-wall-item rewind-pop" style={{ ["--d" as string]: i * 0.5 + 2, ["--r" as string]: `${((i * 37) % 9) - 4}deg` } as CSSProperties} title={e.title}>
                <Art year={r.year} entry={e} />
              </span>
            ))}
          </div>
        </div>
      ),
    },
    r.added > 0 && {
      key: "added",
      tone: "pink",
      body: (active) => (
        <div className="rewind-center">
          <span className="rewind-eyebrow rewind-rise">Your collection grew by</span>
          <h1 className="rewind-huge rewind-rise rewind-glow" style={{ ["--d" as string]: 1 }}>
            <Count to={r.added} active={active} />
          </h1>
          <ul className="rewind-chips">
            {r.addedByCategory.slice(0, 6).map((c, i) => (
              <li key={c.title} className="rewind-pop" style={{ ["--d" as string]: i + 2 }}>
                {c.count.toLocaleString()} {c.title}
              </li>
            ))}
          </ul>
        </div>
      ),
    },
    r.achievements.length > 0 && {
      key: "achievements",
      tone: "gold",
      body: () => (
        <div className="rewind-stack">
          <span className="rewind-eyebrow rewind-rise">Achievements reached</span>
          <ul className="rewind-chips medals">
            {r.achievements.slice(0, 12).map((a, i) => (
              <li key={a} className="rewind-pop" style={{ ["--d" as string]: i * 0.6 + 1 }}>
                {a}
              </li>
            ))}
          </ul>
          {r.achievements.length > 12 && <p className="rewind-note">and {r.achievements.length - 12} more.</p>}
        </div>
      ),
    },
    r.previous != null && total > 0 && {
      key: "compare",
      tone: "blue",
      body: () => {
        const change = Math.round(((total - r.previous!) / r.previous!) * 100);
        return (
          <div className="rewind-center">
            <span className="rewind-eyebrow rewind-rise">Compared with {r.year - 1}</span>
            <h1 className="rewind-huge rewind-rise rewind-glow" style={{ ["--d" as string]: 1 }}>
              {change >= 0 ? "+" : ""}
              {change.toLocaleString()}%
            </h1>
            <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 2 }}>
              {timeText(total)} this year, {timeText(r.previous!)} the year before.
            </p>
          </div>
        );
      },
    },
    total > 0 && {
      key: "you",
      tone: "intro",
      body: () => (
        <div className="rewind-center">
          <span className="rewind-eyebrow rewind-rise">In {r.year} you were</span>
          <h1 className="rewind-big rewind-pop" style={{ ["--d" as string]: 1 }}>
            {who.name}
          </h1>
          <p className="rewind-lead rewind-rise" style={{ ["--d" as string]: 2 }}>
            {who.line}
          </p>
        </div>
      ),
    },
  ];
  return slides.filter((s): s is Slide => !!s);
}

// ---------------------------------------------------------------------------------------------
// The card at the end, and as a picture

/** The year's best covers for the card: the top game, read, watch and song first, then the rest. */
function cardCovers(r: Rewind): RewindEntry[] {
  const seen = new Set<string>();
  const firsts = [r.topGames[0], r.topReads[0], r.topWatches[0], r.topTracks[0]];
  const rest = [...r.topGames.slice(1), ...r.topReads.slice(1), ...r.topWatches.slice(1), ...r.finishedList, ...r.completed, ...r.topTracks.slice(1)];
  return [...firsts, ...rest].filter((e): e is RewindEntry => !!e?.cover && !seen.has(e.cover) && !!seen.add(e.cover)).slice(0, 5);
}

/** The card's highlights: what kind, the winner, and its cover if it has one. */
function cardFacts(r: Rewind): { label: string; entry: RewindEntry }[] {
  return [
    { label: "Game of the year", entry: r.topGames[0] },
    { label: "Most read", entry: r.topReads[0] },
    { label: "Most watched", entry: r.topWatches[0] },
    { label: "Artist of the year", entry: r.topArtists[0] ? { ...r.topArtists[0], cover: r.topTracks.find((t) => t.place === r.topArtists[0].title)?.cover ?? null, kind: "item", handler: "audio" } : undefined },
  ].filter((f): f is { label: string; entry: RewindEntry } => !!f.entry);
}

/** Scales its content down to fit the room it has, never up. */
function useFit<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    const room = el?.closest<HTMLElement>(".rewind-slide");
    if (!el || !room) return;
    const fit = () => {
      const style = getComputedStyle(room);
      const width = room.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const height = room.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      setScale(Math.min(1, width / el.offsetWidth, height / el.offsetHeight));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(room);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, scale };
}

function SummaryCard({ r, name }: { r: Rewind; name: string }) {
  const [big, unit] = bigTime(totalOf(r));
  const who = personality(r);
  const covers = cardCovers(r);
  const facts = cardFacts(r);
  const { ref, scale } = useFit<HTMLDivElement>();
  const middle = (covers.length - 1) / 2;
  return (
    <div ref={ref} className="rewind-card-fit" style={{ transform: scale < 1 ? `scale(${scale})` : undefined }}>
      <div className="rewind-card rewind-pop">
        <span className="rewind-card-shine" aria-hidden />
        <div className="rewind-card-head">
          <span className="rewind-card-logo" aria-hidden>
            <RewindIcon size={18} />
          </span>
          <span className="rewind-card-title">
            <span className="rewind-eyebrow">Digitify Rewind</span>
            {name && <strong className="rewind-card-name">{name}</strong>}
          </span>
          <span className="rewind-card-year">{r.year}</span>
        </div>
        {covers.length > 0 && (
          <div className="rewind-card-covers" aria-hidden>
            {covers.map((e, i) => (
              <span key={e.cover} className="rewind-card-cover" style={{ ["--r" as string]: `${(i - middle) * 5}deg`, ["--y" as string]: `${Math.abs(i - middle) * 6}px`, ["--d" as string]: i + 2, zIndex: 10 - Math.round(Math.abs(i - middle)) } as CSSProperties}>
                <Art year={r.year} entry={e} />
              </span>
            ))}
          </div>
        )}
        <div className="rewind-card-total">
          <b>{big.toLocaleString()}</b>
          <span>{unit} with my library and Arcade</span>
        </div>
        <div className="rewind-card-figures">
          {(
            [
              [r.daysActive, r.daysActive === 1 ? "day active" : "days active"],
              [r.finished, "finished"],
              [r.streak, "day streak"],
              [r.added, "added"],
            ] as [number, string][]
          ).map(([value, label]) => (
            <span key={label}>
              <b>{value.toLocaleString()}</b>
              <small>{label}</small>
            </span>
          ))}
        </div>
        {facts.length > 0 && (
          <ul className="rewind-card-facts">
            {facts.map(({ label, entry }) => (
              <li key={label}>
                <Art year={r.year} entry={entry} />
                <span>
                  <small>{label}</small>
                  <Marquee className="rewind-card-fact-title" text={entry.title} />
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="rewind-card-foot">
          <span className="rewind-card-who">{who.name}</span>
          <span className="rewind-card-made">Made with Digitify</span>
        </div>
      </div>
    </div>
  );
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Draws a cover in its box as the page shows it: framed as adjusted, or whole over its own blur. */
function drawArt(c: CanvasRenderingContext2D, img: HTMLImageElement, e: RewindEntry, aspect: number, x: number, y: number, w: number, h: number) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const coverAt = (bx: number, by: number, bw: number, bh: number, px = 50, py = 50) => {
    const s = Math.max(bw / iw, bh / ih);
    const dw = iw * s;
    const dh = ih * s;
    c.drawImage(img, bx + ((bw - dw) * px) / 100, by + ((bh - dh) * py) / 100, dw, dh);
  };
  const containAt = (px = 50, py = 50) => {
    const s = Math.min(w / iw, h / ih);
    const dw = iw * s;
    const dh = ih * s;
    c.drawImage(img, x + ((w - dw) * px) / 100, y + ((h - dh) * py) / 100, dw, dh);
  };
  const blurred = () => {
    c.save();
    c.filter = "blur(14px) saturate(1.15) brightness(0.62)";
    coverAt(x - w * 0.1, y - h * 0.1, w * 1.2, h * 1.2);
    c.restore();
  };
  const v = e.view;
  if (v) {
    if (v.fit === "fit") blurred();
    // Zoomed around its middle, as CSS's scale() with that transform-origin does.
    const ox = x + (w * v.x) / 100;
    const oy = y + (h * v.y) / 100;
    c.save();
    c.translate(ox, oy);
    c.scale(v.zoom, v.zoom);
    c.translate(-ox, -oy);
    if (v.fit === "fit") containAt(v.x, v.y);
    else coverAt(x, y, w, h, v.x, v.y);
    c.restore();
    return;
  }
  const whole = e.kind === "game" && e.store !== "epic" && e.store !== "heroic" && Math.abs(iw / ih / aspect - 1) > 0.06;
  if (whole) {
    blurred();
    containAt();
  } else coverAt(x, y, w, h);
}

/** The card as a 1080 × 1350 picture, drawn on this computer: as the screen shows it. */
async function drawCard(r: Rewind, name: string, aspectOf: (e: RewindEntry) => number): Promise<Blob> {
  const [W, H] = [1080, 1350];
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  await document.fonts.ready;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const covers = cardCovers(r);
  const facts = cardFacts(r);
  const [coverImgs, factImgs] = await Promise.all([
    Promise.all(covers.map((e) => loadImage(rewindCoverUrl(r.year, e.cover!)))),
    Promise.all(facts.map(({ entry }) => (entry.cover ? loadImage(rewindCoverUrl(r.year, entry.cover)) : Promise.resolve(null)))),
  ]);

  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#14204a");
  bg.addColorStop(0.5, "#4a2378");
  bg.addColorStop(1, "#b0305f");
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  for (const [x, y, rad, color] of [
    [900, 160, 380, "rgba(69,185,239,0.32)"],
    [120, 1250, 420, "rgba(255,170,60,0.24)"],
    [540, 520, 360, "rgba(255,111,145,0.18)"],
  ] as const) {
    const glow = c.createRadialGradient(x, y, 0, x, y, rad);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, W, H);
  }
  /** Text that never goes past its room: shortened with an ellipsis. */
  const text = (t: string, x: number, y: number, size: number, weight = 800, color = "#fff", align: CanvasTextAlign = "left", most = W - 160) => {
    c.font = `${weight} ${size}px ${font}`;
    c.fillStyle = color;
    c.textAlign = align;
    let s = t;
    if (c.measureText(s).width > most) {
      while (s.length > 1 && c.measureText(s + "…").width > most) s = s.slice(0, -1);
      s = s.trimEnd() + "…";
    }
    c.fillText(s, x, y);
    return c.measureText(s).width;
  };
  const box = (x: number, y: number, w: number, h: number, r2: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r2);
    c.fill();
  };

  // Head: the name and the year, the name never reaching the year.
  c.font = `900 150px ${font}`;
  const yearWidth = c.measureText(String(r.year)).width;
  const year = c.createLinearGradient(W - 70 - yearWidth, 80, W - 70, 200);
  year.addColorStop(0, "#ffffff");
  year.addColorStop(1, "#ffd66b");
  c.textAlign = "right";
  c.fillStyle = year;
  c.fillText(String(r.year), W - 70, 196);
  const headRoom = W - 70 - yearWidth - 40 - 80;
  text("DIGITIFY REWIND", 80, 118, 30, 900, "rgba(255,255,255,0.78)", "left", headRoom);
  if (name) text(name, 80, 182, 58, 900, "#fff", "left", headRoom);

  // What goes under the head, spread over the room it has: bigger covers with fewer highlights.
  const factRows = Math.ceil(facts.length / 2);
  const fw = (W - 160 - 24) / 2;
  const factArt = (e: RewindEntry) => Math.min(84 * aspectOf(e), 150);
  /** A name in lines of a room's width, words kept whole when they fit, at most `most` lines. */
  const lines = (t: string, size: number, room: number, most: number) => {
    c.font = `900 ${size}px ${font}`;
    const out: string[] = [];
    let line = "";
    for (const word of t.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (c.measureText(next).width <= room) line = next;
      else {
        if (line) out.push(line);
        line = word;
        // A word longer than the room is broken where it reaches the edge.
        while (c.measureText(line).width > room) {
          let cut = line.length - 1;
          while (cut > 1 && c.measureText(line.slice(0, cut)).width > room) cut--;
          out.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
    }
    if (line) out.push(line);
    if (out.length > most) {
      let last = out[most - 1];
      while (last.length > 1 && c.measureText(last + "…").width > room) last = last.slice(0, -1);
      out.splice(most - 1, out.length, last.trimEnd() + "…");
    }
    return out;
  };
  const factText = facts.map(({ entry }) => {
    const room = fw - 12 - factArt(entry) - 18 - 18;
    for (const [size, most] of [[32, 1], [28, 2], [24, 3], [21, 4]] as const) {
      const ls = lines(entry.title, size, room, 99);
      if (ls.length <= most) return { size, ls };
    }
    return { size: 21, ls: lines(entry.title, 21, room, 4) };
  });
  const factHeights = factText.map(({ size, ls }) => Math.max(108, 54 + ls.length * size * 1.16 + 10));
  const rowHeights = Array.from({ length: factRows }, (_, row) => Math.max(...factHeights.slice(row * 2, row * 2 + 2)));
  const ch = factRows < 2 ? 360 : 300;
  const parts = [covers.length ? ch + 40 : 0, 130, 128, factRows ? rowHeights.reduce((a, b) => a + b, 0) + 20 * (factRows - 1) : 0];
  const [roomTop, roomBottom] = [250, H - 160];
  const used = parts.reduce((a, b) => a + b, 0);
  const count = parts.filter((p) => p > 0).length;
  const gap = Math.min(64, (roomBottom - roomTop - used) / Math.max(1, count - 1));
  let at = roomTop + (roomBottom - roomTop - used - gap * (count - 1)) / 2;
  const place = parts.map((p) => {
    const y = at;
    if (p > 0) at += p + gap;
    return y;
  });

  // The covers, fanned, each in its own shape and one height.
  const widths = covers.map((e) => ch * aspectOf(e));
  const overlap = 46;
  const span = widths.reduce((a, b) => a + b, 0) - overlap * Math.max(0, covers.length - 1);
  const fit = Math.min(1, (W - 140) / Math.max(1, span));
  let cx = (W - span * fit) / 2;
  const middle = (covers.length - 1) / 2;
  const order = covers.map((_, i) => i).sort((a, b) => Math.abs(b - middle) - Math.abs(a - middle));
  const lefts: number[] = [];
  widths.forEach((w, i) => {
    lefts[i] = cx;
    cx += (w - overlap) * fit;
  });
  for (const i of order) {
    const img = coverImgs[i];
    const w = widths[i] * fit;
    const h = ch * fit;
    const x = lefts[i];
    const y = place[0] + 14 + Math.abs(i - middle) * 14 + (ch - h) / 2;
    c.save();
    c.translate(x + w / 2, y + h / 2);
    c.rotate(((i - middle) * 5 * Math.PI) / 180);
    c.translate(-w / 2, -h / 2);
    c.shadowColor = "rgba(0,0,0,0.45)";
    c.shadowBlur = 36;
    c.shadowOffsetY = 16;
    box(0, 0, w, h, 22, "#1b2250");
    c.shadowColor = "transparent";
    c.beginPath();
    c.roundRect(0, 0, w, h, 22);
    c.clip();
    if (img) drawArt(c, img, covers[i], aspectOf(covers[i]), 0, 0, w, h);
    c.restore();
  }

  // The total, then four figures.
  const [big, unit] = bigTime(totalOf(r));
  const top = place[1] + 110;
  const bw = text(big.toLocaleString(), 80, top, 130, 900);
  text(unit, 80 + bw + 22, top - 50, 40, 900, "#ffd66b", "left", W - 160 - bw - 22);
  text("with my library and Arcade", 80 + bw + 22, top - 6, 30, 700, "rgba(255,255,255,0.82)", "left", W - 160 - bw - 22);
  const tiles: [number, string][] = [
    [r.daysActive, r.daysActive === 1 ? "day active" : "days active"],
    [r.finished, "finished"],
    [r.streak, "day streak"],
    [r.added, "added"],
  ];
  const tw = (W - 160 - 3 * 18) / 4;
  tiles.forEach(([v, l], i) => {
    const x = 80 + i * (tw + 18);
    box(x, place[2], tw, 128, 26, "rgba(255,255,255,0.12)");
    text(v.toLocaleString(), x + 24, place[2] + 68, 52, 900, "#fff", "left", tw - 48);
    text(l, x + 24, place[2] + 106, 24, 800, "rgba(255,255,255,0.72)", "left", tw - 48);
  });

  // The highlights, each with its cover, two to a row, as tall as their names need.
  facts.forEach(({ label, entry }, i) => {
    const row = Math.floor(i / 2);
    const x = 80 + (i % 2) * (fw + 24);
    const y = place[3] + rowHeights.slice(0, row).reduce((sum, h) => sum + h + 20, 0);
    const bh = rowHeights[row];
    box(x, y, fw, bh, 24, "rgba(255,255,255,0.1)");
    const ah = 84;
    const aw = factArt(entry);
    const ay = y + (bh - ah) / 2;
    const img = factImgs[i];
    c.save();
    c.beginPath();
    c.roundRect(x + 12, ay, aw, ah, 14);
    c.clip();
    if (img) drawArt(c, img, entry, aspectOf(entry), x + 12, ay, aw, ah);
    else {
      c.fillStyle = "rgba(255,255,255,0.16)";
      c.fillRect(x + 12, ay, aw, ah);
      text(entry.title.slice(0, 1), x + 12 + aw / 2, ay + 58, 40, 900, "#fff", "center", aw);
    }
    c.restore();
    const tx = x + 12 + aw + 18;
    const room = fw - (tx - x) - 18;
    const { size, ls } = factText[i];
    const textHeight = 30 + ls.length * size * 1.16;
    let ty = y + (bh - textHeight) / 2 + 20;
    text(label.toUpperCase(), tx, ty, 20, 900, "rgba(255,255,255,0.65)", "left", room);
    ty += 10;
    for (const line of ls) {
      ty += size * 1.16;
      text(line, tx, ty - size * 0.22, size, 900, "#fff", "left", room + 2);
    }
  });

  // Who you were, and where it's from.
  const who = personality(r).name;
  c.font = `900 36px ${font}`;
  const ww = c.measureText(who).width + 56;
  box(W - 80 - ww, H - 118, ww, 64, 32, "rgba(255,214,107,0.18)");
  text(who, W - 80 - ww / 2, H - 74, 36, 900, "#ffd66b", "center", ww - 40);
  text("Made with Digitify", 80, H - 74, 26, 800, "rgba(255,255,255,0.7)", "left", 500);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture couldn't be made."))), "image/png"));
}

// ---------------------------------------------------------------------------------------------
// The story

export function RewindStories({ year, onClose }: { year: number; onClose: () => void }) {
  const rewind = useQuery({ queryKey: ["rewind", year], queryFn: () => api.rewindGet(year), staleTime: Infinity, retry: false });
  const profile = useProfile();
  const name = profile.data?.name ?? "";
  const sound = useRewindMusic();
  const aspectOf = useEntryAspect();
  const slides = useMemo(() => (rewind.data ? [...slidesOf(rewind.data, name), { key: "card", tone: "card", body: () => <SummaryCard r={rewind.data!} name={name} /> }] : []), [rewind.data, name]);
  const [index, setIndex] = useState(0);
  const [back, setBack] = useState(false);
  const was = useRef(0);
  useEffect(() => {
    setBack(index < was.current);
    was.current = index;
  }, [index]);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const last = slides.length - 1;
  const go = (to: number) => setIndex(Math.max(0, Math.min(last, to)));
  const next = useCallback(() => setIndex((i) => Math.min(last, i + 1)), [last]);
  const previous = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  const stopped = paused || held || index === last;
  // Each slide moves on by itself after a while.
  useEffect(() => {
    if (stopped || !slides.length) return;
    const t = window.setTimeout(next, SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [index, stopped, next, slides.length]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") previous();
      else if (event.key === " ") {
        event.preventDefault();
        setPaused((p) => !p);
      } else return;
      event.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [next, previous, onClose]);
  // With a controller (Big Picture, D-368): left and right go back and on, A pauses (and on the last
  // card watches it again), B closes; nothing reaches the page underneath while it's open.
  usePad((action) => {
    if (action === "left") previous();
    else if (action === "right") next();
    else if (action === "back") onClose();
    else if (action === "accept") {
      if (index === last) go(0);
      else setPaused((p) => !p);
    }
    return true;
  });
  const holdTimer = useRef(0);
  const savePicture = async () => {
    if (!rewind.data) return;
    try {
      const blob = await drawCard(rewind.data, name, aspectOf);
      const path = await saveDialog({ title: "Save your Rewind", defaultPath: `Digitify Rewind ${year}.png`, filters: [{ name: "PNG picture", extensions: ["png"] }] });
      if (!path) return;
      await api.profileSavePng(path.toLowerCase().endsWith(".png") ? path : `${path}.png`, new Uint8Array(await blob.arrayBuffer()));
      setNote("Saved.");
    } catch (reason) {
      setNote(errorText(reason));
    }
  };
  const copyPicture = async () => {
    if (!rewind.data) return;
    try {
      const blob = await drawCard(rewind.data, name, aspectOf);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNote("Copied: paste it anywhere.");
    } catch {
      setNote("Copying didn't work here; save it instead.");
    }
  };
  const slide = slides[index];
  return createPortal(
    <div className={`rewind${motionAllowed() ? "" : " still"}`} role="dialog" aria-modal aria-label={`Digitify Rewind ${year}`} data-tone={slide?.tone ?? "intro"}>
      <div className="rewind-backdrop" aria-hidden>
        <span className="rewind-blob a" />
        <span className="rewind-blob b" />
        <span className="rewind-blob c" />
      </div>
      {rewind.data && slide && slide.key !== "card" && <CoverDrift r={rewind.data} index={index} />}
      {slide && (slide.key === "you" || slide.key === "card") && <Confetti key={slide.key} />}
      <div className="rewind-top">
        <ol className="rewind-progress" aria-hidden>
          {slides.map((s, i) => (
            <li key={s.key} className={i < index ? "done" : i === index ? `now${stopped ? " stopped" : ""}` : undefined} style={{ ["--ms" as string]: `${SLIDE_MS}ms` }}>
              <span />
            </li>
          ))}
        </ol>
        <div className="rewind-buttons">
          {sound.own && (
            <button type="button" className="rewind-icon" aria-label={sound.muted ? "Unmute the music" : "Mute the music"} aria-pressed={sound.muted} onClick={sound.toggleMute}>
              {sound.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          )}
          {index < last && (
            <button type="button" className="rewind-icon" aria-label={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)}>
              {paused ? <Play size={18} /> : <Pause size={18} />}
            </button>
          )}
          <button type="button" className="rewind-icon" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
      </div>
      {rewind.isError ? (
        <div className="rewind-slide">
          <div className="rewind-center">
            <p className="rewind-lead">{errorText(rewind.error)}</p>
          </div>
        </div>
      ) : !slide ? (
        <div className="rewind-slide">
          <div className="rewind-center">
            <span className="rewind-logo rewind-spin">
              <RewindIcon size={40} />
            </span>
            <p className="rewind-lead">Putting your {year} together…</p>
          </div>
        </div>
      ) : (
        <>
          <div
            key={slide.key}
            className="rewind-slide"
            onPointerDown={() => {
              holdTimer.current = window.setTimeout(() => setHeld(true), 250);
            }}
            onPointerUp={(event) => {
              window.clearTimeout(holdTimer.current);
              if (held) return setHeld(false);
              if (index === last) return;
              const box = event.currentTarget.getBoundingClientRect();
              if (event.clientX - box.left < box.width / 3) previous();
              else next();
            }}
            onPointerLeave={() => {
              window.clearTimeout(holdTimer.current);
              setHeld(false);
            }}
          >
            <div className={`rewind-enter${back ? " back" : ""}`}>{slide.body(true)}</div>
          </div>
          {index === last && (
            <div className="rewind-actions">
              {note && <span className="rewind-note-line">{note}</span>}
              <button type="button" className="btn" onClick={() => go(0)}>
                <RotateCcw size={16} /> Watch again
              </button>
              <button type="button" className="btn" onClick={() => void copyPicture()}>
                <Copy size={16} /> Copy
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void savePicture()}>
                <Download size={16} /> Save as picture…
              </button>
            </div>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------------------------
// Where it's offered

/** The years with a Rewind, for the profile (D-355): every one with enough in it, kept or not. */
export function RewindShelf() {
  const list = useQuery({ queryKey: ["rewind-list"], queryFn: api.rewindList, staleTime: 60_000 });
  const [open, setOpen] = useState<number | null>(null);
  const years = list.data?.years ?? [];
  return (
    <section className="panel profile-section profile-rewind">
      <div className="profile-section-head">
        <h2>
          <RewindIcon size={18} aria-hidden /> Rewind
        </h2>
      </div>
      {years.length === 0 ? (
        <p className="muted">At the end of each year, Digitify tells you your year as a story: your games, books, films and songs of the year, your streaks and more. It shows here every December.</p>
      ) : (
        <ul className="profile-rewind-years">
          {years.map((year) => {
            const saved = list.data?.saved.find((s) => s.year === year);
            return (
              <li key={year}>
                <button type="button" className={`profile-rewind-year${list.data?.offer === year ? " new" : ""}`} onClick={() => setOpen(year)}>
                  <span className="profile-rewind-year-num">{year}</span>
                  <span className="profile-rewind-year-note">{list.data?.offer === year ? "New · watch it" : saved ? (saved.closed ? `Kept · ${Math.round(saved.total / 3600).toLocaleString()} h` : "So far") : "Watch it"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open != null && <RewindStories year={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Home's card in December (and January for the year before), D-355. */
export function RewindOffer() {
  const list = useQuery({ queryKey: ["rewind-list"], queryFn: api.rewindList, staleTime: 60_000 });
  const [open, setOpen] = useState(false);
  const year = list.data?.offer;
  if (year == null) return null;
  return (
    <section className="section">
      <button type="button" className="rewind-offer" onClick={() => setOpen(true)}>
        <span className="rewind-offer-glow" aria-hidden />
        <span className="rewind-offer-icon" aria-hidden>
          <RewindIcon size={28} />
        </span>
        <span className="rewind-offer-text">
          <span className="rewind-eyebrow">Digitify Rewind</span>
          <strong>Your {year} is ready</strong>
          <span>Your games, books, films and songs of the year, and more.</span>
        </span>
        <span className="btn btn-primary rewind-offer-go">
          <Play size={16} /> Watch
        </span>
      </button>
      {open && <RewindStories year={year} onClose={() => setOpen(false)} />}
    </section>
  );
}
