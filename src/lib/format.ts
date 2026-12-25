const FORMAT_LABELS: Record<string, string> = {
  epub: "EPUB",
  pdf: "PDF",
  mobi: "MOBI",
  azw: "AZW",
  azw3: "AZW3",
  fb2: "FB2",
  cbz: "CBZ",
  cbr: "CBR",
  cb7: "CB7",
  cbt: "CBT",
  images: "Page images",
  mkv: "MKV",
  mp4: "MP4",
  m4v: "M4V",
  mov: "MOV",
  avi: "AVI",
  webm: "WebM",
  wmv: "WMV",
  mpg: "MPEG",
  mpeg: "MPEG",
  ts: "TS",
  m2ts: "M2TS",
  ogv: "OGV",
  flv: "FLV",
  mp3: "MP3",
  flac: "FLAC",
  wav: "WAV",
  m4a: "M4A",
  aac: "AAC",
  ogg: "Ogg",
  oga: "Ogg",
  opus: "Opus",
  wma: "WMA",
  aiff: "AIFF",
  aif: "AIFF",
  ape: "APE",
  wv: "WavPack",
  dsf: "DSD",
  hardcover: "Hardcover",
  paperback: "Paperback",
  "mass-market": "Mass-market paperback",
  "box-set": "Box set",
  "single-issue": "Single issue",
  tpb: "Trade paperback",
  omnibus: "Omnibus",
  tankobon: "Tankōbon",
  dvd: "DVD",
  bluray: "Blu-ray",
  "uhd-bluray": "4K Blu-ray",
  "bluray-3d": "3D Blu-ray",
  vhs: "VHS",
  laserdisc: "LaserDisc",
  print: "Print",
  album: "Photo album",
  cd: "CD",
  vinyl: "Vinyl",
  cassette: "Cassette",
  sacd: "SACD",
  other: "Other",
};

export function formatLabel(code: string | null | undefined): string {
  if (!code) return "Unknown format";
  return FORMAT_LABELS[code] ?? code.toUpperCase();
}

export const ROLE_LABELS: Record<string, string> = {
  author: "Author",
  writer: "Writer",
  artist: "Artist",
  director: "Director",
  photographer: "Photographer",
  creator: "Creator",
};

/**
 * A picture file to choose (a cover, an icon, a background, a profile picture, a book's pages): the
 * kinds the core reads, TIF too (D-252), in every file dialog alike.
 */
export const PICTURE_FILES = { name: "Pictures", extensions: ["jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff"] };

/**
 * A place in what's playing, as "m:ss", or "h:mm:ss" from an hour (D-252): every player, Now playing
 * and the seek bars read the same. Blank when unknown.
 */
export function clock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

/** A length in milliseconds, as a clock (to the nearest second); blank when unknown or none. */
export function duration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "";
  return clock(Math.round(ms / 1000));
}

export function longDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "";
  // A short clip, in seconds: never "0 min".
  if (seconds < 60) return `${Math.max(1, Math.floor(seconds))} s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function bytes(size: number | null | undefined): string {
  if (size == null) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

/** A day as the system writes it: "Dec 8, 2026", or with `month` "long" "December 8, 2026"; blank when unknown. */
export function date(iso: string | null | undefined, month: "short" | "long" = "short"): string {
  if (!iso) return "";
  // Date-only values ("2024-05-01") are calendar dates, not UTC midnight.
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const parsed = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(iso);
  return Number.isNaN(parsed.getTime())
    ? iso
    : parsed.toLocaleDateString(undefined, { year: "numeric", month, day: "numeric" });
}

/** Local date and time from `YYYY-MM-DDTHH:MM:SS` (no time zone). */
export function dateTime(local: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(local);
  if (!parts) return local;
  const [, y, mo, d, h, mi, s] = parts.map(Number);
  return new Date(y, mo - 1, d, h, mi, s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A file's folder, from its path (either slash); a path with no folder stays as it is (D-310). */
export function folderOf(path: string): string {
  return path.replace(/[\\/][^\\/]*$/, "") || path;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}
