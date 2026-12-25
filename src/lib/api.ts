import { invoke as callCore } from "@tauri-apps/api/core";
import { steamShapeOn } from "./gameShape";
import { trackBusy } from "./busy";

/** Every call to the core, watched so a slow one shows "Working…" (D-143). */
function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return trackBusy(command, callCore<T>(command, args));
}

export type Handler = "book" | "comic" | "video" | "audio" | "generic" | "image";
/** The library filter (D-029): with files in the library, or added from a link and played online;
    in Movies & Series, a streaming service's or a copy on your network (D-242). */
export type Ownership = "digital" | "online" | "streaming" | "network" | "game";
/** Pictures' tabs by what a picture is (D-315): a GIF, or any other image. */
export type PictureKind = "image" | "gif";
export type SortKey = "title" | "added" | "year" | "creator" | "rating" | "durationAsc" | "durationDesc" | "takenDesc" | "takenAsc" | "relevance" | "custom";
export type ImportMode = "reference" | "copy";
/** What renaming the copies did (D-195): items renamed, and those whose files were in use. */
export interface CopiesReport {
  renamed: number;
  inUse: number;
}

interface NamedRef {
  id: number;
  name: string;
}

export interface AppStatus {
  version: string;
  libraryPath: string | null;
  libraryOpen: boolean;
  libraryError: string | null;
  cloudSync: string | null;
  suggestedPath: string;
  preferences: unknown;
}

export interface Category {
  id: number;
  key: string;
  name: string;
  icon: string;
  color: string | null;
  handler: Handler;
  sortOrder: number;
  isHidden: boolean;
  isBuiltin: boolean;
  itemCount: number;
  /** Kind-specific settings, such as `readingDirection` for comics. */
  settings: { readingDirection?: "ltr" | "rtl" } & Record<string, unknown>;
}

export interface ItemCard {
  id: number;
  title: string;
  subtitle: string | null;
  year: number | null;
  category: string;
  handler: Handler;
  coverKey: string | null;
  coverColor: string | null;
  isFavorite: boolean;
  formats: string[];
  hasPhysical: boolean;
  hasDigital: boolean;
  missing: boolean;
  progress: number | null;
  /** The item's own cover shape, when it has one (otherwise the default for its kind). */
  coverShape: SaidShape | null;
  /** Imported from a link and not downloaded: it plays online only (D-028). */
  online: boolean;
  /** The service it came from (YouTube, YouTube Music, Spotify, SoundCloud), for its tag. */
  source: string | null;
  /** A film's disc format (`dvd`, `bluray`, `uhd-bluray`, `bluray-3d`), for the case band. */
  discFormat: string | null;
  /** A photo's own proportions (width / height), so it's drawn whole at any height (D-073). */
  aspect?: number | null;
  /** `series` for a series in Movies & Series; anything else there is a movie (D-174). */
  kind?: string | null;
  /** Finished: watched, read, or marked so (D-178). */
  completed?: boolean;
  /** How its cover is framed, when adjusted (D-184). */
  coverView?: CoverView | null;
  /** A Movies & Series link (D-241): a streaming service's (opens in the browser), or a network copy (plays here from a server on the local network). */
  link?: FilmLinkKind | null;
  /** A game's clip or screenshot, linked to its game (D-295): selected only in Game Clips and Game Screenshots, never removed while linked. */
  gameMedia?: boolean;
  /** Set when this stands for a collection among a view's items (D-030); its id is then negative. */
  collection?: {
    id: number;
    covers: TileCover[];
    itemCount: number;
    childCount: number;
    /** Music's playlists and artists, drawn as collections in every view (D-185): square, their kind's
     *  badge, and they open their own page (`key`: a playlist's id or an artist's name). */
    set?: { kind: "playlist" | "artist"; key: string };
    /** A game's own collection of clips or screenshots (D-274), kept by Digitify. */
    game?: number | null;
  };
}

/** Where an item imported from a link lives (D-028). */
export interface OnlineSource {
  /** youtube, spotify, soundcloud, web, or another site yt-dlp knows (vimeo, bandcamp…, D-133). */
  provider: string;
  service: string;
  kind: "video" | "track" | "playlist" | "album" | "file";
  externalId: string;
  url: string;
  /** A copy is in the library (available offline); otherwise it needs a connection. */
  downloaded: boolean;
}

/** One thing a pasted link holds. */
export interface OnlineEntry {
  provider: string;
  service: string;
  kind: string;
  externalId: string;
  url: string;
  title: string;
  creator: string | null;
  durationSec: number | null;
  thumbnail: string | null;
  audio: boolean;
  /** It can be downloaded (directly, or through yt-dlp); otherwise it can only be an online item. */
  downloadable: boolean;
  download: string | null;
  /** Downloaded through yt-dlp (D-133): its quality and format can be chosen. */
  ytdlp: boolean;
  /** A live stream: saved as an online item until it's over. */
  live: boolean;
  available: boolean;
  reason: string | null;
  /** The library item it already is. */
  existing: number | null;
  /** In Music's menu, a song of yours with the same name and artist (D-372): maybe the same one. */
  maybe?: { itemId: number; title: string; artist: string | null } | null;
}

export interface OnlinePreview {
  provider: string;
  service: string;
  kind: string;
  collection: boolean;
  title: string;
  creator: string | null;
  thumbnail: string | null;
  audio: boolean;
  entries: OnlineEntry[];
  notes: string[];
}

interface OnlineImportRequest {
  entries: OnlineEntry[];
  musicCategory: string;
  videoCategory: string;
  download: boolean;
  playlistName: string | null;
  /** A collection in Videos for the videos (D-146). */
  collectionName?: string | null;
  /** A playlist of yours for the songs, in place of a name (D-372). */
  playlistId?: number | null;
  /** A collection of Videos for the videos, in place of a name (D-372). */
  collectionId?: number | null;
  quality: DownloadQuality;
}

/** How yt-dlp downloads (D-133): the tallest picture wanted, the video's format, the sound's format. */
export interface DownloadQuality {
  video: "best" | "2160" | "1440" | "1080" | "720" | "480";
  container: "mkv" | "mp4";
  audio: "mp3" | "m4a" | "original";
}

/** A series in Movies & Series that videos can join as episodes (D-135). */
/** What videos added to Movies & Series become (D-229): each a movie (no series), or a series' episodes. */
export interface FilmsChoice {
  series: { existing: number | null; name: string | null; season: number } | null;
}
/** What the files picked for Movies & Series look like: how many videos, all named as episodes, the series they name. */
interface FilmsGuess {
  videos: number;
  episodes: boolean;
  series: string | null;
}

interface FilmSeries {
  id: number;
  title: string;
  coverKey: string | null;
  episodes: number;
  lastSeason: number;
}

/** One line of the imports history (D-137): an entry from a link, or one import of files. */
/** One of a History group's items or games (D-246): its cover, and whether it's still there. */
interface HistoryMember {
  id: number;
  title: string;
  cover: string | null;
  present: boolean;
}

export interface HistoryEntry {
  id: number;
  /** Since D-246 also a movie's or series' link, games that came to Arcade, what was there before, and removals. */
  kind: "link" | "files" | "film" | "games" | "items" | "removed" | "tool";
  area: "library" | "arcade";
  title: string;
  /** Links: the service. Files: the category they went into. Games: their view. Removed: the category or view. */
  detail: string | null;
  /** Links: download or link. Film: streaming, network or episodes. Games: found, program or earlier.
      Items: earlier. Removed: removed, gone or forgot. */
  action: string | null;
  state: "done" | "skipped" | "failed" | "cancelled";
  error: string | null;
  itemId: number | null;
  /** A game's entry, while the game is still in Arcade. */
  gameId: number | null;
  counts: { total?: number; imported?: number; duplicates?: number; skipped?: number; failed?: number; count?: number; episodes?: number; series?: boolean };
  members: HistoryMember[];
  cover: string | null;
  retry: boolean;
  finishedAt: string;
}

/** The yt-dlp Digitify runs (D-133): shipped with the app, or updated from Settings. */
interface YtDlpStatus {
  available: boolean;
  version: string | null;
  shippedVersion: string | null;
  updated: boolean;
  deno: boolean;
  ffmpeg: boolean;
}

interface LibraryRefreshReport {
  newFiles: number;
  updated: number;
  missing: number;
  found: number;
  failed: number;
}

export interface OnlineJob {
  id: number;
  batch: number;
  title: string;
  creator: string | null;
  service: string;
  audio: boolean;
  action: "download" | "link";
  state: "pending" | "working" | "done" | "skipped" | "failed" | "cancelled";
  progress: number | null;
  error: string | null;
  itemId: number | null;
  /** The online-only item this download takes the place of. */
  replaces: number | null;
  /** The service's picture of it (D-218). */
  thumbnail: string | null;
}

/** What's coming in, measured (D-218). */
/** Other work coming in (D-272): LaunchBox's database and the like, with how far along. */
export interface TransferTask {
  id: string;
  title: string;
  detail: string;
  fraction: number | null;
}

export interface TransferStats {
  /** Bytes downloaded since Digitify started: read every second for the speed. */
  downloaded: number;
  /** The speed limit in bytes a second; 0 for none. */
  limit: number;
  paused: boolean;
}

/** A disk of this computer (D-218). */
export interface DiskInfo {
  label: string;
  mount: string;
  kind: "ssd" | "hdd" | "unknown";
  removable: boolean;
  total: number;
  available: number;
  /** The library, and so imports and downloads, is on it. */
  library: boolean;
  /** Little room left: under 10 GB, or under 5% and 50 GB. */
  low: boolean;
}

/** What Digitify takes on one disk (D-218), in bytes. */
export interface DiskUsage {
  mount: string;
  /** Media copied into the library. */
  library: number;
  /** Files left where they are. */
  linked: number;
  /** Covers, thumbnails and previews. */
  artwork: number;
  database: number;
  backups: number;
}

export interface OnlineKeysStatus {
  youtube: boolean;
  spotify: boolean;
  soundcloud: boolean;
}

/** Music as square covers or round CDs; videos as vertical posters or horizontal frames (Movies & Series: vertical only). */
export type CoverShape = "square" | "disc" | "poster" | "landscape";

/** The shape an item says it has: the one it was given, or `tall`, a vertical video that was given none (D-403). */
export type SaidShape = CoverShape | "tall";

/** What an item's own details say of its cover's shape, as the core says it of its card. */
export function saidShape(metadata: unknown): SaidShape | null {
  const { coverShape, width, height } = (metadata ?? {}) as { coverShape?: CoverShape; width?: number; height?: number };
  return coverShape ?? (width && height && height > width ? "tall" : null);
}

