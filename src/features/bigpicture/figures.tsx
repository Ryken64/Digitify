import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api, type ActivityTime, type LibraryStats } from "../../lib/api";
import { usePreferences, type Goals } from "../../lib/preferences";
import { plural } from "../../lib/format";
import { timeLabel } from "../home/Stats";
import type { Cell } from "./gl/glyphs";
import { Button, Panel, type Info } from "./kit";
import { Blocks, Figure } from "./Stage";

/** Big Picture's figures (D-390): numbers, bars and a year's calendar built from little cubes, for Home's statistics and the profile. */

export const SERIES: { key: keyof ActivityTime; label: string; color: string }[] = [
  { key: "read", label: "Reading", color: "#4b9bff" },
  { key: "watch", label: "Watching", color: "#ff7b3a" },
  { key: "listen", label: "Listening", color: "#2fd08c" },
  { key: "play", label: "Playing", color: "#ea66cf" },
];
const PLAIN = "#2b3044";

/** One figure worth a panel: big, in cubes, with what it is. */
export function FigurePanel({ value, unit, label, note, color, info, autofocus }: { value: string; unit?: string; label: string; note?: ReactNode; color?: string; info?: Info; autofocus?: boolean }) {
  return (
    <Panel className="bp-figure-panel" color={color} info={info} autofocus={autofocus} select>
      <span className="bp-figure-line">
        <Figure text={value} height={50} color={color} />
        {unit && <b>{unit}</b>}
      </span>
      <strong>{label}</strong>
      {note && <small>{note}</small>}
    </Panel>
  );
}

/** "2 h 15 min" as its largest part in cubes and the rest in words. */
export function timeFigure(seconds: number): [string, string] {
  const minutes = Math.round(seconds / 60);
  if (seconds > 0 && minutes < 1) return ["<1", "min"];
  if (minutes < 60) return [String(minutes), "min"];
  const hours = Math.floor(minutes / 60);
  return [hours.toLocaleString("en-US").replace(",", ""), hours >= 100 || minutes % 60 === 0 ? "h" : `h ${minutes % 60} min`];
}

/** What each colour of a chart is. */
export function Legend({ children }: { children?: ReactNode }) {
  return (
    <span className="bp-legend">
      {SERIES.map((series) => (
        <span key={series.key}>
          <i style={{ background: series.color }} aria-hidden /> {series.label}
        </span>
      ))}
      {children}
    </span>
  );
}

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const longDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

/** What each column is, right under it: as wide as its cubes stand, `down` of them in `height`. */
const Names = ({ names, across, down, height }: { names: string[]; across: number; down: number; height: number }) => (
  <span className="bp-days-names" style={{ width: `calc(${((height * across) / down).toFixed(1)} * var(--u))` }} aria-hidden>
    {names.map((name, i) => (
      <span key={i}>{name}</span>
    ))}
  </span>
);

