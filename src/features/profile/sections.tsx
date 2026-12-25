import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Award, BadgeCheck, CalendarDays, Check, Clock3, Eye, EyeOff, Flame, Gamepad2, GripVertical, Headphones, History, LayoutDashboard, LibraryBig, ListChecks, MonitorPlay, Palette, Rewind, RotateCcw, Star, Target, Trophy, type LucideIcon } from "lucide-react";
import { api, errorText, type Profile, type ProfileSection } from "../../lib/api";
import { accentVariables, ACCENT_PRESETS } from "../../lib/color";
import { usePreferences } from "../../lib/preferences";
import { arrayMove, useReorder } from "../../lib/reorder";
import { PROFILE_KEY } from "./data";

/**
 * The profile page's parts (D-354), in the order they come unless the page is arranged: each can
 * be moved and hidden in Customize page. Each takes some sixths of the width: next to each other
 * they share a row while they fit in it, so the page is short and uses its width.
 */
export const PROFILE_SECTIONS = [
  ["glance", "At a glance", LayoutDashboard, 6],
  ["showcase", "Showcase", Star, 6],
  ["activity", "Activity calendar", CalendarDays, 4],
  ["streaks", "Streaks", Flame, 2],
  ["year", "This year so far", Clock3, 2],
  ["goals", "Goals for the year", Target, 2],
  ["library", "Your library", LibraryBig, 2],
  ["backlog", "Pick up where you left off", ListChecks, 6],
  ["mostPlayed", "Most played", Gamepad2, 3],
  ["completed", "Completed", BadgeCheck, 3],
  ["insights", "Where your time goes", MonitorPlay, 6],
  ["timeline", "Timeline", History, 4],
  ["achievements", "Achievements", Trophy, 2],
  ["listened", "Most listened", Headphones, 3],
  ["ratings", "Your ratings", Star, 3],
  ["systems", "Consoles & launchers", Gamepad2, 3],
  ["rewind", "Rewind", Rewind, 3],
] as const satisfies readonly (readonly [string, string, LucideIcon, number])[];

export type ProfileSectionKey = (typeof PROFILE_SECTIONS)[number][0];
const KEYS = PROFILE_SECTIONS.map(([key]) => key) as ProfileSectionKey[];
export const sectionInfo = (key: ProfileSectionKey) => PROFILE_SECTIONS.find(([k]) => k === key)!;

/** The page's sections as arranged, those it didn't know of yet shown where they'd come. */
export function arranged(saved: ProfileSection[] | undefined): ProfileSection[] {
  const known = (saved ?? []).filter((s): s is ProfileSection & { key: ProfileSectionKey } => (KEYS as string[]).includes(s.key));
  const out = [...known];
  KEYS.forEach((key, index) => {
    if (out.some((s) => s.key === key)) return;
    // After the one before it in the usual order, if it's there.
    const before = KEYS.slice(0, index).reverse().find((k) => out.some((s) => s.key === k));
    const at = before ? out.findIndex((s) => s.key === before) + 1 : 0;
    out.splice(at, 0, { key, shown: true });
  });
  return out;
}

/** How many sixths of the width a part takes. */
export const sectionWidth = (key: ProfileSectionKey) => sectionInfo(key)[3];

/** Shown sections in rows: each next to the one before while the row has room; a row not full shares
 *  the whole width among its parts, as their sizes say. */