/** Seconds spent reading, watching and listening. */
export interface ActivityTime {
  read: number;
  watch: number;
  listen: number;
  /** Arcade's games (D-041). */
  play: number;
}

interface NamedCount {
  key: string;
  name: string;
  count: number;
}

/** Home's statistics (Phase 5). */
export interface LibraryStats {
  month: ActivityTime;
  year: ActivityTime;
  since: string | null;
  days: (ActivityTime & { day: string })[];
  finishedMonth: number;
  finishedYear: number;
  inProgress: number;
  playsMonth: number;
  topArtists: NamedCount[];
  /** Most played games this year; `count` is minutes (D-041). */
  topGames: NamedCount[];
  /** Days in a row with any activity, and the longest run (D-052). */
  streak: number;
  bestStreak: number;
  categories: NamedCount[];
}

/** What to offer to continue when the app opens (D-068). */
export type Resume = { kind: "item"; card: ItemCard } | { kind: "game"; id: number; title: string };

/** A day of the activity calendar (D-067). */
interface CalendarDay {
  day: string;
  seconds: number;
}

/** Your week (D-164): the last seven days, today included; times in seconds, top lists' `count` in
 *  minutes (artists: plays). */
export interface WeekReview {
  start: string;
  end: string;
  read: number;
  watch: number;
  listen: number;
  play: number;
  /** All the time of the seven days before. */
  previous: number;
  daysActive: number;
  days: CalendarDay[];
  finished: number;
  added: number;
  games: number;
  items: number;
  tracks: number;
  bestDay: [string, number] | null;
  topGames: NamedCount[];
  topItems: NamedCount[];
  topArtists: NamedCount[];
}

/** Your year in Digitify (D-065); times in seconds, top lists' `count` in minutes (artists: plays). */
export interface YearReview {
  year: number;
  read: number;
  watch: number;
  listen: number;
  play: number;
  finished: number;
  added: number;
  daysActive: number;
  longestStreak: number;
  bestMonth: [number, number] | null;
  bestDay: [string, number] | null;
  topGames: NamedCount[];
  topItems: NamedCount[];
  topArtists: NamedCount[];
}

/** The profile's level (D-183): XP from time, finishing, achievements and ratings. */
export interface ProfileLevel {
  level: number;
  xp: number;
  into: number;
  step: number;
  time: number;
  finished: number;
  achievements: number;
  ratings: number;
}
interface RatedEntry {
  kind: "item" | "game";
  id: number;
  title: string;
  rating: number;
  coverKey: string | null;
  place: string;
  /** Its cover as framed (D-184, D-197). */
  coverView?: CoverView | null;
}
interface TopTrack {
  id: number;
  title: string;
  artist: string | null;
  coverKey: string | null;
  plays: number;
  /** Its cover as framed (D-184, D-197). */
  coverView?: CoverView | null;
}
export interface ProfileExtras {
  level: ProfileLevel;
  ratings: RatedEntry[];
  topTracks: TopTrack[];
}

/** An achievement (D-066); `new` when this check just reached it. */
export interface Achievement {
  key: string;
  title: string;
  description: string;
  progress: number;
  goal: number;
  unlockedAt: string | null;
  new: boolean;
}

/** The detailed view's extra lines for an item (Phase 5). */
export interface Blurb {
  id: number;
  description: string | null;
  facts: string[];
}

export interface QueryParams {
  /** Books' kinds (D-183): `book`, `comic` or `manga`. */
  kind?: string | null;
  category?: string | null;
  /** A collection and everything inside it. */
  collection?: number | null;
  search?: string | null;
  favorites?: boolean;
  ownership?: Ownership | null;
  sort?: SortKey | null;
  /** The view a custom order belongs to, for `sort: "custom"`. */
  custom?: string | null;
  /** Only items of this kind of category (photos for the image viewer, D-033). */
  handler?: Handler | null;
  /** How far along (D-051): Surprise me looks at what isn't finished (D-163). */
  progress?: "unstarted" | "inProgress" | "finished" | null;
  /** Online media after the rest (D-189), as Music and Videos always have it. */
  onlineLast?: boolean;
  /** Only what may be selected in the view (Select all): a game's clips and screenshots only in their own tabs (D-295). */
  selectable?: boolean;
  offset: number;
  limit: number;
}

/** How automatic backups went last (D-056). */
export interface AutoBackupStatus {
  last: string | null;
  missingFolder: string | null;
  error: string | null;
}

/** A file in the library check (D-057). */
export interface CheckedFile {
  itemId: number;
  title: string;
  category: string;
  path: string;
  size: number | null;
}

export interface LibraryCheck {
  missing: CheckedFile[];
}

/** One of the same thing in the library more than once (D-268). */
interface Duplicate {
  itemId: number;
  title: string;
  category: string;
  handler: Handler;
  path: string;
  size: number | null;
  /** A copy in the library's own folder: it goes to the Recycle Bin with the item. */
  managed: boolean;
  missing: boolean;
  coverKey: string | null;
  addedAt: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  artist: string | null;
}

/** The same file (identical), the same picture at another size or format, or the same song in two files. */
export interface DuplicateGroup {
  kind: "identical" | "picture" | "song";
  items: Duplicate[];
  /** The one suggested to keep. */
  keep: number;
}

/** A folder whose new files are imported by themselves (D-060). */
interface WatchedFolder {
  id: number;
  path: string;
  category: string;
  missing: boolean;
  /** Looked at every two minutes, else paused (D-285). */
  enabled: boolean;
  lookedAt: string | null;
  /** How many files in the library are from it. */
  files: number;
}

interface QueryResult {
  total: number;
  offset: number;
  items: ItemCard[];
  elapsedMs: number;
}

export interface TileCover {
  key: string;
  color: string | null;
  handler: Handler;
  /** Its category, own cover shape and a photo's proportions (D-127), for its shape on a tile. */
  category?: string | null;
  coverShape?: SaidShape | null;
  aspect?: number | null;
  /** A GIF's item, so it moves on the tile (D-183). */
  gif?: number | null;
  /** A game's box shape (width ÷ height), kept on Arcade's tile (D-183). */
  box?: number | null;
  /** A game's cover of another shape than its box shows whole in Big Picture, as in Arcade (D-398). */
  whole?: boolean;
  /** How the item's cover is framed (D-184), shown the same on Home's shortcuts (D-185). */
  view?: CoverView | null;
}

export interface Dashboard {
  featured: ItemCard | null;
  continueItems: ItemCard[];
  /** Films and series in progress. */
  continueWatching: ItemCard[];
  /** The next volume of series lately finished (D-050). */
  nextVolumes: ItemCard[];
  /** "Because you liked …" (D-064). */
  because: { seed: ItemCard; items: ItemCard[] } | null;
  recent: ItemCard[];
  recentlyOpened: ItemCard[];
  favorites: ItemCard[];
  categories: Category[];
  totals: { items: number; physical: number; digital: number; missingFiles: number };
  /** Up to three recent covers per category key, plus `all` and `favorites`. */
  tileCovers: Record<string, TileCover[]>;
}

/** Where ambient music comes from when it isn't the built-in theme. */
export type MusicSource =
  | { kind: "file"; path: string }
  | { kind: "folder"; path: string }
  | { kind: "item"; id: number; title: string };

interface AmbientPlaylist {
  generation: number;
  tracks: { id: number; title: string; artist: string | null }[];
  unavailable: number;
  truncated: boolean;
}

/** A page-based item opened for reading (comic archives, folders of images, PDFs). */
export interface ReaderBook {
  kind: "pages";
  itemId: number;
  versionId: number;
  title: string;
  direction: "ltr" | "rtl";
  /** Pixel sizes (points for PDFs): the reader lays pages out before they load. */
  pages: { width: number; height: number }[];
  /** Where reading stopped last time. */
  position: number;
  chapters: Chapter[];
}

/** A chapter of a page-based book (D-019): detected, from a PDF outline, or the reader's own. */
export interface Chapter {
  title: string;
  /** The page it starts on, from 0. */
  page: number;
  depth: number;
}

/** A picture's own proportions (width / height) from its details, as the library reads them (D-178). */
export function photoAspect(metadata: Record<string, unknown> | null | undefined): number | null {
  const width = Number(metadata?.width);
  const height = Number(metadata?.height);
  return width > 0 && height > 0 ? Math.max(0.4, Math.min(2.6, width / height)) : null;
}

export interface SeriesEntry {
  id: number;
  title: string;
  coverKey: string | null;
  /** "Vol. 3" or "#12". */
  label: string | null;
  progress: number | null;
  completed: boolean;
  /** A picture's own proportions (D-178). */
  aspect?: number | null;
  /** Its file's format, so a GIF moves in the row (D-178). */
  format?: string | null;
  /** Its category and kind of media, so its cover has the shape and size it has in the Library (D-256). */
  category?: string | null;
  handler?: Handler | null;
  /** Its own cover shape and framing (D-184, D-256). */
  coverShape?: SaidShape | null;
  coverView?: CoverView | null;
}

/** The volumes of a series in reading order, and where the asked-for item sits. */
export interface Series {
  name: string;
  entries: SeriesEntry[];
  index: number;
}

/** An ebook opened for reading (EPUB, MOBI, AZW3, FB2), laid out by foliate-js. */
export interface Ebook {
  kind: "ebook";
  itemId: number;
  versionId: number;
  title: string;
  fileName: string;
  /** Where reading stopped last time (an EPUB CFI). */
  position: string | null;
}

export type Opened = ReaderBook | Ebook;

/** What's in a disc drive (Phase 4, D-022). */
interface DiscMedia {
  kind: "audio" | "dvd" | "bluray" | "data" | "unknown";
  label: string | null;
  /** "CSS", "AACS" or "BD+" when the disc is copy-protected. */
  protection: string | null;
}

export interface DriveInfo {
  letter: string;
  name: string | null;
  media: DiscMedia | null;
  simulated: boolean;
}

export interface DiscTitle {
  number: number;
  seconds: number;
  chapters: number[];
  audio: string[];
  subtitles: string[];
}

interface DiscTrack {
  number: number;
  title: string | null;
  artist: string | null;
  seconds: number;
  audio: boolean;
}

export type DiscContents =
  | { kind: "audio"; album: string | null; artist: string | null; tracks: DiscTrack[] }
  | { kind: "dvd"; titles: DiscTitle[] }
  | { kind: "bluray"; titles: DiscTitle[] }
  | { kind: "data"; root: string; path: string; entries: { name: string; path: string; dir: boolean; size: number }[] }
  | { kind: "protected"; disc: string; protection: string; message: string }
  | { kind: "empty" };

