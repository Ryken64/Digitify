import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import { FilePlus, MicVocal, Replace, X } from "lucide-react";
import { api, errorText, type LrcCheck, type LyricsInfo } from "../../lib/api";
import { plural } from "../../lib/format";

/** A song whose lyrics can be set: its part's id, number and title. */
interface LyricsTrack {
  id: number;
  number: number | null;
  title: string | null;
}

function status(info: LyricsInfo | undefined): string {
  if (!info) return "Looking…";
  if (!info.source) return "No lyrics";
  const what = `${info.synced ? "timed" : "words only"}, ${plural(info.lines, "line")}`;
  if (info.source === "added") return `“${info.name}”, added in Digitify · ${what}`;
  if (info.source === "file") return `“${info.name}” beside the song · ${what}`;
  return `From the song's tags · ${what}`;
}

/**
 * Lyrics in Edit details (D-292): each song's, and where they come from (a .lrc added in Digitify,
 * one beside the song, or its tags). A .lrc is added, replaced or taken off here at once; one that
 * names another song, or runs past this one's end, is asked about first. The .lrc is only read.
 */
export function LyricsEditor({ tracks }: { tracks: LyricsTrack[] }) {
  const queryClient = useQueryClient();
  const ids = tracks.map((track) => track.id);
  const info = useQuery({ queryKey: ["lyrics-info", ids.join(",")], queryFn: () => api.lyricsInfo(ids), enabled: ids.length > 0 });
  const [asking, setAsking] = useState<{ part: number; path: string; check: LrcCheck } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<{ part: number; text: string } | null>(null);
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
  return (
    <ul className="lyrics-editor">
      {tracks.map((track, index) => {
        const entry = byPart.get(track.id);
        const added = entry?.source === "added";
        const title = track.title || `Track ${track.number ?? index + 1}`;
        return (
          <li key={track.id}>
            <div className="lyrics-editor-row">
              <MicVocal size={17} aria-hidden />
              <span className="lyrics-editor-text">
                <strong title={title}>
                  {tracks.length > 1 && track.number != null ? `${track.number}. ` : ""}
                  {title}
                </strong>
                <small className="muted">{status(entry)}</small>
              </span>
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
                    title="Remove these lyrics from Digitify (the .lrc file isn't touched)"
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
  );
}
