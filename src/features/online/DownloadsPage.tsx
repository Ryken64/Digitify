import { useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { Link, useNavigate } from "@tanstack/react-router";
import { DropdownMenu } from "radix-ui";
import {
  Ban,
  Check,
  ChevronDown,
  CircleCheck,
  Cloud,
  Download,
  Eye,
  Folder,
  FolderInput,
  Gauge,
  HardDrive,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  TriangleAlert,
  Usb,
  X,
} from "lucide-react";
import { api, errorText, type DiskInfo, type DiskUsage, type HistoryEntry, type OnlineJob } from "../../lib/api";
import { bytes, plural } from "../../lib/format";
import { useImporter } from "../../lib/importer";
import { DOWNLOAD_LIMITS, usePreferences } from "../../lib/preferences";
import { useCategories } from "../../lib/queries";
import { rate, refreshSpeed, SPEED_WINDOW, useDisks, useIncoming, useSpeed, type SpeedSample } from "../../lib/transfers";
import { BackButton } from "../../components/BackButton";
import { AddMenu } from "../../components/AddMenu";
import { addProgramGame } from "../arcade/shared";
import { JobIcon, jobText } from "./ImportUrl";

/**
 * Downloads and imports (D-218), a page of its own as a launcher's Downloads: what's coming in from
 * links and files (paused and limited as chosen), how fast, the computer's disks and how much of them
 * is Digitify's, the watched folders, and the history of what came in. Opened from the bar at the
 * bottom (D-217); Add has Home's ways in. All of it on one screen (D-224): each part scrolls on its
 * own, the page doesn't.
 */
export function DownloadsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const incoming = useIncoming();
  const speed = useSpeed(true);
  const disks = useDisks(true);
  const [error, setError] = useState<string | null>(null);
  const downloads = incoming.links.filter((job) => job.action === "download");
  const paused = speed.stats?.paused ?? false;
  const libraryDisk = disks.data?.find((disk) => disk.library);
  const act = async (run: () => Promise<unknown>) => {
    setError(null);
    try {
      await run();
      await queryClient.invalidateQueries({ queryKey: ["import-history"] });
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  return (
    <div className="page downloads-page">
      <div className="page-header">
        <div className="title-row">
          <BackButton />
          <span className="title-badge">
            <Download size={26} strokeWidth={2.2} aria-hidden />
          </span>
          <div>
            <h1 className="display">Downloads and imports</h1>
            <div className="count">
              {incoming.count ? `${plural(incoming.count, "thing")} coming in${paused && downloads.length ? " · downloads paused" : ""}` : "Nothing coming in right now"}
            </div>
          </div>
        </div>
        <div className="header-actions">
          {(downloads.length > 0 || paused) && (
            <button
              type="button"
              className={`btn${paused ? " btn-primary" : ""}`}
              onClick={() =>
                void act(async () => {
                  await api.onlinePause(!paused);
                  refreshSpeed();
                })
              }
            >
              {paused ? <Play size={16} strokeWidth={2.6} aria-hidden /> : <Pause size={16} strokeWidth={2.6} aria-hidden />} {paused ? "Resume downloads" : "Pause downloads"}
            </button>
          )}
          <SpeedLimit />
          <AddMenu
            align="end"
            onAddGame={() =>
              void addProgramGame(preferences.arcade.downloadCovers).then(
                (id) => id != null && void navigate({ to: "/arcade", search: { game: id } }),
                () => void navigate({ to: "/arcade" }),
              )
            }
          >
            <button type="button" className="btn btn-primary">
              <Plus size={17} strokeWidth={2.6} aria-hidden /> Add
            </button>
          </AddMenu>
        </div>
      </div>

      {libraryDisk?.low && (
        <div className="downloads-warning" role="alert">
          <TriangleAlert size={18} aria-hidden />
          <span>
            <strong>{libraryDisk.label} is running out of room:</strong> {bytes(libraryDisk.available)} left. Your library is there, so imports copied into it and downloads go
            there too; make some room, or import without copying.
          </span>
        </div>
      )}

      {error && <div className="dialog-error downloads-error">{error}</div>}
      {/* Speed and Storage above; what's coming in, then the watched folders and the history (D-224). */}
      <div className="downloads-board">
        <SpeedPanel samples={speed.samples} now={speed.samples.at(-1)?.speed ?? 0} peak={speed.peak} downloaded={speed.stats?.downloaded ?? 0} limit={speed.stats?.limit ?? 0} />
        <StoragePanel disks={disks.data} />
        <NowPanel paused={paused} onAct={act} />
        <div className="downloads-side">
          <WatchedPanel />
          <HistoryPanel onAct={act} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Speed

/** The speed limit (D-218): none, or one of a few; a direct download keeps to it at once, yt-dlp's as they start. */
function SpeedLimit() {
  const { preferences, update } = usePreferences();
  const limit = preferences.downloadLimit;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className={`btn${limit ? " glow-when-on" : ""}`} aria-pressed={limit > 0} title="The most downloads take together">
          <Gauge size={16} strokeWidth={2.6} aria-hidden /> {limit ? `Limit: ${rate(limit)}` : "Speed limit"} <ChevronDown size={14} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" sideOffset={8}>
          <DropdownMenu.Label className="menu-label">Download speed limit</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={String(limit)}
            onValueChange={(value) => {
              update({ downloadLimit: Number(value) });
              window.setTimeout(refreshSpeed, 200);
            }}
          >
            {DOWNLOAD_LIMITS.map((value) => (
              <DropdownMenu.RadioItem key={value} value={String(value)} className="menu-item">
                <span className="menu-check">{value === limit && <Check size={15} aria-hidden />}</span>
                {value ? rate(value) : "No limit"}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <p className="menu-hint">A download from yt-dlp takes a new limit as it starts.</p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const MB = 1024 * 1024;
/** The tops the graph's scale takes, in bytes a second: round in the units it's shown in. */
const TOPS = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].map((n) => n * MB);

/** The graph's top: the first round speed above the fastest second shown, with some room. */
function niceTop(value: number): number {
  const v = value * 1.15;
  return TOPS.find((top) => top >= v) ?? TOPS[TOPS.length - 1];
}

const GRAPH_W = 600;
const GRAPH_H = 150;

/** Download speed (D-218): now, at its fastest, and what came in, over its last minute and a half. */
function SpeedPanel({ samples, now, peak, downloaded, limit }: { samples: SpeedSample[]; now: number; peak: number; downloaded: number; limit: number }) {
  const [hover, setHover] = useState<number | null>(null);
  // The last minute and a half, at the right; empty seconds before the first reading.
  const points = useMemo(() => {
    const padded: (SpeedSample | null)[] = [...Array<null>(Math.max(0, SPEED_WINDOW - samples.length)).fill(null), ...samples];
    return padded;
  }, [samples]);
  const top = niceTop(Math.max(...samples.map((s) => s.speed), limit && limit < peak * 4 ? limit : 0, 0));
  const x = (i: number) => (i / (SPEED_WINDOW - 1)) * GRAPH_W;
  const y = (v: number) => GRAPH_H - (Math.min(v, top) / top) * (GRAPH_H - 6);
  const firstReal = points.findIndex(Boolean);
  const line = firstReal < 0 ? "" : points.map((p, i) => (p ? `${i === firstReal ? "M" : "L"}${x(i).toFixed(1)},${y(p.speed).toFixed(1)}` : "")).join("");
  const area = firstReal < 0 ? "" : `${line}L${x(SPEED_WINDOW - 1)},${GRAPH_H}L${x(firstReal)},${GRAPH_H}Z`;
  const point = hover != null ? points[hover] : null;
  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const i = Math.round(((event.clientX - box.left) / box.width) * (SPEED_WINDOW - 1));
    setHover(Math.max(0, Math.min(SPEED_WINDOW - 1, i)));
  };
  return (
    <section className="panel downloads-speed" aria-label="Download speed">
      <header className="downloads-panel-head">
        <h2>Download speed</h2>
        {limit > 0 && (
          <span className="downloads-chip" title="Set with Speed limit">
            <Gauge size={13} aria-hidden /> Limit {rate(limit)}
          </span>
        )}
      </header>
      <div className="downloads-speed-figures">
        <div className="downloads-speed-now">
          <strong>{rate(now)}</strong>
          <small>now</small>
        </div>
        <dl>
          <div>
            <dt>Fastest</dt>
            <dd>{rate(peak)}</dd>
          </div>
          <div>
            <dt>Downloaded</dt>
            <dd>{bytes(downloaded) || "0 B"}</dd>
          </div>
        </dl>
      </div>
      <div className="downloads-graph">
        <svg viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`} preserveAspectRatio="none" role="img" aria-label={`Download speed over the last ${SPEED_WINDOW} seconds; now ${rate(now)}`} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          <defs>
            <linearGradient id="downloads-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-bright)" stopOpacity="0.38" />
              <stop offset="100%" stopColor="var(--accent-bright)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} className="downloads-grid" x1={0} x2={GRAPH_W} y1={y(top * f)} y2={y(top * f)} vectorEffect="non-scaling-stroke" />
          ))}
          {limit > 0 && limit <= top && <line className="downloads-limit" x1={0} x2={GRAPH_W} y1={y(limit)} y2={y(limit)} vectorEffect="non-scaling-stroke" />}
          {area && <path d={area} fill="url(#downloads-fill)" />}
          {line && <path d={line} className="downloads-line" vectorEffect="non-scaling-stroke" />}
          {hover != null && <line className="downloads-cross" x1={x(hover)} x2={x(hover)} y1={0} y2={GRAPH_H} vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className="downloads-graph-top">{rate(top)}</span>
        {hover != null && point && (
          <span className="downloads-tip" style={{ left: `${(hover / (SPEED_WINDOW - 1)) * 100}%` }}>
            <strong>{rate(point.speed)}</strong>
            <small>{SPEED_WINDOW - 1 - hover === 0 ? "now" : `${SPEED_WINDOW - 1 - hover} s ago`}</small>
          </span>
        )}
      </div>
      <div className="downloads-graph-axis" aria-hidden>
        <span>{SPEED_WINDOW} s ago</span>
        <span>now</span>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Storage

const USAGE_PARTS: [keyof Omit<DiskUsage, "mount">, string][] = [
  ["library", "Copied into the library"],
  ["linked", "Left where they are"],
  ["artwork", "Covers and thumbnails"],
  ["database", "Catalog"],
  ["backups", "Backups"],
];

const usageTotal = (usage: DiskUsage | undefined) => (usage ? USAGE_PARTS.reduce((sum, [key]) => sum + usage[key], 0) : 0);

/** The computer's disks (D-218): how full each is, how much of it is Digitify's, and the library's. */
function StoragePanel({ disks }: { disks: DiskInfo[] | undefined }) {
  // Counting covers and backups takes a moment: once a minute is plenty.
  const usage = useQuery({ queryKey: ["storage-usage"], queryFn: api.storageUsage, staleTime: 60_000, refetchInterval: 60_000 });
  return (
    <section className="panel downloads-storage" aria-label="Storage">
      <header className="downloads-panel-head">
        <h2>Storage</h2>
        <span className="downloads-legend" aria-hidden>
          <span>
            <i className="swatch digitify" /> Digitify
          </span>
          <span>
            <i className="swatch other" /> Other
          </span>
          <span>
            <i className="swatch free" /> Free
          </span>
        </span>
      </header>
      {!disks ? (
        <p className="muted">Looking at the disks…</p>
      ) : (
        <ul className="downloads-disks downloads-scroll">
          {disks.map((disk) => (
            <DiskRow key={disk.mount} disk={disk} usage={usage.data?.find((u) => u.mount === disk.mount)} counting={usage.isPending} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DiskRow({ disk, usage, counting }: { disk: DiskInfo; usage: DiskUsage | undefined; counting: boolean }) {
  const used = Math.max(0, disk.total - disk.available);
  const mine = Math.min(used, usageTotal(usage));
  const pct = (n: number) => `${disk.total ? (n / disk.total) * 100 : 0}%`;
  const parts = usage ? USAGE_PARTS.filter(([key]) => usage[key] > 0) : [];
  return (
    <li className={`downloads-disk${disk.low ? " low" : ""}`}>
      <div className="downloads-disk-head">
        {disk.removable ? <Usb size={17} aria-hidden /> : <HardDrive size={17} aria-hidden />}
        <strong>{disk.label}</strong>
        {disk.kind !== "unknown" && <span className="downloads-chip quiet">{disk.kind.toUpperCase()}</span>}
        {disk.library && (
          <span className="downloads-chip" title="Your library is here: imports copied into it and downloads go here">
            Library
          </span>
        )}
        <span className="downloads-disk-free">
          {disk.low && <TriangleAlert size={14} aria-hidden />} {bytes(disk.available)} free of {bytes(disk.total)}
        </span>
      </div>
      <div className="downloads-disk-bar" role="img" aria-label={`${disk.label}: ${bytes(mine)} Digitify, ${bytes(used - mine)} other, ${bytes(disk.available)} free`}>
        {mine > 0 && <span className="digitify" style={{ width: pct(mine), minWidth: 4 }} title={`Digitify: ${bytes(mine)}`} />}
        <span className="other" style={{ width: pct(used - mine) }} title={`Other: ${bytes(used - mine)}`} />
      </div>
      {usage && mine > 0 ? (
        <p className="downloads-disk-usage">
          <strong>Digitify {bytes(usageTotal(usage))}</strong>
          {parts.map(([key, label]) => (
            <span key={key}>
              {label} {bytes(usage[key])}
            </span>
          ))}
        </p>
      ) : (
        disk.library && counting && <p className="downloads-disk-usage muted">Counting what Digitify takes…</p>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// What's coming in

function NowPanel({ paused, onAct }: { paused: boolean; onAct: (run: () => Promise<unknown>) => void }) {
  const importer = useImporter();
  const incoming = useIncoming();
  const working = incoming.links.filter((job) => job.state === "working");
  const waiting = incoming.links.filter((job) => job.state === "pending");
  return (
    <section className="panel downloads-now" aria-label="Coming in">
      <header className="downloads-panel-head">
        <h2>Coming in</h2>
        {incoming.links.length > 1 && (
          <button type="button" className="btn btn-ghost" onClick={() => onAct(() => api.onlineCancel(null))}>
            <X size={15} aria-hidden /> Cancel all
          </button>
        )}
      </header>
      {paused && waiting.some((job) => job.action === "download") && (
        <p className="downloads-paused">
          <Pause size={15} aria-hidden /> Downloads are paused; they go on from where they were when resumed.
        </p>
      )}
      {incoming.count === 0 ? (
        <div className="downloads-empty">
          <Download size={22} aria-hidden />
          <p>Nothing's coming in. What you add from links and files shows here as it comes, with its progress.</p>
        </div>
      ) : (
        <ul className="downloads-jobs downloads-scroll">
          {incoming.files.map((job) => (
            <li key={`files-${job.jobId}`} className="downloads-job working">
              <span className="downloads-job-art files" aria-hidden>
                <FolderInput size={20} />
              </span>
              <span className="downloads-job-text">
                <strong>{job.current ?? "Files and folders"}</strong>
                <small>{job.phase === "scanning" ? "Looking through the files" : `Importing ${job.processed.toLocaleString()} of ${job.total.toLocaleString()}`}</small>
                {job.total > 0 && <Progress fraction={job.processed / job.total} />}
              </span>
              <button type="button" className="icon-btn" aria-label="Cancel this import" title="Cancel" onClick={() => importer.cancel(job.jobId)}>
                <X size={15} />
              </button>
            </li>
          ))}
          {[...working, ...waiting].map((job) => (
            <JobRow key={job.id} job={job} paused={paused} onCancel={() => onAct(() => api.onlineCancel(job.id))} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Progress({ fraction }: { fraction: number }) {
  return (
    <span className="progress thin">
      <span style={{ width: `${Math.round(Math.min(1, fraction) * 100)}%` }} />
    </span>
  );
}

function JobRow({ job, paused, onCancel }: { job: OnlineJob; paused: boolean; onCancel: () => void }) {
  const [broken, setBroken] = useState(false);
  const waiting = job.state === "pending";
  const status = waiting ? (paused && job.action === "download" ? "Paused" : "Waiting") : jobText(job);
  return (
    <li className={`downloads-job ${job.state}`}>
      <span className={`downloads-job-art${job.audio ? " square" : ""}`} aria-hidden>
        {job.thumbnail && !broken ? <img src={job.thumbnail} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setBroken(true)} /> : job.action === "download" ? <Download size={20} /> : <Cloud size={20} />}
      </span>
      <span className="downloads-job-text">
        <strong>{job.title}</strong>
        <small>
          {[job.creator, job.service].filter(Boolean).join(" · ")} · {status}
        </small>
        {job.state === "working" && job.action === "download" && <Progress fraction={job.progress ?? 0} />}
      </span>
      <span className="downloads-job-state">{job.state === "working" ? <JobIcon job={job} /> : waiting && paused && job.action === "download" ? <Pause size={15} aria-hidden /> : null}</span>
      <button type="button" className="icon-btn" aria-label={`Cancel ${job.title}`} title="Cancel" onClick={onCancel}>
        <X size={15} />
      </button>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// Watched folders

/** The watched folders (D-060), as they are now: connected or not, and Look now. */
function WatchedPanel() {
  const folders = useQuery({ queryKey: ["watched"], queryFn: api.watchedList, refetchInterval: 30_000 });
  const categories = useCategories();
  const [note, setNote] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const list = folders.data ?? [];
  const look = async () => {
    setLooking(true);
    try {
      const n = await api.watchedLookNow();
      setNote(n === 0 ? "Nothing new in the watched folders." : `Importing ${plural(n, "new file")}…`);
      void folders.refetch();
    } catch (reason) {
      setNote(errorText(reason));
    } finally {
      setLooking(false);
    }
  };
  return (
    <section className="panel downloads-watched" aria-label="Watched folders">
      <header className="downloads-panel-head">
        <h2>Watched folders</h2>
        <span className="downloads-panel-actions">
          {list.length > 0 && (
            <button type="button" className="btn btn-ghost" disabled={looking} onClick={() => void look()}>
              {looking ? <LoaderCircle size={15} className="spin" aria-hidden /> : <Eye size={15} aria-hidden />} Look now
            </button>
          )}
          <Link to="/settings" search={{ tab: "library" }} className="btn btn-ghost">
            <Settings size={15} aria-hidden /> {list.length ? "Manage" : "Watch a folder"}
          </Link>
        </span>
      </header>
      {note && <p className="downloads-note">{note}</p>}
      {list.length === 0 ? (
        <p className="muted">{folders.isPending ? "Loading…" : "No folder is watched. A watched folder's new files come in by themselves, left where they are."}</p>
      ) : (
        <ul className="downloads-folders downloads-scroll">
          {list.map((folder) => (
            <li key={folder.id} className={folder.missing ? "missing" : undefined}>
              <Folder size={17} aria-hidden />
              <span className="downloads-folder-path" title={folder.path}>
                {folder.path}
              </span>
              <span className="downloads-chip quiet">{categories.data?.find((c) => c.key === folder.category)?.name ?? folder.category}</span>
              <span className={`downloads-folder-state${folder.missing ? " off" : ""}`}>
                <i aria-hidden /> {folder.missing ? "Not connected" : "Connected"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// History

const when = (iso: string) => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

/** What a row says under its title. */
function summary(entry: HistoryEntry): string {
  if (entry.kind === "files") {
    const c = entry.counts;
    const parts = [
      `${plural(c.imported ?? 0, "item")} added`,
      c.duplicates ? `${c.duplicates.toLocaleString()} already there` : null,
      c.skipped ? `${c.skipped.toLocaleString()} left out` : null,
      c.failed ? `${c.failed.toLocaleString()} failed` : null,
    ].filter(Boolean);
    const outcome = entry.state === "cancelled" ? "Cancelled" : entry.state === "failed" && !c.imported ? (entry.error ?? "Failed") : parts.join(", ");
    return [entry.detail ? `Into ${entry.detail}` : "Files and folders", outcome].join(" · ");
  }
  const outcome =
    entry.state === "done" ? (entry.action === "download" ? "Downloaded" : "Saved online") : entry.state === "skipped" ? "Already in your library" : entry.state === "cancelled" ? "Cancelled" : (entry.error ?? "Failed");
  return [entry.detail, outcome].filter(Boolean).join(" · ");
}

function StateIcon({ entry }: { entry: HistoryEntry }) {
  switch (entry.state) {
    case "done":
      return entry.kind === "files" ? <FolderInput size={16} color="var(--success)" aria-hidden /> : <CircleCheck size={16} color="var(--success)" aria-hidden />;
    case "skipped":
      return <Check size={16} aria-hidden />;
    case "cancelled":
      return <Ban size={16} aria-hidden />;
    default:
      return <TriangleAlert size={16} color="var(--warning)" aria-hidden />;
  }
}

/** What came in before (D-137), kept until cleared; what failed can be tried again. */
function HistoryPanel({ onAct }: { onAct: (run: () => Promise<unknown>) => void }) {
  const queryClient = useQueryClient();
  const history = useQuery({ queryKey: ["import-history"], queryFn: api.historyList });
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ["import-history"] });
    const stops = [listen("online-queue", refresh), listen("import-progress", refresh), listen("import-history", refresh)];
    return () => stops.forEach((stop) => void stop.then((off) => off()));
  }, [queryClient]);
  const rows = history.data ?? [];
  return (
    <section className="panel downloads-history" aria-label="History">
      <header className="downloads-panel-head">
        <h2>History</h2>
        <button type="button" className="btn btn-ghost" disabled={rows.length === 0} onClick={() => onAct(api.historyClear)} title="Clearing the history doesn't touch your library">
          Clear history
        </button>
      </header>
      {rows.length === 0 ? (
        <p className="muted">{history.isPending ? "Loading…" : "Nothing yet. What you add from links and files shows here."}</p>
      ) : (
        <ul className="online-jobs imports-history downloads-scroll">
          {rows.map((entry) => (
            <li key={entry.id} className={`online-job ${entry.state}`}>
              <StateIcon entry={entry} />
              <span className="online-job-text">
                {entry.itemId != null ? (
                  <Link to="/item/$id" params={{ id: String(entry.itemId) }} className="online-job-title">
                    {entry.title}
                  </Link>
                ) : (
                  <span className="online-job-title">{entry.title}</span>
                )}
                <span className="online-job-status">{summary(entry)}</span>
              </span>
              <span className="muted imports-when">{when(entry.finishedAt)}</span>
              {entry.retry && (
                <button type="button" className="icon-btn" aria-label={`Retry ${entry.title}`} title="Retry" onClick={() => onAct(() => api.historyRetry(entry.id))}>
                  <RotateCcw size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