/** A rip or a disc import running in the background. */
export interface DiscJob {
  id: number;
  letter: string;
  kind: "rip" | "import";
  phase: "reading" | "encoding" | "importing" | "done" | "failed" | "cancelled";
  fraction: number;
  current: string | null;
  warnings: string[];
  error: string | null;
  itemId: number | null;
}

interface RipRequest {
  tracks: number[];
  album: string;
  artist: string | null;
  year: number | null;
  titles: Record<number, string>;
  format: "flac" | "wav";
}

/** A track in the library: its own item with one part (D-027); `id` is the part's. */
export interface Track {
  id: number;
  itemId: number;
  title: string;
  artist: string | null;
  /** The album it came from, kept as a detail. */
  album: string | null;
  number: number | null;
  durationMs: number | null;
  coverKey: string | null;
  favorite: boolean;
  genre: string | null;
  /** How the cover is framed (D-184), shown the same in the players (D-185). */
  coverView?: CoverView | null;
  /** Saved online, not downloaded: a song is never a favorite or in a playlist (D-185, D-247). */
  online?: boolean;
  /** Its own cover shape, disc or square (D-256). */
  coverShape?: SaidShape | null;
}

/** A song's lyrics (D-267): timed lines when they have times, and the words as text. */
export interface Lyrics {
  synced: { time: number; text: string }[] | null;
  plain: string;
  /** A .lrc added in Digitify (D-292), one beside the song, or its tags. */
  source: "added" | "file" | "tags";
}

/** Where a song's lyrics come from, for Edit details (D-292). */
export interface LyricsInfo {
  part: number;
  /** `lrclib`: picked on LRCLIB in Digitify (D-316). */
  source: "added" | "lrclib" | "file" | "tags" | null;
  /** The .lrc's name: the one added, or the one beside the song. */
  name: string | null;
  synced: boolean;
  lines: number;
}

/** Lyrics found on LRCLIB for a song (D-316), before one is picked. */
export interface OnlineLyrics {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  seconds: number | null;
  synced: boolean;
  instrumental: boolean;
  /** Its first lines. */
  preview: string[];
  /** The song's own: its title, artist and length. */
  exact: boolean;
  /** Why it may be another song's. */
  doubt: string | null;
}

/** A .lrc picked for a song, looked over (D-292): why it may be another song's, if it may. */
export interface LrcCheck {
  name: string;
  synced: boolean;
  lines: number;
  doubt: string | null;
}

export interface TrackFilter {
  search?: string;
  artist?: string;
  favorites?: boolean;
  playlist?: number;
  recent?: boolean;
  ids?: number[];
  /** The tracks of these items, in this order. */
  items?: number[];
}

/** A queued track and the file the music player plays for it. */
export interface QueueEntry {
  path: string;
  track: Track;
}

export interface Artist {
  name: string;
  tracks: number;
  /** A few of the artist's songs' covers, for its card (D-185). */
  covers: TileCover[];
}

export interface Playlist {
  id: number;
  name: string;
  tracks: number;
  durationMs: number;
  updatedAt: string;
  /** Its first songs' covers, for its card (D-185). */
  covers: TileCover[];
}

/** What the video player opened: a film, or an episode of a series (D-018). */
/** What Discord shows Digitify playing (D-186): listening or watching, its lines and time bar. */
export interface DiscordPresence {
  kind: "listening" | "watching";
  details: string | null;
  state: string | null;
  startMs: number | null;
  endMs: number | null;
}

/** A Chromecast on the network (D-202); speakers can't show a video. */
export interface CastDevice {
  id: string;
  name: string;
  model: string | null;
  audioOnly: boolean;
}

/** What's playing on a Chromecast (D-202), as the core reports it in `cast-status`. */
export interface CastStatus {
  device: string;
  deviceId: string;
  itemId: number;
  partId: number | null;
  title: string;
  episode: string | null;
  next: number | null;
  nextLabel: string | null;
  state: "connecting" | "buffering" | "playing" | "paused" | "ended" | "stopped" | "error";
  time: number;
  duration: number;
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  /** Converted as it plays: seeking starts it again from there, after a moment. */
  converting: boolean;
  message: string | null;
}

export interface WatchTarget {
  itemId: number;
  partId: number | null;
  title: string;
  /** "S1 · E3 · The Fog", for episodes. */
  episode: string | null;
  /** Seconds to start at: where it stopped last time, or 0. */
  start: number;
  previous: number | null;
  next: number | null;
  nextLabel: string | null;
  /** A network copy (D-241): the server it plays from. It can't be cast. */
  network: string | null;
  /** Its category's key: Videos' player has no subtitles (D-286). */
  category?: string;
}

/** A sound's volume and whether it's silenced (D-289). */
interface SoundLevel {
  volume: number;
  muted: boolean;
}
/** Videos' and Movies & Series' volumes, for the player to start at the right one (D-289). */
interface WatchSound {
  videos: SoundLevel;
  films: SoundLevel;
}

/** A Movies & Series link (D-241). */
export type FilmLinkKind = "streaming" | "network";

interface FilmLinkEpisode {
  season: number;
  number: number;
  title: string | null;
  url: string;
  video: string | null;
  thumb: string | null;
  /** Already in the series in the library. */
  existing: boolean;
}

/** What a link pasted in Movies & Series is (D-241), before it's added. */
export interface FilmLink {
  kind: FilmLinkKind;
  /** The service ("Netflix") or the server's name ("dx-server"). */
  service: string;
  url: string;
  title: string;
  description: string | null;
  genre: string | null;
  poster: string | null;
  /** The picture, to show before adding (a data: address). */
  posterData: string | null;
  series: boolean;
  /** The link's address said movie or series; otherwise the person picks. */
  sure: boolean;
  episodes: FilmLinkEpisode[];
  existing: number | null;
}

export interface Episode {
  id: number;
  season: number | null;
  number: number | null;
  title: string | null;
  durationMs: number | null;
  progress: number;
  completed: boolean;
  seconds: number | null;
  /** Its thumbnail's artwork key (always horizontal, D-174): a frame of it, or a picture chosen. */
  thumb: string | null;
  /** The thumbnail was chosen by hand. */
  thumbOwn: boolean;
}

/** A page of a page-based book, or a place in an ebook. */
export type BookmarkLocator = { page: number } | { cfi: string; fraction: number; location?: number | null } | { time: number; part?: number | null };

export interface Bookmark {
  id: number;
  locator: BookmarkLocator;
  label: string | null;
  createdAt: string;
}

interface TrackDetails {
  title: string | null;
  artist: string | null;
  album: string | null;
}

interface Person {
  id: number;
  name: string;
  role: string;
}

interface FileInfo {
  id: number;
  path: string;
  storage: "referenced" | "managed";
  size: number | null;
  status: "ok" | "missing" | "unreadable";
  mime: string | null;
  partId: number | null;
}

export interface VersionInfo {
  id: number;
  kind: "physical" | "digital";
  label: string | null;
  format: string | null;
  edition: string | null;
  condition: string | null;
  location: string | null;
  acquiredAt: string | null;
  notes: string | null;
  files: FileInfo[];
}

interface PartInfo {
  id: number;
  kind: string;
  number: number | null;
  title: string | null;
  durationMs: number | null;
}

export interface ItemDetail {
  id: number;
  category: string;
  categoryName: string;
  handler: Handler;
  title: string;
  subtitle: string | null;
  year: number | null;
  description: string | null;
  coverKey: string | null;
  coverColor: string | null;
  isFavorite: boolean;
  metadata: Record<string, unknown> | null;
  addedAt: string;
  updatedAt: string;
  people: Person[];
  versions: VersionInfo[];
  parts: PartInfo[];
  /** The collections it's in, by name; empty when none. It can be in several (D-185). */
  collections: NamedRef[];
  progress: number | null;
  /** Where it was imported from, if from a link (D-028). */
  online: OnlineSource | null;
  /** The user's rating (1-5) and note (D-049). */
  rating: number | null;
  note: string | null;
  /** A game's clip or screenshot: the game it's linked to (D-295). */
  game: NamedRef | null;
  /** One of Medal's, linked to its game: Edit details offers Refresh Medal Name (D-327). */
  medal: boolean;
}

export interface Collection {
  id: number;
  parentId: number | null;
  name: string;
  /** Items in it and in every collection inside it. */
  itemCount: number;
  childCount: number;
  covers: TileCover[];
  /** A game's own collection of clips or screenshots (D-274), kept by Digitify: not to rename, move, delete or fill. */
  game: number | null;
}

/** One of a game's clips or screenshots (D-274), as its item in Videos or Pictures. */
export interface GameMediaFile {
  id: number;
  title: string;
  coverKey: string | null;
  path: string;
  source: string;
  video: boolean;
  /** The game's collection it's in, in Videos or Pictures (D-277). */
  collection: number | null;
  /** Linked one by one (D-294): added by hand, given from the Library or moved here; otherwise from one of its folders. */
  single: boolean;
}

/** A folder of one game's own: whatever is in it is that game's (D-274). */
interface GameMediaFolder {
  id: number;
  gameId: number;
  title: string;
  path: string;
}

export interface GameMedia {
  clips: GameMediaFile[];
  screenshots: GameMediaFile[];
  folders: GameMediaFolder[];
  /** Every folder its clips and screenshots come from (D-282): its Other folders and those Game media found (not the files linked one by one). */
  locations: GameMediaLocation[];
}

interface GameMediaLocation {
  /** Its first folder (an Other folder's only one). */
  path: string;
  /** Every folder its files are in (D-300): a Medal name's clips, screenshots and edits together. */
  paths: string[];
  source: string;
  /** The name its files were matched by (Unlink takes it off), for Medal's and Steam's. */
  name: string | null;
  clips: number;
  screenshots: number;
  /** One of its Game media watched folders. */
  folderId: number | null;
  /** A watched folder that isn't there now (a Game media watched folder, D-302; Medal's or Steam's, D-304): Not connected rather than Watching. */
  missing: boolean;
}

/** What a Game media look did (D-281). */
export interface GameMediaLookReport {
  added: number;
  matched: number;
  /** Found in a new place, their items following them (D-290). */
  moved: number;
  removed: number;
  waiting: number;
  newNames: number;
  settling: number;
  detected: number;
}

export interface GameMediaSource {
  key: "medal" | "steam";
  name: string;
  enabled: boolean;
  /** The folder chosen for it, over the one found. */
  folder: string | null;
  /** The folders it's read from now: the one chosen, or those found. */
  folders: string[];
  installed: boolean;
  /** Its clips and screenshots that are a game's (D-281). */
  clips: number;
  screenshots: number;
  /** Every clip and screenshot its folders hold, a game's or not; null while off or not yet looked. */
  detected: number | null;
  /** On, but none of its folders is there now: Not connected rather than Watching (D-304). */
  missing: boolean;
}

