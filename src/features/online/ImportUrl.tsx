import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleCheck, Cloud, Download, Link2, ListFilter, LoaderCircle, Plus, RotateCcw, Search, TriangleAlert, X } from "lucide-react";
import { api, errorText, type DownloadQuality, type OnlineEntry, type OnlineJob, type OnlinePreview } from "../../lib/api";
import { libraryChanged, useCategories } from "../../lib/queries";
import { useOnlineQueue } from "../../lib/transfers";
import { Dialog, Field, Switch } from "../../components/common";
import { DownloadOptions, useDownloadQuality } from "./DownloadDialog";
import { bytes, duration, longDuration, plural } from "../../lib/format";
import { usePlaylists } from "../music/Tracks";

/** What will happen to an entry: downloaded, saved online, already here, or not available. */
function EntryStatus({ entry, download }: { entry: OnlineEntry; download: boolean }) {
  if (!entry.available) return <span className="chip warning">Unavailable</span>;
  if (entry.existing != null) return <span className="chip">In your library</span>;
  if (entry.maybe)
    return (
      <span className="chip url-maybe-chip" title={`You have “${entry.maybe.title}”${entry.maybe.artist ? ` by ${entry.maybe.artist}` : ""}: maybe the same song`}>
        Maybe in your library
      </span>
    );
  if (entry.live)
    return (
      <span className="chip online-chip" title="Live now: saved as an online item; it can be downloaded once the stream is over">
        <Cloud size={12} /> Live
      </span>
    );
  if (entry.downloadable && download)
    return (
      <span className="chip accent" title="Downloaded into your library and available offline">
        <Download size={12} /> Download
      </span>
    );
  return (
    <span className="chip online-chip" title="Saved as a link that plays in the service's own player; needs a connection">
      <Cloud size={12} /> Online
    </span>
  );
}

/** What comes in ticked (D-372): every entry there to be had that isn't in the library, nor maybe is.
 *  A playlist comes in whole, two downloads at a time; there's no cap on how many are picked. */
const fresh = (entries: OnlineEntry[]) =>
  entries
    .map((entry, index) => (entry.available && entry.existing == null && !entry.maybe ? index : -1))
    .filter((i) => i >= 0);

/** Kilobits a second a download takes, roughly (D-372), for the size shown before importing. */
function rate(quality: DownloadQuality, audio: boolean): number {
  const sound = { mp3: 245, m4a: 190, original: 140 }[quality.audio] ?? 200;
  if (audio) return sound;
  const picture = { best: 6000, "2160": 20000, "1440": 10000, "1080": 5000, "720": 2500, "480": 1200 }[quality.video] ?? 5000;
  return picture + 160;
}

