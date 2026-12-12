import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { api, type OnlineJob, type TransferStats, type TransferTask } from "./api";
import { useImporter } from "./importer";
import { usePreferences } from "./preferences";
import { createStore, useStore } from "./store";

/**
 * What's coming in (D-217, D-218), for the bar at the bottom and the Downloads & imports page: the
 * link queue, the download speed (read every second while someone's looking), and the disks.
 */

/** The link queue, kept fresh by the core's `online-queue` events. */
export function useOnlineQueue(): OnlineJob[] {
  const queryClient = useQueryClient();
  const queue = useQuery({ queryKey: ["online-queue"], queryFn: api.onlineQueue });
  useEffect(() => {
    const stop = listen<OnlineJob[]>("online-queue", ({ payload }) => queryClient.setQueryData(["online-queue"], payload));
    return () => void stop.then((off) => off());
  }, [queryClient]);
  return queue.data ?? [];
}

/** Other work coming in (D-272): LaunchBox's database and the like, kept fresh by `transfers-tasks`. */
function useTransferTasks(): TransferTask[] {
  const queryClient = useQueryClient();
  const tasks = useQuery({ queryKey: ["transfer-tasks"], queryFn: api.transfersTasks });
  useEffect(() => {
    const stop = listen<TransferTask[]>("transfers-tasks", ({ payload }) => queryClient.setQueryData(["transfer-tasks"], payload));
    return () => void stop.then((off) => off());
  }, [queryClient]);
  return tasks.data ?? [];
}

const isRunning = (job: OnlineJob) => job.state === "pending" || job.state === "working";

/** What's coming in now: link jobs waiting or working, and files being imported, with how far along. */
export function useIncoming() {
  const jobs = useOnlineQueue();
  const importer = useImporter();
  const tasks = useTransferTasks();
  const links = jobs.filter(isRunning);
  const files = importer.jobs.filter((job) => job.phase === "scanning" || job.phase === "importing");
  const working = links.filter((job) => job.state === "working" && job.action === "download");
  const parts = [
    ...links.map((job) => (job.state === "working" ? (job.progress ?? 0) : 0)),
    ...files.map((job) => (job.total > 0 ? job.processed / job.total : 0)),
    ...tasks.map((task) => task.fraction ?? 0),
  ];
  const fraction = parts.length ? parts.reduce((sum, part) => sum + part, 0) / parts.length : 0;
  return { jobs, links, files, tasks, working, count: links.length + files.length + tasks.length, fraction };
}

// ---------------------------------------------------------------------------------------------
// Download speed: one sampler for everyone, read every second while anyone uses it.

export interface SpeedSample {
  at: number;
  /** Bytes a second. */
  speed: number;
}

/** The seconds of speed the graph keeps. */
export const SPEED_WINDOW = 90;

interface Speed {
  samples: SpeedSample[];
  stats: TransferStats | null;
  /** The fastest second since Digitify started. */
  peak: number;
}

const speed = createStore<Speed>({ samples: [], stats: null, peak: 0 });
let last: { at: number; downloaded: number } | null = null;
let users = 0;
let timer = 0;
function tick() {
  void api
    .transfersStats()
    .then((stats) => {
      const at = Date.now();
      let { samples, peak } = speed.get();
      if (last) {
        const seconds = Math.max(0.25, (at - last.at) / 1000);
        const now = Math.max(0, (stats.downloaded - last.downloaded) / seconds);
        samples = [...samples, { at, speed: now }].slice(-SPEED_WINDOW);
        peak = Math.max(peak, now);
      }
      last = { at, downloaded: stats.downloaded };
      speed.set({ samples, stats, peak });
    })
    .catch(() => undefined);
}

/** Read again at once (after Pause or a new limit). */
export const refreshSpeed = tick;

/** The download speed and its last minute and a half, read every second while `active`. */
export function useSpeed(active: boolean): Speed {
  useEffect(() => {
    if (!active) return;
    users += 1;
    if (users === 1) {
      tick();
      timer = window.setInterval(tick, 1000);
    }
    return () => {
      users -= 1;
      if (users === 0) {
        window.clearInterval(timer);
        // A gap isn't a second: the next reading starts afresh.
        last = null;
      }
    };
  }, [active]);
  return useStore(speed);
}

/** The disks, the library's marked; looked at again every two minutes (every few seconds on the page). */
export function useDisks(often = false) {
  return useQuery({ queryKey: ["storage-disks"], queryFn: api.storageDisks, refetchInterval: often ? 8_000 : 120_000, staleTime: often ? 4_000 : 60_000 });
}

/** Gives the core the download speed limit (D-218), at start and as it changes. */
export function DownloadLimitSync() {
  const { preferences } = usePreferences();
  const limit = preferences.downloadLimit;
  useEffect(() => {
    void api.transfersSetLimit(limit).catch(() => undefined);
  }, [limit]);
  return null;
}

/** "3.4 MB/s". */
export function rate(bytesPerSecond: number): string {
  if (bytesPerSecond < 1024) return `${Math.round(bytesPerSecond)} B/s`;
  const units = ["KB/s", "MB/s", "GB/s"];
  let value = bytesPerSecond / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