interface GameMediaOverview {
  sources: GameMediaSource[];
  /** Names found that match no game, left out until linked. */
  unlinked: { name: string; source: string; count: number }[];
  /** Every name and folder linked to a game (D-279), matched by itself or by hand, from any source, and each game's files linked one by one (`single`, D-294). */
  links: { name: string; gameId: number; title: string; sources: string[]; count: number; manual: boolean; folderId: number | null; single: boolean; missing: boolean }[];
  folders: GameMediaFolder[];
  clips: number;
  screenshots: number;
  /** Every clip and screenshot in the folders read (D-281), once looked. */
  detected: number | null;
  /** Whether a look has finished since Digitify started. */
  looked: boolean;
}

interface CollectionLevel {
  path: NamedRef[];
  children: Collection[];
}

export interface CollectionNode {
  id: number;
  parentId: number | null;
  name: string;
  depth: number;
}

type BulkOp =
  | { op: "favorite"; favorite: boolean }
  /** Into one more of the category's collections (keeping the others); null: out of every one (D-185). */
  | { op: "move"; category: string; collection: number | null }
  | { op: "addToCollection"; collection: number }
  | { op: "removeFromCollection"; collection: number }
  | { op: "setYear"; year: number | null }
  | { op: "setSeries"; series: string | null }
  | { op: "setDirection"; direction: "ltr" | "rtl" }
  | { op: "setCoverShape"; shape: CoverShape | null }
  | { op: "setCoverColor"; color: string | null }
  | { op: "addToPlaylist"; playlist: number };

/** What a selection allows beyond the actions every item takes (D-027): each only when every selected item supports it. */
export interface BulkActions {
  playlist: boolean;
  /** How many are online items that can be downloaded (D-133). */
  download: number;
  coverShapes: CoverShape[];
  series: boolean;
  direction: boolean;
  /** How many are games' clips or screenshots, linked to their games (D-295): then only Favorite, Not favorite and Add to collection. */
  gameMedia: number;
}

export interface PersonInput {
  name: string;
  role: string;
}

interface ItemEdit {
  title: string;
  subtitle: string | null;
  year: number | null;
  description: string | null;
  category: string;
  people: PersonInput[];
  metadata: Record<string, unknown>;
}

interface RemoveReport {
  removed: number;
  trashed: number;
  errors: string[];
}

export interface ImportProgress {
  jobId: number;
  phase: "scanning" | "importing" | "done" | "cancelled" | "failed";
  total: number;
  processed: number;
  imported: number;
  duplicates: number;
  /** Files the picked category can't hold, left out (D-125). */
  skipped: number;
  failed: number;
  current: string | null;
  errors: string[];
}

export interface BackupInfo {
  name: string;
  /** Local time, `YYYY-MM-DDTHH:MM:SS`. */
  created: string;
  kind: "manual" | "before-upgrade" | "before-restore" | string;
  size: number;
}