/** The links in what was pasted or typed: one, or several separated by spaces or lines (D-372). */
const linksIn = (text: string) => [...new Set(text.split(/\s+/).map((part) => part.trim()).filter((part) => /^(https?:\/\/|www\.)|\.[a-z]{2,}\//i.test(part)))];

/** One link asked for (D-373): being looked up, found, or not. */
type Looked = { id: number; url: string; busy: boolean; preview?: OnlinePreview; error?: string };

/** Several links' lists as one (D-372): their entries one after another, each thing once. */
function merged(found: OnlinePreview[], failed: string[]): OnlinePreview {
  const seen = new Set<string>();
  const entries = found.flatMap((preview) => preview.entries).filter((entry) => {
    const key = `${entry.provider}:${entry.externalId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    ...found[0],
    service: [...new Set(found.map((preview) => preview.service))].join(", "),
    kind: "playlist",
    collection: true,
    title: plural(found.length + failed.length, "link"),
    creator: found.map((preview) => preview.title).join(" · "),
    entries,
    notes: [...found.flatMap((preview) => preview.notes), ...failed],
  };
}

/** One post of X or Instagram with several videos in it (D-389): a post, not a playlist. */
const isPost = (preview: OnlinePreview) => preview.kind === "video" && ["x", "instagram", "tiktok"].includes(preview.provider);

/** What each kind of link menu takes (D-134): the sites it downloads from, and what's online only. */
const SITES = {
  music: {
    what: "Songs, albums and playlists, downloaded as sound (or saved online).",
    sites: ["YouTube Music", "YouTube (the sound)", "SoundCloud", "Bandcamp", "Mixcloud", "Internet Archive"],
    online: "Spotify: saved online, as its music is DRM-protected.",
    files: "Direct links to audio files: MP3, FLAC, M4A, Opus, OGG, WAV.",
  },
  video: {
    what: "Videos, playlists and channels, downloaded into Videos (or saved online).",
    sites: ["YouTube", "X (Twitter)", "Instagram (posts and reels)", "TikTok", "Twitch (past broadcasts)", "Dailymotion", "Internet Archive", "Bilibili", "Vimeo (videos that don't ask to sign in)"],
    online: "Live streams: saved online until they're over.",
    files: "Direct links to video files: MP4, MKV, WebM, MOV.",
  },
} as const;

/** An entry as this menu takes it: music in the music menu, videos in the videos menu (D-134). */
function fitFor(entry: OnlineEntry, mode: "music" | "video"): OnlineEntry {
  if (mode === "video" && entry.audio && entry.provider !== "youtube") return { ...entry, available: false, downloadable: false, reason: "It's music: add it from Music." };
  if (mode === "music" && entry.provider === "web" && !entry.audio) return { ...entry, available: false, downloadable: false, reason: "It's a video file: add it from Videos." };
  return entry;
}

/**
 * Adding from a link (D-028, D-133, D-134): one menu for music (a music category) and one for
 * videos (Videos), each saying which sites and links it takes. Paste a link (or several, D-372), see
 * what it holds, pick what to import: a whole playlist if you like, found in its list by name, with
 * what's new alone shown, and its length and download size. What can be downloaded (direct files,
 * and through yt-dlp YouTube, SoundCloud and the other sites it knows) is downloaded and kept
 * offline, as sound in the music menu and as video in the videos one; the rest (Spotify, live
 * streams) is saved as online items played in the service's own player. Songs can go into a new
 * playlist or one of yours, videos into a new collection or one of yours. In the music menu, songs
 * you already have from your own files (same name and artist) say so. Videos go to Videos; one can
 * go to Movies & Series from there.
 */
export function ImportUrlDialog({ category, onClose }: { category: string | null; onClose: () => void }) {
  const categories = useCategories();
  const open = category != null;
  const onOpenChange = (next: boolean) => !next && onClose();
  const target = categories.data?.find((c) => c.key === category);
  const mode: "music" | "video" = target?.handler === "audio" ? "music" : "video";
  const sites = SITES[mode];
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The links asked for (D-373), each looked up on its own: one more is added to them, never in place.
  const [links, setLinks] = useState<Looked[]>([]);
  const nextLink = useRef(0);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [download, setDownload] = useState(true);
  // A playlist's songs go into a Digitify playlist and its videos into a collection (D-146), on by
  // default for a playlist; a new one by its name, or one of yours (D-372).
  const [group, setGroup] = useState(true);
  const [into, setInto] = useState<"new" | number>("new");
  const [groupName, setGroupName] = useState("");
  const [find, setFind] = useState("");
  const [onlyNew, setOnlyNew] = useState(false);
  const lastClicked = useRef<number | null>(null);
  const [quality] = useDownloadQuality();
  const playlists = usePlaylists();
  const collections = useQuery({ queryKey: ["collection-tree", "videos"], queryFn: () => api.collectionTree("videos"), enabled: open && mode === "video" });

  useEffect(() => {
    if (!open) return;
    setUrl("");
    setLinks([]);
    setError(null);
    setBusy(false);
  }, [open]);

  // Several links (D-372, D-373): each looked up as it's added, one list of them all.
  const found = links.flatMap((link) => (link.preview ? [link.preview] : []));
  const failed = links.flatMap((link) => (link.error ? [`Couldn't look up ${link.url}: ${link.error}`] : []));
  const looking = links.some((link) => link.busy);
  const preview = useMemo<OnlinePreview | null>(
    () => (found.length === 0 ? null : found.length === 1 && links.length === 1 ? found[0] : merged(found, failed)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [links],
  );
  const lookError = !found.length && !looking && failed.length ? (links.length === 1 ? (links[0].error ?? null) : failed.join(" ")) : null;

  const look = (text = url) => {
    const given = linksIn(text);
    const asked = (given.length ? given : [text.trim()].filter(Boolean)).filter((link) => !links.some((had) => had.url === link));
    setUrl("");
    if (!asked.length) return;
    setError(null);
    const added = asked.map((link) => ({ id: nextLink.current++, url: link, busy: true }));
    setLinks((current) => [...current, ...added]);
    for (const link of added) {
      api.onlineInspect(link.url, mode === "music").then(
        (preview) => setLinks((current) => current.map((had) => (had.id === link.id ? { ...had, busy: false, preview } : had))),
        (reason) => setLinks((current) => current.map((had) => (had.id === link.id ? { ...had, busy: false, error: errorText(reason) } : had))),
      );
    }
  };

  const entries = useMemo(() => (preview?.entries ?? []).map((entry) => fitFor(entry, mode)), [preview, mode]);

  // As links come and go the list changes: what was ticked stays ticked, what's new comes in as a
  // first look would tick it (D-373). One link that's a playlist goes into a playlist of its name.
  const before = useRef<{ entries: OnlineEntry[]; count: number }>({ entries: [], count: 0 });
  useEffect(() => {
    const was = before.current;
    before.current = { entries, count: found.length };
    const keyOf = (entry: OnlineEntry) => `${entry.provider}:${entry.externalId}`;
    setChosen((current) => {
      const ticked = new Map(was.entries.map((entry, index) => [keyOf(entry), current.has(index)]));
      const tickedNow = fresh(entries);
      return new Set(entries.map((entry, index) => ((ticked.get(keyOf(entry)) ?? tickedNow.includes(index)) ? index : -1)).filter((i) => i >= 0));
    });
    if (was.count !== found.length) {
      const one = found.length === 1 && links.length === 1 ? found[0] : null;
      setGroup(!!one?.collection && !isPost(one));
      setGroupName(one?.title ?? "");
      setInto("new");
      lastClicked.current = null;
    }
    if (!entries.length) {
      setFind("");
      setOnlyNew(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries]);
  // The menu decides: sound in the music one, video in the videos one (D-134).
  const picked = entries.filter((_, index) => chosen.has(index)).map((entry) => ({ ...entry, audio: mode === "music" }));
  const anyDownloadable = entries.some((entry) => entry.downloadable);
  const viaYtdlp = download && picked.some((entry) => entry.ytdlp);
  const offlineTracks = picked.filter((entry) => (entry.downloadable && download) || entry.existing != null).length;
  const here = entries.filter((entry) => entry.existing != null).length;
  // Songs that may be yours left unticked (D-372); Select all ticks them too.
  const maybes = entries.filter((entry, index) => entry.existing == null && entry.maybe && !chosen.has(index)).length;
  const anyVideo = mode === "video" && entries.length > 0;
  const groupShown = mode === "music" ? offlineTracks > 0 : anyVideo;
  const grouping = groupShown && group && (into !== "new" || groupName.trim() !== "");

  // Found by name, and what's new alone (D-372).
  const needle = find.trim().toLowerCase();
  const shown = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => !needle || `${entry.title} ${entry.creator ?? ""}`.toLowerCase().includes(needle))
    .filter(({ entry }) => !onlyNew || (entry.available && entry.existing == null));

  // How long, and how much to download, roughly (D-372).
  const seconds = picked.reduce((sum, entry) => sum + (entry.durationSec ?? 0), 0);
  const toDownload = download ? picked.filter((entry) => entry.downloadable && entry.existing == null) : [];
  const size = toDownload.reduce((sum, entry) => sum + ((entry.durationSec ?? 0) * rate(quality, mode === "music") * 1000) / 8, 0);
  const totals = [plural(picked.length, "item") + " selected", seconds >= 60 ? longDuration(seconds) : seconds > 0 ? `${Math.round(seconds)} s` : null, size > 0 ? `about ${bytes(size)} to download` : null].filter(Boolean).join(" · ");

  const start = async () => {
    if (!preview || picked.length === 0 || !category) return;
    setBusy(true);
    setError(null);
    try {
      await api.onlineImport({
        entries: picked,
        musicCategory: mode === "music" ? category : "music",
        videoCategory: "videos",
        download,
        playlistName: mode === "music" && grouping && into === "new" ? groupName : null,
        collectionName: mode === "video" && grouping && into === "new" ? groupName : null,
        playlistId: mode === "music" && grouping && into !== "new" ? into : null,
        collectionId: mode === "video" && grouping && into !== "new" ? into : null,
        quality,
      });
      onClose();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  // A click ticks or unticks one; with Shift, every one shown from the last clicked to it (D-372).
  const toggle = (index: number, range: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      const on = !current.has(index);
      const from = lastClicked.current;
      const span =
        range && from != null
          ? shown.map((row) => row.index).filter((i) => i >= Math.min(from, index) && i <= Math.max(from, index))
          : [index];
      for (const i of span) {
        if (!entries[i]?.available) continue;
        if (on) next.add(i);
        else next.delete(i);
      }
      lastClicked.current = index;
      return next;
    });

  const groupLabel = mode === "music" ? "Put them in a playlist" : "Put them in a collection";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      // With a list (D-372): the list and the options side by side, filling the window, so
      // nothing but the list scrolls.
      className={preview ? `url-dialog has-preview${entries.length > 1 ? " has-list" : ""}` : "url-dialog"}
      title={`Add ${mode === "music" ? (target?.name ?? "music") : "videos"} from a link`}
      description="Digitify goes online only to look the link up and to download."
      footer={
        <>
          {preview && picked.length > 0 && <span className="muted url-totals">{totals}</span>}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!preview || picked.length === 0 || busy || looking} onClick={() => void start()}>
            {picked.length > 1 ? `Import ${picked.length.toLocaleString()} items` : "Import"}
          </button>
        </>
      }
    >
      {!preview && (
        <div className="url-sites" aria-label="What this takes">
          <p>{sites.what}</p>
          <div className="url-site-list">
            {sites.sites.map((site) => (
              <span key={site} className="chip">
                {site}
              </span>
            ))}
            <span className="muted">and many more sites yt-dlp knows</span>
          </div>
          <p className="hint">{sites.online}</p>
          <p className="hint">{sites.files}</p>
          <p className="hint">Several links come in as one list: paste them together, or one after another, each added to the ones before.</p>
          {mode === "video" && <p className="hint">To make one a movie or a series' episode: Movies & Series › Add › From Videos.</p>}
        </div>
      )}
      <form
        className="url-row"
        onSubmit={(event) => {
          event.preventDefault();
          void look();
        }}
      >
        <label className="search-pill url-field">
          <Link2 size={16} aria-hidden />
          <input
            type="text"
            autoFocus
            placeholder={
              links.length
                ? "Paste another link to add it"
                : mode === "music"
                  ? "Paste a link to a song, album or playlist (or several)"
                  : "Paste a link to a video, post, playlist or channel (or several)"
            }
            aria-label="Link"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text").trim();
              // A link pasted is added to the ones already there (D-373); several lines, several links.
              if (pasted && linksIn(pasted).length) {
                event.preventDefault();
                look(`${url} ${pasted}`);
              }
            }}
          />
        </label>
        <button type="submit" className="btn" disabled={busy || !url.trim()}>
          {links.length ? <Plus size={15} /> : <Search size={15} />} {links.length ? "Add" : "Look up"}
        </button>
      </form>
      {links.length > 0 && (
        <ul className="url-links" aria-label="Links">
          {links.map((link) => (
            <li key={link.id} className={`chip url-link${link.error ? " warning" : ""}`} title={link.error ? `Couldn't look it up: ${link.error}` : link.url}>
              {link.busy ? <LoaderCircle size={12} className="spin" aria-label="Looking it up" /> : link.error ? <TriangleAlert size={12} aria-hidden /> : <Link2 size={12} aria-hidden />}
              <span className="url-link-text">{link.preview ? `${link.preview.title} · ${plural(link.preview.entries.length, "item")}` : link.url}</span>
              <button type="button" className="url-link-remove" aria-label={`Remove ${link.url}`} onClick={() => setLinks((current) => current.filter((had) => had.id !== link.id))}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(error ?? lookError) && <div className="dialog-error">{error ?? lookError}</div>}

      {preview && (
        <div className="url-columns">
          <div className="url-main">
          <div className="url-preview">
            {preview.thumbnail ? <img src={preview.thumbnail} alt="" className="url-thumb" referrerPolicy="no-referrer" /> : <span className="url-thumb" />}
            <div className="url-preview-text">
              <span className="eyebrow">
                {preview.service} · {links.length > 1 ? plural(entries.length, "item") : preview.collection ? `${isPost(preview) ? "Post" : preview.kind === "album" ? "Album" : "Playlist"} · ${plural(entries.length, "item")}` : mode === "music" ? "Music" : "Video"}
              </span>
              <strong>{preview.title}</strong>
              {preview.creator && <span className="muted url-preview-creator">{preview.creator}</span>}
            </div>
          </div>
          {preview.notes.map((note) => (
            <p key={note} className="hint url-note">
              {note}
            </p>
          ))}

          {entries.length > 1 && (
            <div className="url-select">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setChosen(new Set(entries.map((entry, index) => (entry.available && entry.existing == null ? index : -1)).filter((i) => i >= 0)))}>
                Select all
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setChosen(new Set())}>
                Select none
              </button>
              <button type="button" className="btn btn-sm btn-ghost" aria-pressed={onlyNew} onClick={() => setOnlyNew((on) => !on)} title="Hide what's in your library and what isn't available">
                <ListFilter size={14} /> Only new
              </button>
              <label className="search-pill url-find">
                <Search size={14} aria-hidden />
                <input type="search" placeholder="Find in this list" aria-label="Find in this list" value={find} onChange={(event) => setFind(event.target.value)} />
              </label>
              <span className="hint url-select-hint">
                {[`${picked.length.toLocaleString()} of ${entries.length.toLocaleString()} selected`, here > 0 ? `${here} already in your library` : null, maybes > 0 ? `${maybes} maybe in your library, not selected` : null]
                  .filter(Boolean)
                  .join(" · ")}
                . Shift+click ticks every one between. They download two at a time.
              </span>
            </div>
          )}
          <ul className="url-entries">
            {shown.map(({ entry, index }) => (
              <li key={`${entry.externalId}:${index}`} className={entry.available ? "" : "off"}>
                <label>
                  <span className="url-entry-number" aria-hidden>{index + 1}</span>
                  <input
                    type="checkbox"
                    checked={chosen.has(index)}
                    disabled={!entry.available}
                    onChange={(event) => toggle(index, "shiftKey" in event.nativeEvent && (event.nativeEvent as MouseEvent).shiftKey)}
                  />
                  {entry.thumbnail ? <img src={entry.thumbnail} alt="" className="url-entry-thumb" referrerPolicy="no-referrer" loading="lazy" /> : <span className="url-entry-thumb" />}
                  <span className="url-entry-text">
                    <strong>{entry.title}</strong>
                    <span className="muted">{[entry.creator, duration((entry.durationSec ?? 0) * 1000)].filter(Boolean).join(" · ")}</span>
                    {entry.reason && <span className="hint">{entry.reason}</span>}
                    {entry.existing == null && entry.maybe && (
                      <span className="hint">
                        You have “{entry.maybe.title}”{entry.maybe.artist ? ` by ${entry.maybe.artist}` : ""}
                      </span>
                    )}
                  </span>
                  <EntryStatus entry={entry} download={download} />
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="url-entries-none muted">Nothing here{needle ? ` matches “${find.trim()}”` : " is new"}.</li>}
          </ul>
          </div>

          <div className="url-options">
            {anyDownloadable && (
              <Field
                label="Downloads"
                hint={`Downloaded files go into your library folder and play offline, like your own files.${mode === "music" ? " Videos come in as their sound." : ""} ${sites.online}`}
              >
                <label className="inline">
                  <Switch checked={download} onChange={setDownload} label="Download" /> Download, to keep and play offline
                </label>
              </Field>
            )}
            {viaYtdlp && <DownloadOptions video={mode === "video"} audio={mode === "music"} />}
            {groupShown && (
              <Field
                label={mode === "music" ? "Playlist" : "Collection"}
                hint={
                  mode === "music"
                    ? "Holds the songs that are available offline, in the original order: a new playlist, or one of yours (they're added after its songs). Songs saved online stay out of playlists."
                    : "The videos go into a collection in Videos: a new one, or one of yours."
                }
              >
                <label className="inline">
                  <Switch checked={group} onChange={setGroup} label={groupLabel} /> {groupLabel}
                </label>
                {group && (
                  <div className="url-group">
                    <select className="select" aria-label={mode === "music" ? "Which playlist" : "Which collection"} value={String(into)} onChange={(event) => setInto(event.target.value === "new" ? "new" : Number(event.target.value))}>
                      <option value="new">{mode === "music" ? "New playlist" : "New collection"}</option>
                      {mode === "music"
                        ? (playlists.data ?? []).map((playlist) => (
                            <option key={playlist.id} value={playlist.id}>
                              {playlist.name} ({playlist.tracks})
                            </option>
                          ))
                        : (collections.data ?? []).map((node) => (
                            <option key={node.id} value={node.id}>
                              {"\u2003".repeat(node.depth)}
                              {node.name}
                            </option>
                          ))}
                    </select>
                    {into === "new" && <input className="input" aria-label={mode === "music" ? "Playlist name" : "Collection name"} placeholder="Its name" value={groupName} maxLength={120} onChange={(event) => setGroupName(event.target.value)} />}
                  </div>
                )}
              </Field>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

const STATE_TEXT: Record<OnlineJob["state"], string> = {
  pending: "Waiting",
  working: "",
  done: "",
  skipped: "Already in your library",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function jobText(job: OnlineJob): string {
  if (job.state === "working") return job.action === "download" ? `Downloading ${Math.round((job.progress ?? 0) * 100)}%` : "Saving";
  if (job.state === "done") return job.action === "download" ? "Downloaded · offline" : "Added · online";
  if (job.state === "failed" || job.state === "skipped") return job.error ?? STATE_TEXT[job.state];
  return STATE_TEXT[job.state];
}

export function JobIcon({ job }: { job: OnlineJob }): ReactNode {
  switch (job.state) {
    case "working":
      return <LoaderCircle size={16} className="spin" aria-hidden />;
    case "done":
      return <CircleCheck size={16} color="var(--success)" aria-hidden />;
    case "skipped":
      return <Check size={16} aria-hidden />;
    case "failed":
      return <TriangleAlert size={16} color="var(--warning)" aria-hidden />;
    default:
      return job.action === "download" ? <Download size={16} aria-hidden /> : <Cloud size={16} aria-hidden />;
  }
}

/**
 * Links coming in (D-028) refresh the Library as each one lands. What's coming in shows in the bar
 * at the bottom and its Downloads & Imports page (D-217, D-218); no panel in the corner (D-232).
 */
export function OnlineQueueRefresh() {
  const queryClient = useQueryClient();
  const jobs = useOnlineQueue();
  const finished = useMemo(() => jobs.filter((job) => job.state === "done" || job.state === "skipped").length, [jobs]);
  useEffect(() => {
    if (finished) libraryChanged(queryClient);
  }, [finished, queryClient]);
  return <ImportSummary jobs={jobs} />;
}

interface Ended {
  batch: number;
  added: number;
  here: number;
  failed: number;
  cancelled: number;
}

/**
 * When an import ends (D-372): how many came in, how many were already there, how many failed, with
 * Retry failed. Said for an import of several, or one that failed; it goes by itself after a while
 * unless something failed.
 */
function ImportSummary({ jobs }: { jobs: OnlineJob[] }) {
  const running = useRef(new Set<number>());
  const [ended, setEnded] = useState<Ended | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const batches = new Map<number, OnlineJob[]>();
    for (const job of jobs) batches.set(job.batch, [...(batches.get(job.batch) ?? []), job]);
    for (const [batch, list] of batches) {
      const active = list.some((job) => job.state === "pending" || job.state === "working");
      if (active) {
        running.current.add(batch);
        if (ended?.batch === batch) setEnded(null);
      } else if (running.current.has(batch)) {
        running.current.delete(batch);
        const count = (state: OnlineJob["state"]) => list.filter((job) => job.state === state).length;
        const summary = { batch, added: count("done"), here: count("skipped"), failed: count("failed"), cancelled: count("cancelled") };
        if (list.length > 1 || summary.failed > 0) setEnded(summary);
      }
    }
  }, [jobs, ended]);

  useEffect(() => {
    if (!ended || ended.failed > 0) return;
    const t = window.setTimeout(() => setEnded(null), 9000);
    return () => window.clearTimeout(t);
  }, [ended]);

  if (!ended) return null;
  const parts = [
    ended.added ? `${ended.added.toLocaleString()} added` : null,
    ended.here ? `${ended.here.toLocaleString()} already in your library` : null,
    ended.failed ? `${ended.failed.toLocaleString()} failed` : null,
    ended.cancelled ? `${ended.cancelled.toLocaleString()} cancelled` : null,
  ].filter(Boolean);
  const retry = async () => {
    setRetrying(true);
    try {
      await api.onlineRetry(ended.batch);
    } finally {
      setRetrying(false);
    }
  };
  return (
    <div className="achievement-notice import-summary" role="status">
      <span className={`achievement-medal${ended.failed ? " import-summary-failed" : ""}`} aria-hidden>
        {ended.failed ? <TriangleAlert size={20} /> : <CircleCheck size={20} />}
      </span>
      <div>
        <strong>Import finished</strong>
        <span>{parts.join(" · ") || "Nothing came in"}</span>
      </div>
      {ended.failed > 0 && (
        <button type="button" className="btn btn-sm" disabled={retrying} onClick={() => void retry()}>
          <RotateCcw size={14} /> Retry failed
        </button>
      )}
      <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setEnded(null)}>
        <X size={16} />
      </button>
    </div>
  );
}
