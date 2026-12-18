import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Marquee } from "../../components/Marquee";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { DropdownMenu } from "radix-ui";
import { Award, BadgeCheck, BookOpen, Camera, ChevronDown, Clapperboard, Copy, Download, FileDown, FileUp, Film, Flame, Gamepad2, Headphones, Image, ImagePlay, ImagePlus, Images, Layers, LayoutDashboard, LibraryBig, Search, Pencil, Share2, Star, Trash, Trophy, Move, RotateCcw } from "lucide-react";
import { api, artworkUrl, errorText, type ArcadeGame, type Profile, type ProfileLevel, type ProfileView } from "../../lib/api";
import { useCoverShape, usePreferences } from "../../lib/preferences";
import { CategoryIcon, Cover, Dialog, Field } from "../../components/common";
import { BackButton } from "../../components/BackButton";
import { FILTER_LABELS, GameCover, gameAspect } from "../arcade/shared";
import { LogoMark } from "../arcade/logos";
import { hours, PROFILE_KEY, sinceLabel, useProfile, useProfileExtras, useProfileSummary, type ProfileSummary } from "./data";
import { drawShareCard } from "./shareCard";
import { bannerWidth, BannerPreview, DEFAULT_VIEW, PictureAdjuster, ProfileAvatar, ProfileBanner } from "./Picture";
import { PICTURE_FILES } from "../../lib/format";
import { arranged, ProfileArrange, rows, sectionWidth, type ProfileSectionKey, useProfileTheme } from "./sections";
import { useCards, useGames, ActivitySection, BacklogSection, BadgesDialog, BadgesRow, GoalsSection, InsightsSection, ShowcaseSection, StatusLine, StreaksSection, TimelineSection } from "./ProfileMore";
import { RewindShelf } from "../rewind/Rewind";

/**
 * `/profile` (D-149): your own page in Digitify, on this computer and with no account. A banner and
 * a picture of your choosing, your name and a line about you, then what your library says about
 * you: how much it holds, how much you've played and completed, this year's time per activity, your
 * most played and completed games, your categories and your achievements. Everything arrives with a
 * little motion (none when motion is off). "Share as image" draws it all on one picture to send.
 */
export function ProfilePage() {
  const profile = useProfile();
  const summary = useProfileSummary();
  const extras = useProfileExtras();
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [arranging, setArranging] = useState(false);
  const name = profile.data?.name || "My Digitify";
  const theme = useProfileTheme(profile.data);
  return (
    <div className={`page profile-page${theme ? " themed" : ""}`} style={theme}>
      <BackButton />
      <header className="profile-hero">
        <div className="profile-banner" aria-hidden>
          <ProfileBanner profile={profile.data} />
        </div>
        <div className="profile-hero-body">
          <ProfileAvatar profile={profile.data} size={152} ring />
          <div className="profile-identity">
            <h1 className="display">{name}</h1>
            {profile.data?.motto ? <p className="profile-motto">{profile.data.motto}</p> : <p className="profile-motto muted">Add a line about yourself in Edit profile.</p>}
            {profile.data && <StatusLine profile={profile.data} />}
            {profile.data && summary && <BadgesRow profile={profile.data} achievements={summary.achievements} />}
            <div className="profile-chips">
              {sinceLabel(summary?.since ?? null) && <span className="profile-chip">Collecting since {sinceLabel(summary!.since)}</span>}
              {summary && summary.streak > 0 && (
                <span className="profile-chip">
                  <Flame size={14} /> {summary.streak}-day streak
                </span>
              )}
              {summary && (
                <span className="profile-chip">
                  <Award size={14} /> {summary.reached.length} of {summary.achievements.length} achievements
                </span>
              )}
            </div>
            {extras.data && <LevelBar level={extras.data.level} />}
          </div>
          <div className="profile-actions">
            <button type="button" className="btn" onClick={() => setEditing(true)}>
              <Pencil size={16} /> Edit profile
            </button>
            <button type="button" className="btn" aria-pressed={arranging} disabled={!profile.data} onClick={() => setArranging(!arranging)}>
              <LayoutDashboard size={16} /> Customize page
            </button>
            <button type="button" className="btn btn-primary" disabled={!summary || !profile.data} onClick={() => setSharing(true)}>
              <Share2 size={16} /> Share as image
            </button>
          </div>
        </div>
      </header>

      {arranging && profile.data ? (
        <ProfileArrange profile={profile.data} onDone={() => setArranging(false)} />
      ) : summary && profile.data ? (
        <ProfileBody summary={summary} profile={profile.data} />
      ) : (
        <p className="muted profile-loading">Gathering your figures…</p>
      )}

      {editing && <ProfileEditor onClose={() => setEditing(false)} />}
      {sharing && profile.data && summary && <ShareDialog accent={theme ? (theme as Record<string, string>)["--accent-bright"] : undefined} onClose={() => setSharing(false)} />}
    </div>
  );
}