interface RelinkReport {
  missing: number;
  found: number;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const api = {
  appStatus: () => invoke<AppStatus>("app_status"),
  /** Whether Digitify is the program in front (D-395). */
  inFront: () => invoke<boolean>("in_front"),
  libraryChoose: (path: string) => invoke<AppStatus>("library_choose", { path }),
  preferencesSet: (preferences: unknown) => invoke<void>("preferences_set", { preferences }),
  /** Starting Digitify when the user signs in (D-047). */
  autostartGet: () => invoke<boolean>("autostart_get"),
  autostartSet: (on: boolean) => invoke<boolean>("autostart_set", { on }),
  libraryReveal: () => invoke<void>("library_reveal"),
  /** Copies in the library folder named after their titles (D-195); off unless turned on. */
  copiesFollowTitles: () => invoke<boolean>("copies_follow_titles"),
  /** Turning it on renames every copy at once. */
  copiesFollowTitlesSet: (on: boolean) => invoke<CopiesReport>("copies_follow_titles_set", { on }),
  copiesRenameNow: () => invoke<CopiesReport>("copies_rename_now"),
  pathCloudSync: (path: string) => invoke<string | null>("path_cloud_sync", { path }),
  noticesReveal: () => invoke<void>("notices_reveal"),
  backupList: () => invoke<BackupInfo[]>("backup_list"),
  backupCreate: () => invoke<BackupInfo>("backup_create"),
  backupRestore: (name: string) => invoke<void>("backup_restore", { name }),
  backupReveal: (name: string | null) => invoke<void>("backup_reveal", { name }),
  filesRelink: (folder: string) => invoke<RelinkReport>("files_relink", { folder }),
  ambientPlaylist: (sources: MusicSource[], slot: "main" | "settings" | "bigpicture" | "rewind" = "main") => invoke<AmbientPlaylist>("ambient_playlist", { sources, slot }),
  ambientTrackInfo: (generation: number, id: number) => invoke<TrackDetails>("ambient_track_info", { generation, id }),

  categories: () => invoke<Category[]>("categories_list"),
  query: (params: QueryParams) => invoke<QueryResult>("library_query", { params }),
  /** How many a view holds, online, streaming and on a server, in one count (D-252). */
  sectionCounts: (params: Omit<QueryParams, "offset" | "limit">) =>
    invoke<{ total: number; online: number; streaming: number; network: number; game: number }>("library_section_counts", { params: { ...params, offset: 0, limit: 0 } }),
  queryIds: (params: Omit<QueryParams, "offset" | "limit">) => invoke<number[]>("library_query_ids", { params: { ...params, offset: 0, limit: 0 } }),
  blurbs: (ids: number[]) => invoke<Blurb[]>("items_blurbs", { ids }),
  queryShapes: (params: Omit<QueryParams, "offset" | "limit">) => invoke<string>("library_query_shapes", { params: { ...params, offset: 0, limit: 0 } }),
  queryAspects: (params: Omit<QueryParams, "offset" | "limit">) => invoke<number[]>("library_query_aspects", { params: { ...params, offset: 0, limit: 0 } }),
  cards: (ids: number[]) => invoke<ItemCard[]>("items_cards", { ids }),
  /** A view's custom order; negative ids are collections placed among the items (D-036). */
  customOrderSet: (view: string, ids: number[]) => invoke<void>("custom_order_set", { view, ids }),
  /** Where collections (negative card ids) stand among a view's items in its custom order: [id, index]. */
  customOrderSlots: (params: Omit<QueryParams, "offset" | "limit">, collections: number[]) =>
    invoke<[number, number][]>("custom_order_slots", { params: { ...params, offset: 0, limit: 0 }, collections }),
  activityAdd: (item: number, kind: "read" | "watch" | "listen", seconds: number) => invoke<void>("activity_add", { item, kind, seconds }),
  stats: () => invoke<LibraryStats>("library_stats"),
  activityCalendar: (year: number) => invoke<CalendarDay[]>("activity_calendar", { year }),
  yearReview: (year: number) => invoke<YearReview>("year_review", { year }),
  weekReview: () => invoke<WeekReview>("week_review"),
  achievementsList: () => invoke<Achievement[]>("achievements_list"),
  /** The profile's level, everything rated and the songs played most (D-183). */
  profileExtras: () => invoke<ProfileExtras>("profile_extras"),
  resumeGet: () => invoke<Resume | null>("resume_get"),
  appQuit: () => invoke<void>("app_quit"),
  collections: (category: string, parent: number | null) => invoke<CollectionLevel>("collections_list", { category, parent }),
  collectionTree: (category: string) => invoke<CollectionNode[]>("collection_tree", { category }),
  collectionCreate: (category: string, parent: number | null, name: string) => invoke<number>("collection_create", { category, parent, name }),
  collectionRename: (id: number, name: string) => invoke<void>("collection_rename", { id, name }),
  collectionMove: (id: number, parent: number | null) => invoke<void>("collection_move", { id, parent }),
  collectionDelete: (id: number) => invoke<void>("collection_delete", { id }),
  itemsBulk: (ids: number[], ops: BulkOp[]) => invoke<number>("items_bulk", { ids, ops }),
  itemsBulkActions: (ids: number[]) => invoke<BulkActions>("items_bulk_actions", { ids }),
  onlineInspect: (url: string, audio: boolean) => invoke<OnlinePreview>("online_inspect", { url, audio }),
  onlineRetry: (batch: number) => invoke<number>("online_retry", { batch }),
  onlineImport: (request: OnlineImportRequest) => invoke<number>("online_import", { request }),
  onlineQueue: () => invoke<OnlineJob[]>("online_queue"),
  onlineCancel: (id: number | null) => invoke<void>("online_cancel", { id }),
  /** Downloads & imports (D-218): pausing downloads, their speed and limit, and the disks. */
  onlinePause: (paused: boolean) => invoke<void>("online_pause", { paused }),
  transfersStats: () => invoke<TransferStats>("transfers_stats"),
  transfersTasks: () => invoke<TransferTask[]>("transfers_tasks"),
  transfersSetLimit: (bytesPerSecond: number) => invoke<void>("transfers_set_limit", { bytesPerSecond }),
  storageDisks: () => invoke<DiskInfo[]>("storage_disks"),
  storageUsage: () => invoke<DiskUsage[]>("storage_usage"),
  onlineKeysStatus: () => invoke<OnlineKeysStatus>("online_keys_status"),
  onlineKeysSet: (service: "youtube" | "spotify" | "soundcloud", first: string | null, second: string | null) =>
    invoke<OnlineKeysStatus>("online_keys_set", { service, first, second }),
  onlineOpen: (id: number) => invoke<void>("online_open", { id }),
  filmLinkInspect: (url: string) => invoke<FilmLink>("film_link_inspect", { url }),
  filmLinkAdd: (link: FilmLink) => invoke<number>("film_link_add", { link }),
  /** Whether a pictures category is open, to take a picture dragged from a browser (D-264). */
  picturesDropReady: (ready: boolean) => invoke<void>("pictures_drop_ready", { ready }),
  /** One pasted picture (D-264): the clipboard's copy, and its web address to fetch the original
      from; the file it's kept in until imported. */
  picturesPaste: (copied: Uint8Array, url: string | null, name: string | null, fallback: string) =>
    trackBusy(
      "pictures_paste",
      callCore<string>("pictures_paste", copied, {
        headers: { "x-url": encodeURIComponent(url ?? ""), "x-name": encodeURIComponent(name ?? ""), "x-fallback": encodeURIComponent(fallback) },
      }),
    ),
  networkReachable: (id: number) => invoke<boolean>("network_reachable", { id }),
  onlineDownloadItems: (ids: number[], quality: DownloadQuality, audio: boolean | null) => invoke<number>("online_download_items", { ids, quality, audio }),
  ytdlpStatus: () => invoke<YtDlpStatus>("ytdlp_status"),
  historyList: () => invoke<HistoryEntry[]>("history_list"),
  historyClear: () => invoke<void>("history_clear"),
  historyRemove: (id: number) => invoke<void>("history_remove", { id }),
  historyRetry: (id: number) => invoke<void>("history_retry", { id }),
  filmsSeries: () => invoke<FilmSeries[]>("films_series"),
  videosToFilms: (ids: number[], series: { existing: number | null; name: string | null; season: number } | null) => invoke<number[]>("videos_to_films", { request: { ids, series } }),
  ytdlpUpdate: () => invoke<YtDlpStatus>("ytdlp_update"),
  arcadeStatus: () => invoke<ArcadeStatus>("arcade_status"),
  /** Opens a launcher or an emulator by itself, with no game (D-238). */
  arcadeOpenLauncher: (store: string) => invoke<void>("arcade_open_launcher", { store }),
  arcadeOpenEmulator: (emulator: string) => invoke<void>("arcade_open_emulator", { emulator }),
  /** The game playing now, or none (D-197): lighter than the status, for the title bar. */
  arcadePlaying: () => invoke<ArcadePlaying | null>("arcade_playing"),
  arcadeSetEmulator: (emulator: ArcadeEmulator, path: string | null) => invoke<void>("arcade_set_emulator", { emulator, path }),
  arcadeFolderAdd: (path: string) => invoke<void>("arcade_folder_add", { path }),
  arcadeFolderRemove: (id: number) => invoke<void>("arcade_folder_remove", { id }),
  // In Steam's shape first, when every box is (D-198).
  arcadeScan: (downloadCovers: boolean) => invoke<ArcadeScanReport>("arcade_scan", { downloadCovers, steamCovers: steamShapeOn() }),
  /** Game media (D-274): a game's clips, screenshots and folders. */
  gameMedia: (game: number) => invoke<GameMedia>("game_media", { game }),
  gameMediaOverview: () => invoke<GameMediaOverview>("game_media_overview"),
  gameMediaSetSource: (key: string, enabled: boolean, folder: string | null) => invoke<void>("game_media_set_source", { key, enabled, folder }),
  /** A name found to a game; none unlinks it. */
  gameMediaLink: (name: string, game: number | null) => invoke<void>("game_media_link", { name, game }),
  /** Refresh Medal Name (D-327): the title it has in Medal now, put on it; gives it. */
  gameMediaMedalName: (item: number) => invoke<string>("game_media_medal_name", { item }),
  gameMediaFolderAdd: (game: number, path: string) => invoke<void>("game_media_folder_add", { game, path }),
  gameMediaFolderRemove: (id: number) => invoke<void>("game_media_folder_remove", { id }),
  gameMediaAddFiles: (game: number, paths: string[]) => invoke<number>("game_media_add_files", { game, paths }),
  /** Videos or pictures of the library no game has (D-276). */
  gameMediaCandidates: (kind: "video" | "picture") => invoke<{ id: number; title: string; coverKey: string | null }[]>("game_media_candidates", { kind }),
  gameMediaAddItems: (game: number, items: number[]) => invoke<number>("game_media_add_items", { game, items }),
  gameMediaUnassign: (items: number[]) => invoke<void>("game_media_unassign", { items }),
  gameMediaMove: (items: number[], game: number) => invoke<void>("game_media_move", { items, game }),
  gameMediaLookNow: () => invoke<GameMediaLookReport>("game_media_look_now"),
  arcadeGames: () => invoke<ArcadeGame[]>("arcade_games"),
  arcadeSetFavorite: (id: number, favorite: boolean) => invoke<void>("arcade_set_favorite", { id, favorite }),
  arcadeSetCoverView: (id: number, view: CoverView | null) => invoke<void>("arcade_set_cover_view", { id, view }),
  arcadeSetCover: (id: number, path: string) => invoke<void>("arcade_set_cover", { id, path }),
  arcadeSetExtraTime: (id: number, seconds: number) => invoke<void>("arcade_set_extra_time", { id, seconds }),
  /** What a game's time comes to without the user's changes (D-378): Digitify's count, and Steam's for a Steam game. */
  arcadeCountedTime: (id: number) => invoke<{ digitifySeconds: number; steamSeconds: number | null }>("arcade_counted_time", { id }),
  arcadeSetReview: (id: number, rating: number | null, note: string | null) => invoke<void>("arcade_set_review", { id, rating, note }),
  itemSetReview: (id: number, rating: number | null, note: string | null) => invoke<void>("item_set_review", { id, rating, note }),
  backupAutoStatus: () => invoke<AutoBackupStatus>("backup_auto_status"),
  backupAutoNow: () => invoke<AutoBackupStatus>("backup_auto_now"),
  libraryCheck: () => invoke<LibraryCheck>("library_check"),
  /** Everything in the library more than once (D-268). */
  libraryDuplicates: () => invoke<DuplicateGroup[]>("library_duplicates"),
  watchedList: () => invoke<WatchedFolder[]>("watched_list"),
  watchedAdd: (path: string, category: string) => invoke<void>("watched_add", { path, category }),
  watchedRemove: (id: number) => invoke<void>("watched_remove", { id }),
  watchedSetEnabled: (id: number, enabled: boolean) => invoke<void>("watched_set_enabled", { id, enabled }),
  watchedLookNow: () => invoke<number>("watched_look_now"),
  /** Library's Refresh (D-216): the watched folders, files gone or back, and files changed where they are, read again. */
  libraryRefresh: (category: string | null) => invoke<LibraryRefreshReport>("library_refresh", { category }),
  arcadeForget: (id: number) => invoke<void>("arcade_forget", { id }),
  arcadeReveal: (id: number) => invoke<void>("arcade_reveal", { id }),
  /** Starts the game in its emulator; `n64` picks Project64 or RMG for Nintendo 64 games. */
  /** `mode`: what Digitify does while the game runs (D-041). */
  /** `choices`: the emulator chosen for each console (D-111), by the console's key. */
  /** `max`: how many games may run at once (D-360), 0 for no limit. */
  arcadeLaunch: (id: number, mode: "stay" | "hide" | "quit", choices: Partial<Record<ArcadeConsole, ArcadeEmulator>> = {}, max = 3) =>
    invoke<void>("arcade_launch", { id, n64: null, ds: null, mode, choices, max }),
  /** SteamGridDB's box art (D-128): whether a key is set, setting or removing it, its key page. */
  arcadeSteamGridDbStatus: () => invoke<boolean>("arcade_steamgriddb_status"),
  arcadeSteamGridDbSet: (key: string | null) => invoke<void>("arcade_steamgriddb_set", { key }),
  arcadeSteamGridDbOpen: () => invoke<void>("arcade_steamgriddb_open"),
  /** LaunchBox's database for covers (D-131): what's here, downloading it (about 110 MB), removing it. */
  arcadeLaunchBoxStatus: () => invoke<{ updated: string; games: number } | null>("arcade_launchbox_status"),
  arcadeLaunchBoxDownload: () => invoke<{ updated: string; games: number }>("arcade_launchbox_download"),
  arcadeLaunchBoxRemove: () => invoke<void>("arcade_launchbox_remove"),
  /** Sets an emulator aside, or uses it again (D-117). */
  arcadeIgnoreEmulator: (emulator: ArcadeEmulator, ignored: boolean) => invoke<void>("arcade_ignore_emulator", { emulator, ignored }),
  /** Every cover found for a game, to choose from (D-118). */
  /** The manual that comes with Digitify (D-149): put in Books, kept up to date, or left gone. */
  manualSync: () => invoke<void>("manual_sync"),
  /** Books › Add › Digitify Manual: back in Books (or the one there); gives its item. */
  manualAdd: () => invoke<number>("manual_add"),
  profile: () => invoke<Profile>("profile_get"),
  profileSetText: (name: string, motto: string) => invoke<void>("profile_set_text", { name, motto }),
  /** A picture of the user's (`path`) or a library cover (`artwork`) as the profile's picture or banner. */
  /** A picture of yours, a cover, or a picture from Pictures (`item`, D-320); a GIF is kept moving. */
  profileSetImage: (kind: "avatar" | "banner", source: { path?: string; artwork?: string; item?: number }) =>
    invoke<void>("profile_set_image", { kind, path: source.path ?? null, artwork: source.artwork ?? null, item: source.item ?? null }),
  profileClearImage: (kind: "avatar" | "banner") => invoke<void>("profile_clear_image", { kind }),
  /** A picture of one's own kept in the artwork store (D-183); its key, for artworkUrl. */
  artworkImport: (path: string) => invoke<string>("artwork_import", { path }),
  profileSetView: (kind: "avatar" | "banner", view: ProfileView) => invoke<void>("profile_set_view", { kind, view }),
  profileSetLayout: (theme: string, sections: ProfileSection[]) => invoke<void>("profile_set_layout", { theme, sections }),
  profileSetShowcase: (showcase: Showcased[]) => invoke<void>("profile_set_showcase", { showcase }),
  profileSetBadges: (badges: string[]) => invoke<void>("profile_set_badges", { badges }),
  profileSetStatus: (status: string, auto: boolean) => invoke<void>("profile_set_status", { status, auto }),
  profileSetGoals: (year: number, goals: YearGoal[]) => invoke<void>("profile_set_goals", { year, goals }),
  profileSetBannerVideo: (path: string) => trackBusy("profile_set_banner_video", invoke<void>("profile_set_banner_video", { path })),
  /** D-367: the profile as one file, and one in place of this (the one before kept; its path). */
  profileExport: (path: string) => trackBusy("profile_export", invoke<void>("profile_export", { path })),
  profileImport: (path: string) => trackBusy("profile_import", invoke<string>("profile_import", { path })),
  activityDay: (day: string) => invoke<DayDetail>("activity_day", { day }),
  profileInsights: () => invoke<ProfileInsights>("profile_insights"),
  profileBacklog: () => invoke<{ items: Started[]; games: Started[] }>("profile_backlog"),
  profileTimeline: (before: string | null) => invoke<ProfileEvent[]>("profile_timeline", { before }),
  profileYearProgress: (year: number) => invoke<YearProgress>("profile_year_progress", { year }),
  rewindList: () => invoke<RewindList>("rewind_list"),
  rewindGet: (year: number) => invoke<Rewind>("rewind_get", { year }),
  profileSetFrame: (shape: Profile["shape"], ring: Profile["ring"]) => invoke<void>("profile_set_frame", { shape, ring }),
  /** The share card's PNG, sent as it is (not as JSON), saved where the user chose. */
  profileSavePng: (path: string, png: Uint8Array) => trackBusy("profile_save_png", callCore<void>("profile_save_png", png, { headers: { path: encodeURIComponent(path) } })),
  arcadeCollections: () => invoke<ArcadeCollection[]>("arcade_collections"),
  arcadeCollectionCreate: (name: string, rules: ArcadeCollectionRules | null, games: number[] = []) => invoke<number>("arcade_collection_create", { name, rules, games }),
  arcadeCollectionUpdate: (id: number, name: string, rules: ArcadeCollectionRules | null) => invoke<void>("arcade_collection_update", { id, name, rules }),
  arcadeCollectionDelete: (id: number) => invoke<void>("arcade_collection_delete", { id }),
  arcadeCollectionAdd: (id: number, games: number[]) => invoke<number>("arcade_collection_add", { id, games }),
  arcadeCollectionRemove: (id: number, games: number[]) => invoke<number>("arcade_collection_remove", { id, games }),
  /** A game's own emulator (D-148); null goes back to its console's. */
  arcadeSetGameEmulator: (id: number, emulator: ArcadeEmulator | null) => invoke<void>("arcade_set_game_emulator", { id, emulator }),
  /** Marks games as completed or not (D-149). */
  arcadeSetCompleted: (ids: number[], completed: boolean) => invoke<void>("arcade_set_completed", { ids, completed }),
  arcadeSetKeywords: (id: number, keywords: string[]) => invoke<string[]>("arcade_set_keywords", { id, keywords }),
  arcadeChangeKeywords: (ids: number[], add: string[], remove: string[]) => invoke<number>("arcade_change_keywords", { ids, add, remove }),
  arcadeSteamHours: () => invoke<{ id: number; title: string; steamSeconds: number; digitifySeconds: number }[]>("arcade_steam_hours"),
  arcadeSteamHoursApply: () => invoke<number>("arcade_steam_hours_apply"),
  arcadeCoverChoices: (id: number, search?: string) => invoke<ArcadeCoverChoice[]>("arcade_cover_choices", { id, search: search ?? null, steamCovers: steamShapeOn() }),
  arcadeChooseCover: (id: number, index: number) => invoke<void>("arcade_choose_cover", { id, index }),
  /** Adds a PC game by its program (D-107); returns its id. */
  arcadeAddProgram: (path: string, downloadCovers: boolean) => invoke<number>("arcade_add_program", { path, downloadCovers, steamCovers: steamShapeOn() }),
  /** The programs on this computer to pick games from (D-183). */
  arcadePrograms: () => invoke<ProgramEntry[]>("arcade_programs"),
  /** An emulator's game folders set in Arcade (D-035); null goes back to its own. */
  arcadeEmulatorFolders: (emulator: ArcadeEmulator, folders: { path: string; recursive: boolean }[] | null) => invoke<void>("arcade_emulator_folders", { emulator, folders }),
  arcadeSetFavoriteMany: (ids: number[], favorite: boolean) => invoke<void>("arcade_set_favorite_many", { ids, favorite }),
  arcadeForgetMany: (ids: number[]) => invoke<number>("arcade_forget_many", { ids }),
  /** `reset`: pictures the user chose give way too (Default cover, D-039). */
  arcadeFindCovers: (ids: number[], download: boolean, reset = false) => invoke<number>("arcade_find_covers", { ids, download, reset, steamCovers: steamShapeOn() }),
  /** Arcade's list's icons (D-199): each game's own, or the one found for it here, by game id. */
  arcadeGameIcons: () => invoke<Record<number, string>>("arcade_game_icons"),
  /** A game's own icon from a picture (on Windows also a program or an .ico), or `null` for its usual one. */
  arcadeSetIcon: (id: number, path: string | null) => invoke<void>("arcade_set_icon", { id, path }),
  /** Steam's and Epic Games' covers as their launchers show them now (D-198); how many changed. */
  arcadeFollowLauncherCovers: (download: boolean) => invoke<number>("arcade_follow_launcher_covers", { download }),
  arcadeRename: (id: number, title: string) => invoke<void>("arcade_rename", { id, title }),
  arcadeReorder: (ids: number[]) => invoke<void>("arcade_reorder", { ids }),
  /** Brings back the store games taken off the list. */
  arcadeUnhide: () => invoke<number>("arcade_unhide"),
  /** Turns or mirrors a photo in Digitify only, never in its file (D-033). */
  pictureSetView: (id: number, view: PictureView) => invoke<void>("picture_set_view", { id, view }),
  /** An item's cover as its collection's (an album's) cover; null goes back to the collage. */
  /** Linux: the local page that hosts YouTube's player (D-032); null on Windows. */
  onlineEmbedHost: () => invoke<string | null>("online_embed_host"),
  readerOpen: (id: number) => invoke<Opened>("reader_open", { id }),
  ebookProgressSave: (id: number, cfi: string, fraction: number, finished: boolean) =>
    invoke<void>("ebook_progress_save", { id, cfi, fraction, finished }),
  imagePreviews: (paths: string[]) => invoke<(string | null)[]>("image_previews", { paths }),
  bookFromImages: (book: { title: string; category: string; kind?: string; paths: string[]; mode: ImportMode }) => invoke<number>("book_from_images", { book }),
  pagesArrange: (version: number, files: number[], trashRemoved: boolean) => invoke<void>("pages_arrange", { version, files, trashRemoved }),
  chaptersGet: (id: number) => invoke<Chapter[]>("chapters_get", { id }),
  chaptersSet: (id: number, chapters: Chapter[]) => invoke<void>("chapters_set", { id, chapters }),
  seriesGet: (id: number) => invoke<Series | null>("series_get", { id }),
  bookmarksList: (id: number) => invoke<Bookmark[]>("bookmarks_list", { id }),
  bookmarkAdd: (id: number, locator: BookmarkLocator, label: string | null) => invoke<Bookmark>("bookmark_add", { id, locator, label }),
  bookmarkRename: (id: number, label: string | null) => invoke<void>("bookmark_rename", { id, label }),
  bookmarkRemove: (id: number) => invoke<void>("bookmark_remove", { id }),
  progressSave: (id: number, page: number, pages: number) => invoke<void>("progress_save", { id, page, pages }),
  categoriesArrange: (order: string[], hidden: string[]) => invoke<void>("categories_arrange", { order, hidden }),
  dashboard: () => invoke<Dashboard>("dashboard_get"),
  item: (id: number) => invoke<ItemDetail>("item_get", { id }),
  itemUpdate: (id: number, edit: ItemEdit) => invoke<void>("item_update", { id, edit }),
  itemSetFavorite: (id: number, favorite: boolean) => invoke<void>("item_set_favorite", { id, favorite }),
  itemSetCoverView: (id: number, view: CoverView | null) => invoke<void>("item_set_cover_view", { id, view }),
  itemSetCover: (id: number, path: string) => invoke<void>("item_set_cover", { id, path }),
  itemsSetCover: (ids: number[], path: string) => invoke<void>("items_set_cover", { ids, path }),
  /** Another item's cover, framed as it is there, on these (D-375). */
  itemsCopyCover: (ids: number[], from: number) => invoke<number>("items_copy_cover", { ids, from }),
  itemRemove: (ids: number[], trashManagedCopies: boolean) =>
    invoke<RemoveReport>("item_remove", { ids, trashManagedCopies }).then((report) => {
      // What was removed leaves the music queue too (D-183).
      window.dispatchEvent(new CustomEvent("digitify:items-removed", { detail: ids }));
      return report;
    }),
  fileReveal: (id: number) => invoke<void>("file_reveal", { id }),
  /** Opens a folder in File Explorer or the file manager (D-276). */
  folderOpen: (path: string) => invoke<void>("folder_open", { path }),
  /** Copy (D-221): the items' files on the clipboard; how many. */
  itemsCopyFiles: (ids: number[]) => invoke<number>("items_copy_files", { ids }),
  watchCopyFile: (id: number, part: number | null) => invoke<number>("watch_copy_file", { id, part }),

  importStart: (paths: string[], mode: ImportMode, category: string | null, films: FilmsChoice | null = null, collection: number | null = null) =>
    invoke<number>("import_start", { request: { paths, mode, category, films, collection } }),
  filmsGuess: (paths: string[]) => invoke<FilmsGuess>("films_guess", { paths }),
  /** What a drop into a category can't take (D-228): the names of files it doesn't hold and of folders with nothing it holds. */
  importDropCheck: (paths: string[], category: string) => invoke<string[]>("import_drop_check", { paths, category }),
  importCancel: (jobId: number) => invoke<void>("import_cancel", { jobId }),

  playerCommand: (args: unknown[]) => invoke<void>("player_command", { args }),
  playerSetRect: (rect: Rect) => invoke<void>("player_set_rect", { ...rect }),
  /** A still of the video window's picture, as JPEG bytes (D-185). */
  playerSnapshot: () => invoke<ArrayBuffer>("player_snapshot"),
  /** What a song does moment by moment (D-382), for the music's visuals; empty when it has none. */
  musicAnalysis: (id: number) => invoke<ArrayBuffer>("music_analysis", { id }),
  playerClose: () => invoke<void>("player_close"),
  playerAddSubtitle: (path: string) => invoke<void>("player_add_subtitle", { path }),
  itemSetBackdrop: (id: number, path: string | null) => invoke<void>("item_set_backdrop", { id, path }),
  drivesList: () => invoke<DriveInfo[]>("drives_list"),
  driveEject: (letter: string) => invoke<void>("drive_eject", { letter }),
  discContents: (letter: string, path: string | null) => invoke<DiscContents>("disc_contents", { letter, path }),
  discPlay: (letter: string, title: number, volume: number, muted: boolean) => invoke<{ title: string; episode: string }>("disc_play", { letter, title, volume, muted }),
  cdRip: (letter: string, request: RipRequest) => invoke<number>("cd_rip", { letter, request }),
  discImport: (letter: string, title: number) => invoke<number>("disc_import", { letter, title }),
  discJobCancel: (id: number) => invoke<void>("disc_job_cancel", { id }),
  musicTracks: (filter: TrackFilter) => invoke<Track[]>("music_tracks", { filter }),
  musicArtists: () => invoke<Artist[]>("music_artists"),
  musicSetFavorite: (id: number, favorite: boolean) => invoke<void>("music_set_favorite", { id, favorite }),
  trackUpdate: (id: number, edit: { title: string; artist: string | null; number: number | null }) => invoke<void>("track_update", { id, edit }),
  musicPlayed: (id: number) => invoke<void>("music_played", { id }),
  playlistsList: () => invoke<Playlist[]>("playlists_list"),
  playlistCreate: (name: string, tracks: number[]) => invoke<number>("playlist_create", { name, tracks }),
  playlistRename: (id: number, name: string) => invoke<void>("playlist_rename", { id, name }),
  playlistDelete: (id: number) => invoke<void>("playlist_delete", { id }),
  playlistAdd: (id: number, tracks: number[]) => invoke<void>("playlist_add", { id, tracks }),
  trackPlaylists: (id: number) => invoke<number[]>("track_playlists", { id }),
  playlistRemove: (id: number, track: number) => invoke<void>("playlist_remove", { id, track }),
  playlistSet: (id: number, tracks: number[]) => invoke<void>("playlist_set", { id, tracks }),
  musicPlay: (tracks: number[], start: number, volume: number, muted: boolean, paused = false) => invoke<QueueEntry[]>("music_play", { tracks, start, volume, muted, paused }),
  /** The queue kept for the next time Digitify opens (D-345); null forgets it. */
  musicResumeSave: (queue: ResumedQueue | null) => invoke<void>("music_resume_save", { queue }),
  musicResumeLoad: () => invoke<ResumedQueue | null>("music_resume_load"),
  musicEnqueue: (tracks: number[], next: boolean, volume: number, muted: boolean) => invoke<QueueEntry[]>("music_enqueue", { tracks, next, volume, muted }),
  musicCommand: (args: unknown[]) => invoke<void>("music_command", { args }),
  musicStop: () => invoke<void>("music_stop"),
  /** The floating music player (D-328): opened (where it was left) or closed; gives whether it's open. */
  musicFloat: (open: boolean, x: number | null = null, y: number | null = null) => invoke<boolean>("music_float", { open, x, y }),
  /** The floating player's controls shown or hidden, its window grown or shrunk to fit (D-333); gives whether it grew upward. */
  musicFloatControls: (open: boolean) => invoke<boolean>("music_float_controls", { open }),
  /** The floating player hidden while Now playing is open in Digitify, then shown again (D-332). */
  musicFloatShown: (shown: boolean) => invoke<void>("music_float_shown", { shown }),
  /** The floating player's size from Settings (D-340), in percent. */
  musicFloatSize: (percent: number) => invoke<void>("music_float_size", { percent }),
  /** Digitify's window back in front (from the floating player, D-328). */
  appShow: () => invoke<void>("app_show"),
  /** The global shortcuts (D-329), [action, key] each; none switches them off. Gives the keys refused. */
  globalShortcutsSet: (shortcuts: [string, string][]) => invoke<string[]>("global_shortcuts_set", { shortcuts }),
  /** A track's lyrics (D-267): from a .lrc beside it or its tags; none when it has none. */
  trackLyrics: (id: number) => invoke<Lyrics | null>("track_lyrics", { id }),
  lyricsInfo: (parts: number[]) => invoke<LyricsInfo[]>("lyrics_info", { parts }),
  lyricsCheck: (part: number, path: string) => invoke<LrcCheck>("lyrics_check", { part, path }),
  lyricsAdd: (part: number, path: string) => invoke<void>("lyrics_add", { part, path }),
  lyricsRemove: (part: number) => invoke<void>("lyrics_remove", { part }),
  /** Lyrics on LRCLIB (D-316): only the song's title, artist, album and length are sent. */
  lyricsOnlineFind: (part: number, query?: string) => invoke<OnlineLyrics[]>("lyrics_online_find", { part, query: query ?? null }),
  lyricsOnlineUse: (part: number, id: number) => invoke<void>("lyrics_online_use", { part, id }),
  lyricsOnlineAll: (parts: number[]) => invoke<{ looked: number; found: number }>("lyrics_online_all", { parts }),
  /** Crossfade (D-266): `path`, playing at `from`, fades out in a second player as the queue moves on. */
  musicCrossfade: (path: string, from: number, seconds: number, volume: number, muted: boolean) => invoke<void>("music_crossfade", { path, from, seconds, volume, muted }),
  /** Opens it at Videos' or Movies & Series' volume, whichever it's in (D-289). */
  watchOpen: (id: number, part: number | null, sound: WatchSound) => invoke<WatchTarget>("watch_open", { id, part, sound }),
  /** The Chromecasts on the network (D-202), after about three seconds of listening. */
  castDevices: () => invoke<CastDevice[]>("cast_devices"),
  /** Plays a film or an episode on a Chromecast, from `start` (else where it stopped last time). */
  castStart: (device: string, id: number, part: number | null, start: number | null) => invoke<WatchTarget>("cast_start", { device, id, part, start }),
  castControl: (action: "play" | "pause" | "seek" | "volume" | "mute", value?: number) => invoke<void>("cast_control", { action, value: value ?? null }),
  castStatus: () => invoke<CastStatus | null>("cast_status"),
  castStop: () => invoke<void>("cast_stop"),
  watchProgressSave: (id: number, part: number | null, seconds: number, duration: number) =>
    invoke<void>("watch_progress_save", { id, part, seconds, duration }),
  watchMark: (id: number, part: number | null, watched: boolean) => invoke<void>("watch_mark", { id, part, watched }),
  readMark: (id: number, read: boolean) => invoke<void>("read_mark", { id, read }),
  /** Makes a video's hover preview if needed (D-179): its key, or null when it can't have one. */
  videoPreview: (id: number) => invoke<string | null>("video_preview", { id }),
  episodesList: (id: number) => invoke<Episode[]>("episodes_list", { id }),
  // Editing a series (D-174).
  episodesArrange: (id: number, order: number[]) => invoke<void>("episodes_arrange", { id, order }),
  episodeRemove: (id: number, part: number) => invoke<number>("episode_remove", { id, part }),
  seriesAddFiles: (id: number, paths: string[], season: number | null, mode: ImportMode) => invoke<void>("series_add_files", { id, paths, season, mode }),
  episodeSetThumb: (part: number, path: string | null) => invoke<void>("episode_set_thumb", { part, path }),
  episodeThumbsFill: (id: number) => invoke<number>("episode_thumbs_fill", { id }),

  repositoryOpen: () => invoke<void>("repository_open"),
  /** Updates (D-181): the newest release when it's newer than this one; `loud` reports a failed check. */
  updateCheck: (loud: boolean) => invoke<AppUpdate | null>("update_check", { loud }),
  /** Whether this build can show an activity on Discord (D-186). */
  discordAvailable: () => invoke<boolean>("discord_available"),
  /** What Discord shows Digitify playing, or null to clear it (D-186). */
  discordPresence: (presence: DiscordPresence | null) => invoke<void>("discord_presence", { presence }),
  updateDownload: (update: AppUpdate) => invoke<string>("update_download", { update: { url: update.url, file: update.file, size: update.size, sums: update.sums, deb: update.deb } }),
  updateInstall: (path: string) => invoke<void>("update_install", { path }),
  updatePageOpen: (page: string) => invoke<void>("update_page_open", { page }),
};

/** Running on Linux (WebKitGTK), where some things differ from Windows (D-031). */
export const onLinux = typeof navigator !== "undefined" && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);