export function rows(sections: ProfileSectionKey[]): ProfileSectionKey[][] {
  const out: ProfileSectionKey[][] = [];
  let room = 0;
  for (const key of sections) {
    const width = sectionWidth(key);
    if (out.length && width <= room) {
      out[out.length - 1].push(key);
      room -= width;
    } else {
      out.push([key]);
      room = 6 - width;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The page's colour

function themeMode(): "dark" | "light" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

/** A picture's lively average colour (its grey and nearly black pixels count less). */
async function pictureColor(src: string): Promise<string | null> {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, 32, 32);
  const data = context.getImageData(0, 0, 32, 32).data;
  let [r, g, b, weight] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    const w = 0.15 + (max - min) / 255 + (max > 40 ? 0.2 : 0);
    r += data[i] * w;
    g += data[i + 1] * w;
    b += data[i + 2] * w;
    weight += w;
  }
  if (!weight) return null;
  const hex = (v: number) => Math.round(Math.min(255, v / weight)).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** The page's own colour (D-354), if it has one: the banner's, or one of the user's; nothing for the app's accent. */
export function useProfileColor(profile: Profile | undefined): string | null {
  const theme = profile?.theme ?? "app";
  const [fromBanner, setFromBanner] = useState<string | null>(null);
  useEffect(() => {
    if (theme !== "banner" || !profile?.banner) return setFromBanner(null);
    let live = true;
    void pictureColor(profile.banner).then((color) => live && setFromBanner(color));
    return () => {
      live = false;
    };
  }, [theme, profile?.banner]);
  return theme === "banner" ? fromBanner : theme.startsWith("#") ? theme : null;
}

/** That colour as the page's accent. */
export function useProfileTheme(profile: Profile | undefined): CSSProperties | undefined {
  const color = useProfileColor(profile);
  const { preferences } = usePreferences();
  return useMemo(() => {
    // Read again when the app's look changes (its preferences), so light and dark both read well.
    void preferences.theme;
    return color ? (accentVariables(color, themeMode()) as unknown as CSSProperties) : undefined;
  }, [color, preferences.theme]);
}

// ---------------------------------------------------------------------------------------------
// Customize page

/** Arranging the page (D-354), as Home is arranged: drag or move each part, show or hide it, and its colour. */
export function ProfileArrange({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [sections, setSections] = useState(() => arranged(profile.sections));
  const [theme, setTheme] = useState(profile.theme || "app");
  const [error, setError] = useState<string | null>(null);
  const save = (nextTheme: string, next: ProfileSection[]) => {
    setTheme(nextTheme);
    setSections(next);
    void api.profileSetLayout(nextTheme, next).then(
      () => queryClient.invalidateQueries({ queryKey: PROFILE_KEY }),
      (reason) => setError(errorText(reason)),
    );
  };
  const reorder = useReorder((from, to) => save(theme, arrayMove(sections, from, to)));
  const custom = theme.startsWith("#") ? theme : "#1592d0";
  return (
    <>
      <div className="notice home-edit-notice profile-arrange-notice">
        <span className="home-edit-notice-icon" aria-hidden>
          <LayoutDashboard size={20} />
        </span>
        <span className="home-edit-notice-text">
          <strong>Customize your profile</strong>
          <span>Drag parts into the order you like, hide the ones you don't want, and give the page a colour. Saved as you go.</span>
        </span>
        <span className="spacer" />
        <button type="button" className="btn btn-sm" onClick={() => save("app", arranged([]))}>
          <RotateCcw size={14} /> Reset
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={onDone}>
          <Check size={14} /> Done
        </button>
      </div>
      <div className="panel profile-theme-picker" role="group" aria-label="The page's colour">
        <span className="profile-theme-label">
          <Palette size={16} aria-hidden /> Colour
        </span>
        <button type="button" className="btn btn-sm" aria-pressed={theme === "app"} onClick={() => save("app", sections)}>
          The app's
        </button>
        <button type="button" className="btn btn-sm" aria-pressed={theme === "banner"} disabled={!profile.banner} title={profile.banner ? undefined : "Choose a banner first"} onClick={() => save("banner", sections)}>
          From the banner
        </button>
        <span className="profile-theme-swatches">
          {ACCENT_PRESETS.map((preset) => (
            <button key={preset.value} type="button" className="profile-theme-swatch" style={{ background: preset.value }} aria-label={preset.name} aria-pressed={theme === preset.value} onClick={() => save(preset.value, sections)}>
              {theme === preset.value && <Check size={14} strokeWidth={3} />}
            </button>
          ))}
          <label className="profile-theme-swatch profile-theme-custom" title="A colour of your own" aria-pressed={theme.startsWith("#") && !ACCENT_PRESETS.some((p) => p.value === theme)}>
            <input type="color" value={custom} aria-label="A colour of your own" onChange={(event) => save(event.target.value.toLowerCase(), sections)} />
          </label>
        </span>
      </div>
      {error && <p className="dialog-error">{error}</p>}
      <ol ref={reorder.listRef} className="home-arrange profile-arrange">
        {sections.map((section, index) => {
          const [key, name, Icon] = sectionInfo(section.key as ProfileSectionKey);
          const move = (by: number) => save(theme, arrayMove(sections, index, index + by));
          return (
            <li key={key} className={`home-edit-bar${section.shown ? "" : " is-hidden"}`} data-reorder style={reorder.style(index)}>
              <div className="home-edit-row">
                <span {...reorder.handle(index)} aria-label={`Drag “${name}”`}>
                  <GripVertical size={18} />
                </span>
                <span className="home-edit-icon" aria-hidden>
                  <Icon size={18} strokeWidth={2.4} />
                </span>
                <span className="home-edit-name">
                  <strong>{name}</strong>
                </span>
                {!section.shown && <span className="home-edit-note">Hidden</span>}
                <span className="spacer" />
                <span className="home-edit-moves">
                  <button type="button" className="icon-btn" aria-label={`Move “${name}” up`} disabled={index === 0} onClick={() => move(-1)}>
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Move “${name}” down`} disabled={index === sections.length - 1} onClick={() => move(1)}>
                    <ArrowDown size={16} />
                  </button>
                </span>
                <button type="button" className="btn btn-sm home-edit-show" aria-pressed={section.shown} onClick={() => save(theme, sections.map((s, i) => (i === index ? { ...s, shown: !s.shown } : s)))}>
                  {section.shown ? <Eye size={15} /> : <EyeOff size={15} />} {section.shown ? "Shown" : "Hidden"}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="muted profile-arrange-hint">
        <Award size={14} aria-hidden /> Two of the narrower parts side by side share a row.
      </p>
    </>
  );
}