/** A number that counts up to its value as it arrives (at once when motion is off). */
function useCountUp(target: number, duration = 900): number {
  const { preferences } = usePreferences();
  const still = preferences.motion === "off" || preferences.motion === "reduced" || preferences.lightMode;
  const [value, setValue] = useState(still ? target : 0);
  useEffect(() => {
    if (still) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, still]);
  return value;
}

function Figure({ icon, value, unit, label, index }: { icon: ReactNode; value: number; unit?: string; label: string; index: number }) {
  const shown = useCountUp(value);
  return (
    <div className="profile-figure" style={{ ["--i" as string]: index }}>
      <span className="profile-figure-icon" aria-hidden>
        {icon}
      </span>
      <strong>
        {shown.toLocaleString()}
        {unit && <small>{unit}</small>}
      </strong>
      <span>{label}</span>
    </div>
  );
}

function ProfileBody({ summary, profile }: { summary: ProfileSummary; profile: Profile }) {
  const [badges, setBadges] = useState(false);
  const yearTotal = summary.read + summary.watch + summary.listen + summary.play;
  const activities: [string, number, ReactNode, string][] = [
    ["Read", summary.read, <BookOpen size={16} key="r" />, "#f2b33d"],
    ["Watched", summary.watch, <Clapperboard size={16} key="w" />, "#e5484d"],
    ["Listened", summary.listen, <Headphones size={16} key="l" />, "#30a46c"],
    ["Played", summary.play, <Gamepad2 size={16} key="p" />, "var(--accent-bright)"],
  ];
  const most = Math.max(1, ...activities.map(([, s]) => s));
  const playedHours = Math.round(summary.played / 3600);
  // Every part of the page (D-354), shown in the order and the way the page is arranged.
  const content: Record<ProfileSectionKey, ReactNode> = {
    showcase: <ShowcaseSection profile={profile} />,
    glance: (
      <section className="profile-figures" aria-label="At a glance">
        <Figure index={0} icon={<LibraryBig size={20} />} value={summary.items} label="In your library" />
        <Figure index={1} icon={<Gamepad2 size={20} />} value={summary.games} label="Games in Arcade" />
        <Figure index={2} icon={<Clapperboard size={20} />} value={playedHours} unit="h" label="Played in Arcade" />
        <Figure index={3} icon={<BadgeCheck size={20} />} value={summary.completed.length} label="Games completed" />
        <Figure index={4} icon={<Trophy size={20} />} value={summary.reached.length} label="Achievements" />
        <Figure index={5} icon={<Flame size={20} />} value={summary.bestStreak} unit={summary.bestStreak === 1 ? "day" : "days"} label="Best streak" />
      </section>
    ),
    activity: <ActivitySection />,
    year: (
      <section className="panel profile-section">
        <h2>{summary.year} so far</h2>
        <p className="muted">{yearTotal > 0 ? `${hours(yearTotal)} with your library this year, and ${summary.finishedYear.toLocaleString()} finished.` : "Your time with the library this year shows here."}</p>
        <ul className="profile-bars">
          {activities.map(([label, seconds, icon, color]) => (
            <li key={label}>
              <span className="profile-bar-label">
                {icon} {label}
              </span>
              <span className="profile-bar-track">
                <span style={{ width: `${(seconds / most) * 100}%`, background: color }} />
              </span>
              <span className="profile-bar-value">{hours(seconds)}</span>
            </li>
          ))}
        </ul>
      </section>
    ),
    library: (
      <section className="panel profile-section">
        <h2>Your library</h2>
        {summary.categories.length === 0 ? (
          <p className="muted">Nothing in your library yet.</p>
        ) : (
          <ul className="profile-categories">
            {summary.categories.map(({ category, count }) => (
              <li key={category.key}>
                <Link to="/library/$scope" params={{ scope: category.key }}>
                  <CategoryIcon icon={category.icon} size={18} />
                  <strong>{count.toLocaleString()}</strong>
                  <span>{category.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {summary.topArtists.length > 0 && (
          <>
            <h3>Most played artists this year</h3>
            <p className="profile-artists">{summary.topArtists.map((a) => a.name).join(" · ")}</p>
          </>
        )}
      </section>
    ),
    streaks: <StreaksSection />,
    goals: <GoalsSection profile={profile} />,
    backlog: <BacklogSection />,
    mostPlayed: <GameShelf title="Most played" empty="Play a game from Arcade and it shows here." games={summary.topGames} detail={(g) => hours(g.playSeconds)} />,
    completed: (
      <GameShelf
        title="Completed"
        empty="Mark a game as completed from its panel in Arcade, and it shows here."
        games={summary.completed.slice(0, 10)}
        detail={(g) => new Date(g.completedAt!).toLocaleDateString(undefined, { dateStyle: "medium" })}
      />
    ),
    insights: <InsightsSection />,
    systems: <SystemsSection />,
    listened: <ListenedSection />,
    timeline: <TimelineSection />,
    ratings: <RatingsSection />,
    achievements: (
      <section className="panel profile-section">
        <div className="profile-section-head">
          <h2>Achievements</h2>
          <span className="profile-section-buttons">
            <button type="button" className="btn btn-sm" disabled={summary.reached.length === 0} onClick={() => setBadges(true)}>
              <Award size={14} /> By your name…
            </button>
            <Link to="/achievements" className="btn btn-sm">
              See all
            </Link>
          </span>
        </div>
        <span className="profile-achievement-meter" role="progressbar" aria-valuenow={summary.reached.length} aria-valuemin={0} aria-valuemax={summary.achievements.length} aria-label="Achievements reached">
          <span style={{ width: `${(summary.reached.length / Math.max(1, summary.achievements.length)) * 100}%` }} />
        </span>
        {summary.reached.length === 0 ? (
          <p className="muted">They come by themselves as you read, watch, listen and play.</p>
        ) : (
          <ul className="profile-medals">
            {summary.reached.slice(0, 8).map((a) => (
              <li key={a.key} title={a.description}>
                <span className="achievement-medal" aria-hidden>
                  <Award size={20} />
                </span>
                <strong>{a.title}</strong>
                <span>{new Date(a.unlockedAt!).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
              </li>
            ))}
          </ul>
        )}
        {badges && <BadgesDialog profile={profile} achievements={summary.achievements} onClose={() => setBadges(false)} />}
      </section>
    ),
    rewind: <RewindShelf />,
  };
  const shown = arranged(profile.sections)
    .filter((s) => s.shown)
    .map((s) => s.key as ProfileSectionKey);
  return (
    <div className="profile-body">
      {rows(shown).map((row, index) => (
        <div
          key={row.join("+")}
          className={`profile-row${row.length > 1 ? " shared" : ""}`}
          style={{ ["--i" as string]: index, ["--cols" as string]: row.map((key) => `minmax(0, ${sectionWidth(key)}fr)`).join(" ") } as CSSProperties}
        >
          {row.map((key) => (
            <Fragment key={key}>{content[key]}</Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}

function GameShelf({ title, empty, games, detail }: { title: string; empty: string; games: ArcadeGame[]; detail: (game: ArcadeGame) => string }) {
  return (
    <section className="panel profile-section">
      <h2>{title}</h2>
      {games.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul className="profile-shelf">
          {games.map((game, n) => (
            <li key={game.id} style={{ ["--n" as string]: n, width: Math.round(150 * gameAspect(game)) }}>
              <Link to="/arcade" search={{ game: game.id }} className="profile-shelf-art" aria-label={game.title}>
                <GameCover game={game} />
              </Link>
              <strong>
                <Marquee text={game.title} />
              </strong>
              <span>{detail(game)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Editing it

function ProfileEditor({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const profile = useProfile();
  const theme = useProfileTheme(profile.data);
  const [name, setName] = useState(profile.data?.name ?? "");
  const [motto, setMotto] = useState(profile.data?.motto ?? "");
  const [status, setStatus] = useState(profile.data?.status ?? "");
  const [statusAuto, setStatusAuto] = useState(profile.data?.statusAuto ?? true);
  const [choosing, setChoosing] = useState<"avatar" | "banner" | null>(null);
  const [picking, setPicking] = useState<"avatar" | "banner" | null>(null);
  const [adjusting, setAdjusting] = useState<"avatar" | "banner" | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const pick = (kind: "avatar" | "banner") =>
    run(async () => {
      const path = await openDialog({ multiple: false, title: kind === "avatar" ? "Choose your picture" : "Choose your banner", filters: [PICTURE_FILES] });
      if (typeof path === "string") await api.profileSetImage(kind, { path });
    });
  const save = () =>
    run(async () => {
      await api.profileSetText(name, motto);
      await api.profileSetStatus(status, statusAuto);
      onClose();
    });
  const pickVideo = () =>
    run(async () => {
      const path = await openDialog({ multiple: false, title: "Choose a video for your banner", filters: [{ name: "Videos (MP4, WebM)", extensions: ["mp4", "webm", "m4v"] }] });
      if (typeof path === "string") await api.profileSetBannerVideo(path);
    });
  // The profile as one file, and one in place of it (D-367).
  const exportProfile = () =>
    run(async () => {
      setMoved(null);
      const path = await saveDialog({
        title: "Export your profile",
        defaultPath: `${(name || "My Digitify").replace(/[\\/:*?"<>|]/g, "")} · Digitify.digitify-profile`,
        filters: [{ name: "Digitify profile", extensions: ["digitify-profile"] }],
      });
      if (!path) return;
      await api.profileExport(path);
      setMoved(`Exported to ${path}.`);
    });
  const chooseImport = () =>
    run(async () => {
      setMoved(null);
      const path = await openDialog({ multiple: false, title: "Import a profile", filters: [{ name: "Digitify profile", extensions: ["digitify-profile"] }] });
      if (typeof path === "string") setImporting(path);
    });
  const importProfile = (path: string) =>
    run(async () => {
      setImporting(null);
      const kept = await api.profileImport(path);
      // What's being edited becomes the imported profile's, so Save doesn't put the old back.
      const now = await api.profile();
      setName(now.name);
      setMotto(now.motto);
      setStatus(now.status);
      setStatusAuto(now.statusAuto);
      setMoved(`Imported. The profile you had is kept in ${kept}; import it to go back.`);
    });
  // A picture's choices in one menu (D-344): Adjust, where it comes from, and Remove.
  const change = (kind: "avatar" | "banner") => {
    const picture = kind === "avatar" ? profile.data?.avatar : profile.data?.banner;
    return (
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" className="btn btn-sm profile-edit-change">
            {kind === "avatar" ? "Change picture" : "Change banner"} <ChevronDown size={15} aria-hidden />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu" align="start" sideOffset={6}>
            {picture && (
              <>
                <DropdownMenu.Item className="menu-item" onSelect={() => setAdjusting(kind)}>
                  <Move size={15} /> Adjust…
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="menu-separator" />
              </>
            )}
            <DropdownMenu.Item className="menu-item" onSelect={() => void pick(kind)}>
              <Camera size={15} /> Choose a file…
            </DropdownMenu.Item>
            <DropdownMenu.Item className="menu-item" onSelect={() => setChoosing(kind)}>
              <ImagePlus size={15} /> Use a cover…
            </DropdownMenu.Item>
            <DropdownMenu.Item className="menu-item" title="A picture or a GIF from Pictures" onSelect={() => setPicking(kind)}>
              <Images size={15} /> From Pictures…
            </DropdownMenu.Item>
            {kind === "banner" && (
              <DropdownMenu.Item className="menu-item" title="An MP4 or WebM that plays, silent, across the top" onSelect={() => void pickVideo()}>
                <Film size={15} /> A video…
              </DropdownMenu.Item>
            )}
            {picture && (
              <>
                <DropdownMenu.Separator className="menu-separator" />
                <DropdownMenu.Item className="menu-item" onSelect={() => void run(() => api.profileClearImage(kind))}>
                  <Trash size={15} /> Remove
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    );
  };
  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Edit profile"
      description="Kept on this computer only. Your profile has no account and goes nowhere unless you share its picture."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="profile-form" className="btn btn-primary">
            Save
          </button>
        </>
      }
    >
      <form
        id="profile-form"
        className="profile-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {/* Three parts, each with what goes with it (D-344): you, your picture and its frame, the banner. */}
        <section className="profile-edit-section" aria-label="About you">
          <h3>About you</h3>
          <Field label="Name">
            <input className="input" autoFocus value={name} maxLength={40} placeholder="My Digitify" onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="A line about you">
            <input className="input" value={motto} maxLength={120} placeholder="Collector of everything I love" onChange={(event) => setMotto(event.target.value)} />
          </Field>
          <Field label="Status">
            <input className="input" value={status} maxLength={60} placeholder="Replaying my childhood favourites" onChange={(event) => setStatus(event.target.value)} />
          </Field>
          <label className="check profile-status-auto">
            <input type="checkbox" checked={statusAuto} onChange={(event) => setStatusAuto(event.target.checked)} />
            <span>While a game runs, or a video or a song plays, show that instead</span>
          </label>
        </section>
        <section className="profile-edit-section" aria-label="Profile picture">
          <h3>Profile picture</h3>
          <div className="profile-edit-row">
            <ProfileAvatar profile={profile.data && { ...profile.data, name: name || "My Digitify" }} size={72} ring />
            <div className="profile-edit-side">
              {change("avatar")}
              <div className="profile-edit-choice">
                <span>Shape</span>
                <div className="segmented" role="group" aria-label="Frame shape">
                  {(
                    [
                      ["circle", "Circle"],
                      ["rounded", "Rounded"],
                      ["hexagon", "Hexagon"],
                      ["triangle", "Triangle"],
                    ] as const
                  ).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={(profile.data?.shape ?? "circle") === value} onClick={() => void run(() => api.profileSetFrame(value, profile.data?.ring ?? "rainbow"))}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="profile-edit-choice">
                <span>Ring</span>
                <div className="segmented" role="group" aria-label="Ring">
                  {(
                    [
                      ["rainbow", "Rainbow"],
                      ["accent", "Accent"],
                      ["gold", "Gold"],
                      ["none", "No ring"],
                    ] as const
                  ).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={(profile.data?.ring ?? "rainbow") === value} onClick={() => void run(() => api.profileSetFrame(profile.data?.shape ?? "circle", value))}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <small className="hint">Its frame shows wherever your picture does, the title bar too. Adjust, in Change picture, moves and zooms it in its frame.</small>
        </section>
        <section className="profile-edit-section" aria-label="Banner">
          <h3>Banner</h3>
          <div className="profile-edit-row">
            {/* As the page shows it, made small (D-366). */}
            <BannerPreview profile={profile.data && { ...profile.data, name: name || "My Digitify" }} style={theme} />
            <div className="profile-edit-side">{change("banner")}</div>
          </div>
          <small className="hint">Shown across the top of your profile, wide: a picture, a GIF or a video. Adjust, in Change banner, chooses which part and how close.</small>
        </section>
        <section className="profile-edit-section" aria-label="Export and import">
          <h3>Export &amp; import</h3>
          <div className="profile-edit-buttons">
            <button type="button" className="btn btn-sm" onClick={() => void exportProfile()}>
              <FileDown size={15} /> Export…
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void chooseImport()}>
              <FileUp size={15} /> Import…
            </button>
          </div>
          {moved && (
            <p className="profile-edit-moved" role="status">
              {moved}
            </p>
          )}
          <small className="hint">One file with your name, line, status, picture, banner and its video, frame, the page&apos;s colour and parts, showcase, achievements by your name and goals: to keep, or to use on another computer. Importing one puts it in place of this profile, which is kept first.</small>
        </section>
        {error && <div className="dialog-error">{error}</div>}
      </form>
      {adjusting && profile.data && (
        <AdjustDialog
          kind={adjusting}
          onClose={() => setAdjusting(null)}
          onSave={(view) =>
            void run(async () => {
              await api.profileSetView(adjusting, view);
              setAdjusting(null);
            })
          }
        />
      )}
      {importing && (
        <Dialog
          open
          onOpenChange={(open) => !open && setImporting(null)}
          title="Use this profile?"
          description="It takes the place of your profile on this computer: its name, pictures, frame, page and goals. Yours is kept first, as a file you can import to go back."
          footer={
            <>
              <button type="button" className="btn" onClick={() => setImporting(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void importProfile(importing)}>
                Use this profile
              </button>
            </>
          }
        >
          <p className="profile-edit-moved">{importing}</p>
        </Dialog>
      )}
      {picking && (
        <PicturesChooser
          kind={picking}
          onClose={() => setPicking(null)}
          onChosen={(item) =>
            void run(async () => {
              await api.profileSetImage(picking, { item });
              setPicking(null);
            })
          }
        />
      )}
      {choosing && (
        <CoverChooser
          kind={choosing}
          onClose={() => setChoosing(null)}
          onChosen={(key) =>
            void run(async () => {
              await api.profileSetImage(choosing, { artwork: key });
              setChoosing(null);
            })
          }
        />
      )}
    </Dialog>
  );
}

/** Moving a picture in its frame (D-150), with a live preview; Save keeps it. */
/** The level (D-183): its number, the XP into it and what the next takes; what earned it on hover. */
export function LevelBar({ level: l }: { level: ProfileLevel }) {
  const why = `${l.xp.toLocaleString()} XP: ${l.time.toLocaleString()} from time, ${l.finished.toLocaleString()} from finishing, ${l.achievements.toLocaleString()} from achievements, ${l.ratings.toLocaleString()} from ratings`;
  return (
    <div className="profile-level" title={why}>
      <span className="profile-level-badge">
        Level {l.level}
      </span>
      <span className="profile-level-track" role="progressbar" aria-valuenow={l.into} aria-valuemin={0} aria-valuemax={l.step} aria-label={`Level ${l.level}: ${l.into} of ${l.step} XP to the next`}>
        <span style={{ width: `${(l.into / Math.max(1, l.step)) * 100}%` }} />
      </span>
      <span className="profile-level-xp">
        {l.into.toLocaleString()} / {l.step.toLocaleString()} XP
      </span>
    </div>
  );
}

/** Consoles and launchers in use (D-183). */
function SystemsSection() {
  const status = useQuery({ queryKey: ["arcade-status"], queryFn: api.arcadeStatus });
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const launchers = (status.data?.stores ?? []).filter((s) => s.found);
  const emulators = (status.data?.emulators ?? []).filter((e) => e.found && !e.ignored);
  const consoles = [...new Set((games.data ?? []).filter((g) => !g.missing && g.platform !== "pc").map((g) => g.platform))];
  return (
    <section className="panel profile-section">
      <h2>Consoles &amp; launchers</h2>
      {launchers.length + consoles.length + emulators.length === 0 ? (
        <p className="muted">Arcade shows here the stores, emulators and consoles it finds.</p>
      ) : (
        <>
          {launchers.length > 0 && <h3>Launchers</h3>}
          <ul className="profile-systems">
            {launchers.map((s) => (
              <li key={s.key}>
                <LogoMark name={s.key} className="setup-logo" /> {s.name}
                <span className="muted">{s.games.toLocaleString()}</span>
              </li>
            ))}
          </ul>
          {consoles.length > 0 && <h3>Consoles</h3>}
          <ul className="profile-systems">
            {consoles.map((c) => (
              <li key={c}>
                <LogoMark name={c} className="setup-logo" /> {FILTER_LABELS[c as keyof typeof FILTER_LABELS] ?? c}
                <span className="muted">{(games.data ?? []).filter((g) => !g.missing && g.platform === c).length.toLocaleString()}</span>
              </li>
            ))}
          </ul>
          {emulators.length > 0 && <h3>Emulators</h3>}
          <ul className="profile-systems">
            {emulators.map((e) => (
              <li key={e.key}>{e.name}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The songs played most (D-183). */
function ListenedSection() {
  const extras = useProfileExtras();
  const tracks = extras.data?.topTracks ?? [];
  return (
    <section className="panel profile-section">
      <h2>Most listened</h2>
      {tracks.length === 0 ? (
        <p className="muted">Play some music and your favourite songs show here.</p>
      ) : (
        <ol className="profile-tracks">
          {tracks.map((t, i) => (
            <li key={t.id}>
              <span className="profile-track-rank">{i + 1}</span>
              <span className="profile-track-art">
                <Cover item={{ title: t.title, coverKey: t.coverKey, coverView: t.coverView, handler: "audio" }} iconOnly />
              </span>
              <span className="profile-track-text">
                <Link to="/item/$id" params={{ id: String(t.id) }}>
                  <Marquee hover text={t.title} />
                </Link>
                <span className="muted">{t.artist ?? ""}</span>
              </span>
              <span className="muted">{t.plays === 1 ? "1 play" : `${t.plays} plays`}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Everything rated (D-183). */
function RatingsSection() {
  const extras = useProfileExtras();
  const [allRatings, setAllRatings] = useState(false);
  const ratings = extras.data?.ratings ?? [];
  // Each cover as the library and Arcade show it: its own shape and framing.
  const games = useGames();
  const cards = useCards(ratings.filter((r) => r.kind !== "game").map((r) => r.id));
  const shapeOf = useCoverShape();
  return (
    <section className="panel profile-section">
      <div className="profile-section-head">
        <h2>Your ratings</h2>
        {ratings.length > 12 && (
          <button type="button" className="btn btn-sm" onClick={() => setAllRatings(!allRatings)}>
            {allRatings ? "Show fewer" : `Show all ${ratings.length}`}
          </button>
        )}
      </div>
      {ratings.length === 0 ? (
        <p className="muted">Give a book, film, song or game your stars from its page or panel, and it shows here.</p>
      ) : (
        <ul className="profile-ratings">
          {(allRatings ? ratings : ratings.slice(0, 12)).map((r) => (
            <li key={`${r.kind}-${r.id}`}>
              <Link to={r.kind === "game" ? "/arcade" : "/item/$id"} params={r.kind === "game" ? undefined : { id: String(r.id) }} search={r.kind === "game" ? { game: r.id } : undefined} className="profile-rating">
                {(() => {
                  const game = r.kind === "game" ? games.data?.find((g) => g.id === r.id) : undefined;
                  const card = r.kind === "game" ? undefined : cards.data?.find((c) => c.id === r.id);
                  return (
                    <span className="profile-rating-art" style={{ aspectRatio: String(game ? gameAspect(game) : card ? shapeOf(card).aspect : 1) }}>
                      {game ? <GameCover game={game} size="cover" /> : card ? <Cover item={card} /> : <Cover item={{ title: r.title, coverKey: r.coverKey, coverView: r.coverView, handler: r.kind === "game" ? "generic" : "book" }} iconOnly />}
                    </span>
                  );
                })()}
                <span className="profile-rating-text">
                  <Marquee hover text={r.title} />
                  <span className="muted">{r.kind === "game" ? (FILTER_LABELS[r.place as keyof typeof FILTER_LABELS] ?? r.place) : r.place}</span>
                </span>
                <span className="profile-rating-stars" aria-label={`${r.rating} of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={14} fill={n <= r.rating ? "currentColor" : "none"} aria-hidden />
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AdjustDialog({ kind, onClose, onSave }: { kind: "avatar" | "banner"; onClose: () => void; onSave: (view: ProfileView) => void }) {
  const profile = useProfile();
  const picture = kind === "avatar" ? profile.data?.avatar : profile.data?.banner;
  const [view, setView] = useState<ProfileView>((kind === "avatar" ? profile.data?.avatarView : profile.data?.bannerView) ?? DEFAULT_VIEW);
  if (!picture) return null;
  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={kind === "avatar" ? "Adjust your picture" : "Adjust your banner"}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setView(DEFAULT_VIEW)}>
            <RotateCcw size={15} /> Reset
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onSave(view)}>
            Save
          </button>
        </>
      }
    >
      {/* The banner in the shape the page gives it, fading as there (D-366). */}
      <PictureAdjuster picture={picture} view={view} onChange={setView} kind={kind} shape={profile.data?.shape} aspect={kind === "banner" ? bannerWidth() / 340 : undefined} />
    </Dialog>
  );
}

const PICTURE_KINDS: [string, string, typeof Layers][] = [
  ["", "All", Layers],
  ["image", "Images", Image],
  ["gif", "GIFs", ImagePlay],
];

/**
 * A picture from Pictures as the picture or the banner (D-320): all of them, the images or the GIFs,
 * found by name; a GIF moves here and on the profile.
 */
function PicturesChooser({ kind, onClose, onChosen }: { kind: "avatar" | "banner"; onClose: () => void; onChosen: (item: number) => void }) {
  const [which, setWhich] = useState("");
  const [find, setFind] = useState("");
  const pictures = useQuery({
    queryKey: ["profile-pictures", which, find],
    queryFn: () => api.query({ category: "pictures", kind: which || null, search: find.trim() || null, sort: "added", offset: 0, limit: 300 }),
  });
  const list = pictures.data?.items ?? [];
  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title={kind === "avatar" ? "A picture from Pictures as your picture" : "A picture from Pictures as your banner"} description="Your photos and GIFs. A GIF keeps moving.">
      <div className="profile-pictures-bar">
        <div className="segmented" role="group" aria-label="Show">
          {PICTURE_KINDS.map(([value, label, Icon]) => (
            <button key={value} type="button" aria-pressed={which === value} onClick={() => setWhich(value)}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        <label className="profile-pictures-find">
          <Search size={14} aria-hidden />
          <input className="input" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Find by name" aria-label="Find by name" />
        </label>
      </div>
      {pictures.isPending ? (
        <p className="muted">Loading…</p>
      ) : list.length === 0 ? (
        <p className="muted">{find || which ? "Nothing here." : "No pictures yet. Add some to Pictures."}</p>
      ) : (
        <div className="profile-cover-grid">
          {list.map((picture) => (
            <button
              key={picture.id}
              type="button"
              className="profile-cover-choice"
              title={picture.title}
              style={{ "--a": String(picture.aspect ?? 1) } as React.CSSProperties}
              onClick={() => onChosen(picture.id)}
            >
              <Cover item={picture} />
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

/** Covers from Arcade and the library, to use as the picture or the banner: each whole, all one height (D-150). */
function CoverChooser({ kind, onClose, onChosen }: { kind: "avatar" | "banner"; onClose: () => void; onChosen: (key: string) => void }) {
  const games = useQuery({ queryKey: ["arcade-games"], queryFn: api.arcadeGames });
  const items = useQuery({ queryKey: ["profile-covers"], queryFn: () => api.query({ sort: "added", offset: 0, limit: 80 }) });
  const covers = useMemo(() => {
    const seen = new Set<string>();
    const out: { key: string; title: string }[] = [];
    for (const g of games.data ?? []) if (g.coverKey && !g.missing && !seen.has(g.coverKey)) seen.add(g.coverKey) && out.push({ key: g.coverKey, title: g.title });
    for (const i of items.data?.items ?? []) if (i.coverKey && !seen.has(i.coverKey)) seen.add(i.coverKey) && out.push({ key: i.coverKey, title: i.title });
    return out;
  }, [games.data, items.data]);
  return (
    <Dialog open wide onOpenChange={(open) => !open && onClose()} title={kind === "avatar" ? "A cover as your picture" : "A cover as your banner"} description="From your games and your library.">
      {covers.length === 0 ? (
        <p className="muted">No covers yet.</p>
      ) : (
        <div className="profile-cover-grid">
          {covers.map((c) => (
            <button key={c.key} type="button" className="profile-cover-choice" title={c.title} onClick={() => onChosen(c.key)}>
              <img src={artworkUrl(c.key, "thumb")} alt={c.title} loading="lazy" onLoad={(event) => event.currentTarget.parentElement?.style.setProperty("--a", String(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight))} />
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Sharing it

function ShareDialog({ accent, onClose }: { accent?: string; onClose: () => void }) {
  const profile = useProfile();
  const summary = useProfileSummary();
  const extras = useProfileExtras();
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const made = useRef(false);
  useEffect(() => {
    if (made.current || !profile.data || !summary || extras.isLoading) return;
    made.current = true;
    drawShareCard(profile.data, summary, extras.data ?? null, accent).then(
      (blob) => setCard({ blob, url: URL.createObjectURL(blob) }),
      (reason) => setNote(errorText(reason)),
    );
  }, [profile.data, summary, extras.isLoading, extras.data]);
  useEffect(
    () => () => {
      if (card) URL.revokeObjectURL(card.url);
    },
    [card],
  );
  const save = async () => {
    if (!card) return;
    const path = await saveDialog({ title: "Save your profile picture", defaultPath: `${(profile.data?.name || "My Digitify").replace(/[\\/:*?"<>|]/g, "")} · Digitify.png`, filters: [{ name: "PNG picture", extensions: ["png"] }] });
    if (!path) return;
    try {
      await api.profileSavePng(path.toLowerCase().endsWith(".png") ? path : `${path}.png`, new Uint8Array(await card.blob.arrayBuffer()));
      setNote("Saved. Send it to anyone: it's just a picture.");
    } catch (reason) {
      setNote(errorText(reason));
    }
  };
  const copy = async () => {
    if (!card) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": card.blob })]);
      setNote("Copied: paste it in any chat or email.");
    } catch {
      setNote("Copying didn't work here; save it instead.");
    }
  };
  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title="Share as image"
      description="A picture of your profile, made on this computer. It holds no account and no link: just the picture."
      footer={
        <>
          {note && <span className="profile-share-note">{note}</span>}
          <button type="button" className="btn" disabled={!card} onClick={() => void copy()}>
            <Copy size={16} /> Copy
          </button>
          <button type="button" className="btn btn-primary" disabled={!card} onClick={() => void save()}>
            <Download size={16} /> Save PNG…
          </button>
        </>
      }
    >
      <div className="profile-share-preview">{card ? <img src={card.url} alt="Your profile as a picture" /> : <span className="muted">Drawing your card…</span>}</div>
    </Dialog>
  );
}