/** The core's private `digitify` scheme: `http://digitify.localhost` on Windows, `digitify://localhost` elsewhere. */
const MEDIA = onLinux ? "digitify://localhost" : "http://digitify.localhost";

/** The profile banner's video (D-354), by its token. */
export const profileBannerVideoUrl = (token: string) => `${MEDIA}/profile-banner/${encodeURIComponent(token)}`;
/** A cover kept with a year's Rewind (D-355). */
export const rewindCoverUrl = (year: number, key: string) => `${MEDIA}/rewind/${year}/${key}`;

/** How a disc drive is named: "E:" on Windows, "sr0" on Linux (its device, `/dev/sr0`). */
export function driveName(letter: string): string {
  return /^\d$/.test(letter) ? `sr${letter}` : `${letter}:`;
}

/** Arcade's consoles (D-034, D-101), in their default order: the emulators' own, then the ones
 *  RetroArch plays; "other" gathers RetroArch's consoles without a view of their own. */
export const ARCADE_CONSOLES = [
  "wii", "wiiu", "gamecube", "n64", "switch", "ps1", "ps2", "ps3", "psp", "ds", "3ds",
  "nes", "snes", "gb", "gbc", "gba", "sms", "genesis", "segacd", "gamegear", "sg1000", "pico", "copera", "saturn", "dreamcast", "ogxbox", "x360", "pce", "arcade", "atari2600", "other",
] as const;
export type ArcadeConsole = (typeof ARCADE_CONSOLES)[number];
/** Arcade (D-034): a console a game is for, or "pc". */
export type ArcadePlatform = ArcadeConsole | "pc";
/** The store a PC game came from (D-037). */
export type ArcadeStore = "steam" | "epic" | "xbox" | "gog" | "ubisoft" | "ea" | "battlenet" | "rockstar" | "riot" | "amazon" | "itch" | "heroic" | "lutris" | "minecraft";
export type ArcadeEmulator =
  | "dolphin"
  | "project64"
  | "rmg"
  | "duckstation"
  | "pcsx2"
  | "rpcs3"
  | "melonds"
  | "desmume"
  | "mesen"
  | "fceux"
  | "nestopia"
  | "snes9x"
  | "zsnes"
  | "mgba"
  | "fusion"
  | "blastem"
  | "nulldc"
  | "ares"
  | "ppsspp"
  | "flycast"
  | "cemu"
  | "azahar"
  | "xemu"
  | "xenia"
  | "ryujinx"
  | "mame"
  | "retroarch";