/** The last two weeks: a column of cubes a day, a cube each part of an hour, in what it was spent on. */
export function DaysChart({ days }: { days: LibraryStats["days"] }) {
  const HIGH = 12;
  const totals = days.map((day) => day.read + day.watch + day.listen + day.play);
  const most = Math.max(...totals, 1);
  const spec = useMemo(() => {
    const cells: Cell[] = [];
    const across = days.length * 3 - 1;
    days.forEach((day, i) => {
      const count = totals[i] > 0 ? Math.max(1, Math.round((totals[i] / most) * HIGH)) : 0;
      // Each activity's cubes, from the bottom; those with something get at least one while there's room.
      const parts = SERIES.map((series) => ({ color: series.color, n: totals[i] ? (day[series.key] / totals[i]) * count : 0 }));
      const colors: string[] = [];
      let owed = 0;
      for (const part of parts) {
        owed += part.n;
        while (colors.length < Math.round(owed) && colors.length < count) colors.push(part.color);
      }
      for (let k = 0; k < HIGH; k++) {
        const color = colors[k];
        for (let w = 0; w < 2; w++) if (color || k === 0) cells.push({ x: i * 3 + w - across / 2 + 0.5, y: k - HIGH / 2 + 0.5, z: 0, color: color ?? PLAIN, glow: color ? 0.12 : 0, tall: color ? 1.5 : 0.5 });
      }
    });
    return { id: `days:${days.map((day) => day.day).join()}:${totals.join()}`, cells, across, down: HIGH, tilt: 0.14, come: "wave" as const, size: 0.45 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);
  const all = totals.reduce((a, b) => a + b, 0);
  return (
    <div className="bp-days">
      <Blocks spec={spec} label={`Time per day over the last 14 days: ${all ? `${timeLabel(all)} in all` : "nothing yet"}.`} style={{ height: "calc(230 * var(--u))" }} />
      <Names names={days.map((day) => new Date(`${day.day}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" }))} across={days.length * 3} down={HIGH} height={230} />
    </div>
  );
}

/** Weekdays or hours, a column each `wide` cubes wide, the busiest lit. */
export function ColumnsChart({ values, labels, label, wide }: { values: number[]; labels: string[]; label: string; wide: number }) {
  const HIGH = 9;
  const most = Math.max(...values, 1);
  const top = values.some((value) => value > 0) ? values.indexOf(Math.max(...values)) : -1;
  const step = wide + (wide > 3 ? 2 : 1);
  const spec = useMemo(() => {
    const across = values.length * step - (step - wide);
    const cells: Cell[] = [];
    values.forEach((value, i) => {
      const count = value > 0 ? Math.max(1, Math.round((value / most) * HIGH)) : 0;
      for (let k = 0; k < Math.max(1, count); k++)
        for (let w = 0; w < wide; w++) cells.push({ x: i * step + w - across / 2 + 0.5, y: k - HIGH / 2 + 0.5, z: 0, color: count ? (i === top ? "#ffffff" : undefined) : PLAIN, glow: i === top && count ? 0.3 : 0.05, tall: count ? 1.4 : 0.5 });
    });
    return { id: `columns:${wide}:${values.join()}`, cells, across, down: HIGH, tilt: 0.14, come: "wave" as const, size: 0.45 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.join(), wide]);
  return (
    <div className="bp-days">
      <Blocks spec={spec} label={`${label}: ${top < 0 ? "nothing yet" : labels.map((name, i) => `${name} ${timeLabel(values[i])}`).join(", ")}`} style={{ height: "calc(150 * var(--u))" }} />
      <Names names={labels} across={values.length * step} down={HIGH} height={150} />
    </div>
  );
}

/**
 * A year of activity, a cube a day (D-067, D-390): the more time it had, the taller and brighter it stands.
 * `onDay` lets the controller go through its days and open one (the profile's).
 */
export function YearCalendar({ year, onYear, onDay, children }: { year: number; onYear: (year: number) => void; onDay?: (day: string) => void; children?: ReactNode }) {
  const thisYear = new Date().getFullYear();
  /** The day the controller is on, told beside the year's own figures: over the calendar it would hide its months. */
  const [told, setTold] = useState<{ day: string; seconds: number } | null>(null);
  const days = useQuery({ queryKey: ["activity-calendar", year], queryFn: () => api.activityCalendar(year), staleTime: 60_000 });
  const byDay = useMemo(() => new Map((days.data ?? []).map((day) => [day.day, day.seconds])), [days.data]);
  const total = (days.data ?? []).reduce((sum, day) => sum + day.seconds, 0);
  const { spec, months, picks } = useMemo(() => {
    const sorted = [...byDay.values()].sort((a, b) => a - b);
    const rank = (seconds: number) => sorted.findIndex((other) => other >= seconds) / Math.max(1, sorted.length - 1);
    const first = new Date(year, 0, 1);
    const today = iso(new Date());
    const cells: Cell[] = [];
    const marked: { day: string; seconds: number; column: number; row: number }[] = [];
    const across = 54;
    let last = 0;
    for (let date = new Date(first); date.getFullYear() === year; date.setDate(date.getDate() + 1)) {
      const offset = first.getDay() + Math.round((date.getTime() - first.getTime()) / 86_400_000);
      const [column, row] = [Math.floor(offset / 7), offset % 7];
      last = column;
      const day = iso(date);
      const seconds = byDay.get(day) ?? 0;
      const level = seconds > 0 ? 0.25 + 0.75 * rank(seconds) : 0;
      if (seconds > 0) marked.push({ day, seconds, column, row });
      cells.push({
        x: column - across / 2 + 0.5,
        y: 3 - row,
        z: 0,
        color: day === today ? "#ffffff" : seconds > 0 ? undefined : PLAIN,
        shade: seconds > 0 ? 0.28 + 0.72 * level : 1,
        glow: seconds > 0 ? 0.22 * level * level : day === today ? 0.2 : 0,
        tall: day > today ? 0.18 : seconds > 0 ? 0.7 + 2.1 * level : 0.35,
        size: day > today ? 0.3 : 0.43,
      });
    }
    const names = Array.from({ length: 12 }, (_, m) => {
      const start = first.getDay() + Math.round((new Date(year, m, 1).getTime() - first.getTime()) / 86_400_000);
      return { name: new Date(year, m, 1).toLocaleDateString(undefined, { month: "short" }), column: Math.floor(start / 7) };
    });
    void last;
    return { spec: { id: `year:${year}:${byDay.size}:${total}`, cells, across, down: 7, tilt: -0.5, pale: 0.12, come: "wave" as const }, months: names, picks: marked };
  }, [year, byDay, total]);
  return (
    <div className="bp-calendar">
      <div className="bp-calendar-head">
        <span>
          <b>{year}</b> {plural(byDay.size, "active day")}
          {total > 0 && ` · ${timeLabel(total)}`}
        </span>
        {told && (
          <span className="bp-calendar-told" aria-hidden>
            {longDay(told.day)} <b>{timeLabel(told.seconds)}</b>
          </span>
        )}
        <Button round icon={<ChevronLeft />} label="Previous year" onPress={() => onYear(year - 1)} />
        <Button round icon={<ChevronRight />} label="Next year" disabled={year >= thisYear} onPress={() => onYear(year + 1)} />
        {children}
      </div>
      <div className="bp-calendar-months" aria-hidden>
        {months.map((month) => (
          <span key={month.name} style={{ left: `${(month.column / 54) * 100}%` }}>
            {month.name}
          </span>
        ))}
      </div>
      <Blocks spec={spec} label={`Activity in ${year}: ${plural(byDay.size, "day")} with some, ${timeLabel(total)} in all.`} className="bp-calendar-days" />
      {onDay && (
        <div className="bp-calendar-picks">
          {picks.map((pick) => (
            <button key={pick.day} type="button" data-bp-focus aria-label={`${longDay(pick.day)}: ${timeLabel(pick.seconds)}`} style={{ left: `${(pick.column / 54) * 100}%`, top: `${(pick.row / 7) * 100}%` }} onFocus={() => setTold(pick)} onBlur={() => setTold(null)} onClick={() => onDay(pick.day)} />
          ))}
        </div>
      )}
    </div>
  );
}

/** How far along something is, in a row of cubes. */
export function Meter({ value, color, cubes = 44, label }: { value: number; color?: string; cubes?: number; label: string }) {
  const done = Math.max(0, Math.min(1, value));
  const lit = done > 0 ? Math.max(1, Math.round(done * cubes)) : 0;
  const spec = useMemo(
    () => ({
      id: `meter:${cubes}:${lit}:${color}`,
      cells: Array.from({ length: cubes }, (_, i): Cell => ({ x: i - cubes / 2 + 0.5, y: 0, z: 0, color: i < lit ? color : PLAIN, glow: i < lit ? 0.18 : 0, tall: i < lit ? 1.3 : 0.5 })),
      across: cubes,
      down: 1,
      tilt: 0.1,
      come: "wave" as const,
      size: 0.43,
    }),
    [cubes, lit, color],
  );
  return (
    <span className="bp-meter" role="progressbar" aria-valuenow={Math.round(done * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label} style={{ ["--cubes" as string]: cubes }}>
      <Blocks spec={spec} />
    </span>
  );
}

/** A few names with how much of each, the most first. */
export function RankList({ rows }: { rows: { key: string; name: ReactNode; value: string; part?: number; note?: string }[] }) {
  return (
    <ol className="bp-rank">
      {rows.map((row, i) => (
        <li key={row.key}>
          <span className="bp-rank-place">{i + 1}</span>
          <span className="bp-rank-name">
            {row.name}
            {row.note && <small>{row.note}</small>}
          </span>
          {row.part != null && (
            <span className="bp-rank-bar" aria-hidden>
              <i style={{ width: `${Math.max(2, row.part * 100)}%` }} />
            </span>
          )}
          <b>{row.value}</b>
        </li>
      ))}
    </ol>
  );
}

const GOALS: { key: keyof Goals; label: string; unit: "items" | "hours"; series?: keyof ActivityTime }[] = [
  { key: "finished", label: "Finished", unit: "items" },
  { key: "read", label: "Reading", unit: "hours", series: "read" },
  { key: "watch", label: "Watching", unit: "hours", series: "watch" },
  { key: "listen", label: "Listening", unit: "hours", series: "listen" },
  { key: "play", label: "Playing", unit: "hours", series: "play" },
];

/** This month's goals (D-052), set in the regular app, where there's a keyboard. */
export function MonthGoals({ stats }: { stats: LibraryStats }) {
  const { preferences } = usePreferences();
  const set = GOALS.filter((goal) => preferences.goals[goal.key] > 0);
  if (!set.length) return null;
  return (
    <Panel title="This month's goals" select>
      <ul className="bp-goals">
        {set.map((goal) => {
          const value = goal.unit === "items" ? stats.finishedMonth : stats.month[goal.series!] / 3600;
          const target = preferences.goals[goal.key];
          const shown = goal.unit === "items" ? value.toLocaleString() : value > 0 && value < 1 ? "<1" : Math.floor(value).toLocaleString();
          return (
            <li key={goal.key}>
              <span>{goal.label}</span>
              <Meter value={value / target} color={SERIES.find((series) => series.key === goal.series)?.color} label={`${goal.label}: ${Math.round(Math.min(1, value / target) * 100)}%`} />
              <b>
                {shown} / {target}
                {goal.unit === "hours" ? " h" : ""}
                {value >= target && <i className="bp-mark check" aria-label="Reached" />}
              </b>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Which year the calendar shows. */
export const useYear = () => useState(() => new Date().getFullYear());
