import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import { FilePlus, Globe, MicVocal, Replace, Search, X } from "lucide-react";
import { api, errorText, type LrcCheck, type LyricsInfo, type OnlineLyrics } from "../../lib/api";
import { plural } from "../../lib/format";
import { Marquee } from "../../components/Marquee";

/** A song whose lyrics can be set: its part's id, number and title. */
export interface LyricsTrack {
  id: number;
  number: number | null;
  title: string | null;
}

function clock(seconds: number | null): string {
  if (seconds == null) return "";
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Lyrics found on LRCLIB for one song (D-316): its own record first, then those like it, each
 * with its first lines; one picked is kept in the library. One that may be another song's (another
 * title, another length) is asked about first. Nothing but the song's title, artist, album and
 * length is sent, and only when asked.
 */
function OnlineFinder({ track, title, onUsed, onClose }: { track: LyricsTrack; title: string; onUsed: () => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState<string | undefined>(undefined);
  const found = useQuery({ queryKey: ["lyrics-online", track.id, query ?? ""], queryFn: () => api.lyricsOnlineFind(track.id, query), staleTime: 5 * 60_000, retry: false });
  const [sure, setSure] = useState<number | null>(null);
  const [using, setUsing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const use = async (choice: OnlineLyrics) => {
    if (choice.doubt && sure !== choice.id) return setSure(choice.id);
    setUsing(choice.id);
    setError(null);
    try {
      await api.lyricsOnlineUse(track.id, choice.id);
      onUsed();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setUsing(null);
    }
  };
  const list = found.data ?? [];
  return (
    <div className="lyrics-online" aria-label={`Lyrics for ${title} on LRCLIB`}>
      <form
        className="lyrics-online-search"
        onSubmit={(event) => {
          event.preventDefault();
          setSure(null);
          setQuery(typed.trim() || undefined);
        }}
      >
        <input className="input" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Look for another title or artist" aria-label="Look for" />
        <button type="submit" className="btn btn-sm" disabled={found.isFetching}>
          <Search size={14} /> Search
        </button>
        <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={onClose}>
          <X size={15} />
        </button>
      </form>
      {found.isFetching ? (
        <p className="muted">Looking on LRCLIB…</p>
      ) : found.error ? (
        <div className="dialog-error">{errorText(found.error)}</div>
      ) : list.length === 0 ? (
        <p className="muted">Nothing on LRCLIB for that. Look for it under another title or artist above.</p>
      ) : (
        <ul className="lyrics-online-list">
          {list.map((choice) => (
            <li key={choice.id} className={choice.exact ? "exact" : undefined}>
              <div className="lyrics-online-head">
                <span className="lyrics-online-name">
                  {/* Sliding when too long for the room (D-349), as names do elsewhere. */}
                  <strong>
                    <Marquee text={choice.title} />
                  </strong>
                  <small className="muted">
                    <Marquee text={[choice.artist, choice.album, clock(choice.seconds)].filter(Boolean).join(" · ")} />
                  </small>
                </span>
                <span className="lyrics-online-tags">
                  {choice.exact && <span className="chip accent">This song</span>}
                  <span className="chip">{choice.instrumental ? "Instrumental" : choice.synced ? "Timed" : "Words only"}</span>
                </span>
                <button
                  type="button"
                  className={`btn btn-sm${choice.exact && sure !== choice.id ? " btn-primary" : ""}`}
                  disabled={choice.instrumental || using != null}
                  title={choice.instrumental ? "No words to show" : "Use these lyrics for this song"}
                  onClick={() => void use(choice)}
                >
                  {using === choice.id ? "Using…" : sure === choice.id ? "Use it anyway" : "Use"}
                </button>
              </div>
              {choice.preview.length > 0 && <p className="lyrics-online-preview">{choice.preview.join(" / ")}</p>}
              {choice.doubt && <small className={sure === choice.id ? "lyrics-online-doubt asking" : "lyrics-online-doubt"}>{choice.doubt}</small>}
            </li>
          ))}
        </ul>
      )}
      {error && <div className="dialog-error">{error}</div>}
      <small className="muted lyrics-online-note">From LRCLIB. Only the song's title, artist, album and length are sent; the lyrics you use are kept in Digitify, and your music files aren't touched.</small>
    </div>
  );
}

function status(info: LyricsInfo | undefined): string {
  if (!info) return "Looking…";
  if (!info.source) return "No lyrics";
  const what = `${info.synced ? "timed" : "words only"}, ${plural(info.lines, "line")}`;
  if (info.source === "added") return `“${info.name}”, added in Digitify · ${what}`;
  if (info.source === "lrclib") return `${info.name}, from LRCLIB · ${what}`;
  if (info.source === "file") return `“${info.name}” beside the song · ${what}`;
  return `From the song's tags · ${what}`;
}

/**
 * Lyrics in Edit details (D-292): each song's, and where they come from (a .lrc added in Digitify,
 * one beside the song, or its tags). A .lrc is added, replaced or taken off here at once; one that
 * names another song, or runs past this one's end, is asked about first. The .lrc is only read.
 */
export function LyricsEditor({ tracks, findFirst = false }: { tracks: LyricsTrack[]; findFirst?: boolean }) {
  const queryClient = useQueryClient();
  const ids = tracks.map((track) => track.id);
  const info = useQuery({ queryKey: ["lyrics-info", ids.join(",")], queryFn: () => api.lyricsInfo(ids), enabled: ids.length > 0 });
  const [asking, setAsking] = useState<{ part: number; path: string; check: LrcCheck } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<{ part: number; text: string } | null>(null);
  // LRCLIB (D-316): the song being looked for, and Find for all's outcome.
  // From Now playing's Change lyrics (D-321), LRCLIB's finds open at once.
  const [finding, setFinding] = useState<number | null>(findFirst && tracks.length === 1 ? tracks[0].id : null);
  const [all, setAll] = useState<{ busy: boolean; text: string | null; failed?: boolean }>({ busy: false, text: null });
  const changed = (part: number) => {
    void queryClient.invalidateQueries({ queryKey: ["lyrics-info"] });
    void queryClient.invalidateQueries({ queryKey: ["lyrics", part] });
  };
  const act = async (part: number, action: () => Promise<unknown>) => {
    setBusy(part);
    setError(null);
    try {
      await action();
      changed(part);
    } catch (reason) {
      setError({ part, text: errorText(reason) });
    } finally {
      setBusy(null);
    }
  };
  const add = (part: number, path: string) =>
    act(part, async () => {
      await api.lyricsAdd(part, path);
      setAsking(null);
    });
  const pick = async (track: LyricsTrack) => {
    setError(null);
    setAsking(null);
    const path = await open({ multiple: false, title: `Lyrics for ${track.title || "this song"}`, filters: [{ name: "Lyrics", extensions: ["lrc"] }] });
    if (typeof path !== "string") return;
    try {
      const check = await api.lyricsCheck(track.id, path);
      if (check.doubt) setAsking({ part: track.id, path, check });
      else await add(track.id, path);
    } catch (reason) {
      setError({ part: track.id, text: errorText(reason) });
    }
  };
  const byPart = new Map((info.data ?? []).map((entry) => [entry.part, entry]));
  const without = info.data ? tracks.filter((track) => !byPart.get(track.id)?.source).map((track) => track.id) : [];
  const findAll = async () => {
    setAll({ busy: true, text: null });
    try {
      const done = await api.lyricsOnlineAll(without);
      void queryClient.invalidateQueries({ queryKey: ["lyrics-info"] });
      void queryClient.invalidateQueries({ queryKey: ["lyrics"] });
      setAll({
        busy: false,
        text:
          done.found === 0
            ? `LRCLIB has none of the ${plural(done.looked, "song")} as they are here. Find lyrics on a song to look for it another way.`
            : `Found lyrics for ${done.found} of the ${plural(done.looked, "song")} without them.${done.found < done.looked ? " Find lyrics on the others to look for them another way." : ""}`,
      });
    } catch (reason) {
      setAll({ busy: false, text: errorText(reason), failed: true });
    }
  };
  return (
    <>
    {tracks.length > 1 && (without.length > 0 || all.text) && (
      <div className="lyrics-editor-all">
        {without.length > 0 && (
          <button type="button" className="btn btn-sm" disabled={all.busy} title="Each song's own lyrics on LRCLIB, by its title, artist and length" onClick={() => void findAll()}>
            <Globe size={14} /> {all.busy ? `Looking for ${plural(without.length, "song")}…` : `Find lyrics for the ${plural(without.length, "song")} without them`}
          </button>
        )}
        {all.text && <small className={all.failed ? "dialog-error" : "muted"}>{all.text}</small>}
      </div>
    )}
    <ul className="lyrics-editor">
      {tracks.map((track, index) => {
        const entry = byPart.get(track.id);
        const added = entry?.source === "added" || entry?.source === "lrclib";
        const title = track.title || `Track ${track.number ?? index + 1}`;
        return (
          <li key={track.id}>
            <div className="lyrics-editor-row">
              <MicVocal size={17} aria-hidden />
              <span className="lyrics-editor-text">
                <strong>
                  <Marquee text={`${tracks.length > 1 && track.number != null ? `${track.number}. ` : ""}${title}`} />
                </strong>
                <small className="muted">{status(entry)}</small>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!entry}
                aria-expanded={finding === track.id}
                title="Look for this song's lyrics on LRCLIB"
                onClick={() => setFinding(finding === track.id ? null : track.id)}
              >
                <Globe size={14} /> Find lyrics
              </button>
              {added ? (
                <>
                  <button type="button" className="btn btn-sm" disabled={busy === track.id} title="Use another .lrc instead" onClick={() => void pick(track)}>
                    <Replace size={14} /> Replace…
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy === track.id}
                    aria-label={`Remove the lyrics added to ${title}`}
                    title={entry?.source === "lrclib" ? "Remove these lyrics from Digitify" : "Remove these lyrics from Digitify (the .lrc file isn't touched)"}
                    onClick={() => void act(track.id, () => api.lyricsRemove(track.id))}
                  >
                    <X size={15} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy === track.id || !entry}
                  title={entry?.source ? "Used instead of the lyrics it has now" : "Pick the song's .lrc file"}
                  onClick={() => void pick(track)}
                >
                  <FilePlus size={14} /> Add .lrc…
                </button>
              )}
            </div>
            {finding === track.id && (
              <OnlineFinder
                track={track}
                title={title}
                onClose={() => setFinding(null)}
                onUsed={() => {
                  setFinding(null);
                  changed(track.id);
                }}
              />
            )}
            {asking?.part === track.id && (
              <div className="notice warning lyrics-editor-doubt" role="alert">
                <span>
                  {asking.check.doubt} Use “{asking.check.name}” for “{title}” anyway?
                </span>
                <span className="lyrics-editor-doubt-actions">
                  <button type="button" className="btn btn-sm" onClick={() => setAsking(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy === track.id} onClick={() => void add(track.id, asking.path)}>
                    Use it anyway
                  </button>
                </span>
              </div>
            )}
            {error?.part === track.id && <div className="dialog-error">{error.text}</div>}
          </li>
        );
      })}
    </ul>
    </>
  );
}