export interface ArcadeFolder {
  /** For folders added in Digitify; null for an emulator's own. */
  id: number | null;
  path: string;
  recursive: boolean;
  exists: boolean;
}

export interface ArcadeEmulatorStatus {
  key: ArcadeEmulator;
  name: string;
  platforms: ArcadePlatform[];
  /** False where it doesn't exist (Project64 on Linux). */
  available: boolean;
  /** Where it was found (a path, or "Flatpak <id>"). */
  found: string | null;
  /** Pointed at by hand. */
  picked: boolean;
  /** Its game folders are set in Arcade instead of read from its settings (D-035). */
  customFolders: boolean;
  folders: ArcadeFolder[];
  /** Set aside by the user: not looked for nor used (D-117). */
  ignored: boolean;
  /** Its own icon from its program on this computer, as a data URL (D-123). */
  icon: string | null;
}

/** A cover found for a game, to choose from (D-118). */
export interface ArcadeCoverChoice {
  index: number;
  source: string;
  /** A small JPEG of it, as a data URL. */
  preview: string;
  width: number;
  height: number;
  /** It moves (D-214): an animated cover, kept moving if chosen. */
  animated: boolean;
}

/** The game playing now (D-197). */
export interface ArcadePlaying {
  id: number;
  title: string;
  platform: ArcadePlatform;
  coverKey: string | null;
  coverColor: string | null;
}

export interface ArcadeStatus {
  emulators: ArcadeEmulatorStatus[];
  folders: ArcadeFolder[];
  /** The game started last of those being played. */
  running: number | null;
  /** Every game being played, oldest first (D-360). */
  playing: number[];
  games: number;
  /** PC stores read for installed games (D-037). */
  stores: { key: ArcadeStore; name: string; found: string | null; games: number }[];
  /** Store games taken off the list (still installed). */
  hidden: number;
  /** Each console and the emulators that play it, in Arcade's order (D-111). */
  consoles: { key: ArcadeConsole; players: ArcadeEmulator[] }[];
}

export interface ArcadeGame {
  id: number;
  title: string;
  platform: ArcadePlatform;
  gameId: string | null;
  path: string;
  size: number | null;
  coverKey: string | null;
  coverColor: string | null;
  isFavorite: boolean;
  /** Time played in all, including `extraSeconds` (D-043). */
  playSeconds: number;
  /** Time played outside Digitify, added by hand. */
  extraSeconds: number;
  /** The user's rating (1-5) and note (D-049). */
  rating: number | null;
  note: string | null;
  playCount: number;
  lastPlayedAt: string | null;
  addedAt: string;
  missing: boolean;
  /** Place in the custom order (D-035). */
  position: number | null;
  /** For PC games, the store it came from (D-037); none for a program added by hand (D-107). */
  store: ArcadeStore | null;
  /** From RetroArch's playlists: RetroArch starts it with its core (D-101). */
  retroarch: boolean;
  /** The emulator this game starts in, over its console's (D-148). */
  emulator: ArcadeEmulator | null;
  /** When it was marked as completed (D-149). */
  completedAt: string | null;
  /** Your own keywords for it (D-160). */
  keywords: string[];
  /** How its cover is framed in its box, when adjusted (D-184). */
  coverView?: CoverView | null;
  /** It has an icon of one's own in Arcade's list (D-199). */
  hasIcon: boolean;
}

/**
 * How a cover is framed in its box (D-184), as a profile picture is: zoomed around a middle, for the
 * cover it was made for (`key`; another cover starts as it comes).
 */
/** The queue as it was left (D-345): its songs in play order, the one playing and how far into it. */
export interface ResumedQueue {
  tracks: number[];
  index: number;
  time: number;
  shuffled: boolean;
  repeat: "off" | "all" | "one";
}

export interface CoverView {
  zoom: number;
  x: number;
  y: number;
  key: string;
  /** The whole cover in its box, the rest its own picture blurred (D-347); else it fills the box. */
  fit?: "fill" | "fit";
}

/** The personal profile (D-149): kept on this computer; the pictures come as data URLs. */
export interface Profile {
  name: string;
  motto: string;
  avatar: string | null;
  banner: string | null;
  /** How each picture sits in its frame (D-150). */
  avatarView: ProfileView;
  bannerView: ProfileView;
  /** The picture's frame (D-150). */
  shape: "circle" | "rounded" | "hexagon" | "triangle";
  ring: "rainbow" | "accent" | "gold" | "none";
  /** D-354: the page's colour ("app", "banner" or a #rrggbb), its sections in order and which show. */
  theme: string;
  sections: ProfileSection[];
  showcase: Showcased[];
  /** Achievements shown by the name, by their keys. */
  badges: string[];
  status: string;
  /** What's playing or running shows instead of the status while it does. */
  statusAuto: boolean;
  yearGoals: { year: number; goals: YearGoal[] };
  /** The banner's video, when it has one: a token that changes with it; `banner` is its first frame. */
  bannerVideo: string | null;
}

export interface ProfileSection {
  key: string;
  shown: boolean;
}

/** A favourite in the profile's showcase (D-354). */
export interface Showcased {
  kind: "item" | "game";
  id: number;
  note: string;
}

/** A goal for the year (D-354): `finished`, `finished:<category key>`, `games`, or hours of `read`, `watch`, `listen`, `play`. */
export interface YearGoal {
  kind: string;
  target: number;
}

/** What a day of the activity calendar held (D-354). */
export interface DayDetail {
  day: string;
  items: { id: number; kind: string; seconds: number }[];
  games: { id: number; kind: string; seconds: number }[];
  tracks: number;
  finished: string[];
  added: number;
}

export interface Run {
  days: number;
  start: string | null;
  end: string | null;
}

/** The profile's deeper figures (D-354). */
export interface ProfileInsights {
  streaks: { current: Run; best: Run; today: boolean; week: boolean[] };
  consoles: { platform: string; store: string | null; seconds: number; games: number }[];
  genres: { name: string; seconds: number }[];
  categories: { name: string; seconds: number }[];
  /** Sunday first. */
  weekdays: number[];
  /** From midnight. */
  hours: number[];
  hoursSince: string | null;
}

export interface Started {
  id: number;
  fraction: number;
  at: string;
}

export interface ProfileEvent {
  kind: "finished" | "completed" | "started" | "added" | "achievement";
  at: string;
  title: string;
  id: number | null;
  count: number;
  place: string | null;
}

export interface YearProgress {
  year: number;
  finished: number;
  byCategory: { key: string; name: string; count: number }[];
  games: number;
  read: number;
  watch: number;
  listen: number;
  play: number;
}

/** An entry of a Rewind (D-355): an item, a game, a song or an artist. */
export interface RewindEntry {
  id: number | null;
  title: string;
  place: string | null;
  /** Seconds, or plays for a song or an artist. */
  count: number;
  /** Its cover, kept with the Rewind. */
  cover: string | null;
  /** What its cover needs to keep its box and its framing (D-355). */
  kind?: "game" | "item" | null;
  handler?: Handler | null;
  category?: string | null;
  shape?: CoverShape | null;
  aspect?: number | null;
  platform?: ArcadePlatform | null;
  store?: ArcadeStore | null;
  view?: CoverView | null;
}

/** A year in Digitify (D-355). */
export interface Rewind {
  year: number;
  madeAt: string;
  closed: boolean;
  read: number;
  pictures: number;
  watch: number;
  listen: number;
  play: number;
  daysActive: number;
  streak: number;
  streakStart: string | null;
  streakEnd: string | null;
  months: number[];
  weekdays: number[];
  bestDay: string | null;
  bestDaySeconds: number;
  peakHour: number | null;
  firstDay: string | null;
  topGames: RewindEntry[];
  topReads: RewindEntry[];
  topWatches: RewindEntry[];
  topTracks: RewindEntry[];
  topArtists: RewindEntry[];
  tracksPlayed: number;
  artists: number;
  gamesPlayed: number;
  newGames: number;
  finished: number;
  finishedList: RewindEntry[];
  completed: RewindEntry[];
  added: number;
  addedByCategory: RewindEntry[];
  achievements: string[];
  previous: number | null;
}

export interface RewindList {
  offer: number | null;
  years: number[];
  saved: { year: number; closed: boolean; madeAt: string; total: number }[];
}

/** A picture in its frame (D-150): zoomed in 1 to 4 times, around a point 0 to 100 % across and down. */
export interface ProfileView {
  zoom: number;
  x: number;
  y: number;
}

/** A dynamic collection's filters (D-148); a game is in it when it passes every one that's set. */
export interface ArcadeCollectionRules {
  /** Words (or "phrases" in quotes) the name has: all of them, or any. */
  include: string;
  match: "all" | "any";
  /** Words the name doesn't have. */
  exclude: string;
  /** Consoles and launchers (Arcade's view keys); none means any. */
  views: string[];
  played: "any" | "played" | "never";
  /** Marked as completed or not (D-149). */
  completed: "any" | "yes" | "no";
  favorites: boolean;
  minRating: number | null;
}

/** An Arcade collection (D-148): the player's own, with its games, or dynamic, with its filters. */
export interface ArcadeCollection {
  id: number;
  name: string;
  dynamic: boolean;
  rules: Partial<ArcadeCollectionRules> | null;
  games: number[];
}

export interface ArcadeScanReport {
  found: number;
  added: number;
  missing: number;
  coversQueued: number;
}

/** A photo's own file (D-033), served by the core's private `digitify` scheme. */
export function pictureUrl(itemId: number): string {
  return `${MEDIA}/picture/${itemId}`;
}

/** A program found on this computer that could be added as a game (D-183). */
export interface ProgramEntry {
  name: string;
  path: string;
  icon: string | null;
}

/** A newer version of Digitify on GitHub, with this computer's file (D-181). */
export interface AppUpdate {
  version: string;
  current: string;
  page: string;
  kind: "windows" | "appImage" | "deb" | "arch";
  file: string;
  url: string;
  size: number;
  sums: string | null;
  deb: string | null;
}

/** A video's hover preview (D-179), once made; the key changes with its file. */
/** A game's clip straight from its file (D-275), for the popup on a game's details. */
export function gameClipUrl(itemId: number): string {
  return `${MEDIA}/clip/${itemId}`;
}

export function previewUrl(itemId: number, key: string): string {
  return `${MEDIA}/preview/${itemId}?k=${key}`;
}

/** A turn or mirror picked in the image viewer (D-033). */
export interface PictureView {
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
}

/** Artwork served by the core's private `digitify` scheme. */
/** An animated cover's key ends in `anim` (D-214), after its hash's 32 characters. */
function isAnimatedKey(key: string): boolean {
  return key.length > 32 && key.endsWith("anim");
}

/** A cover's address. An animated one moves (one file at any size), still with Lighter effects (D-214). */
export function artworkUrl(key: string, size: "thumb" | "cover" = "thumb"): string {
  if (isAnimatedKey(key)) return document.documentElement.dataset.perf === "light" ? `${MEDIA}/${size}/${key}?still` : `${MEDIA}/cover/${key}`;
  return `${MEDIA}/${size}/${key}`;
}

/** A page of an open book, at least `width` device pixels wide (the core rounds widths up). */
/** An audio CD track straight from the disc, as WAV. */
export function cdTrackUrl(letter: string, track: number): string {
  return `${MEDIA}/cd/${letter}/${track}`;
}

/** The ebook file of a digital copy, for the ebook reader. */
export function bookUrl(versionId: number): string {
  return `${MEDIA}/book/${versionId}`;
}

export function pageUrl(versionId: number, index: number, width: number): string {
  return `${MEDIA}/page/${versionId}/${index}?w=${Math.round(width)}`;
}

/** A track of the current ambient playlist (only files the user chose are served). */
export function ambientUrl(generation: number, id: number): string {
  return `${MEDIA}/ambient/${generation}/${id}`;
}

/** Tauri rejects with plain strings from Rust errors; normalize for display. */
export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
