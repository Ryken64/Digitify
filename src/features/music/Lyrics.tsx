import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Track } from "../../lib/api";
import { LyricsEditor } from "./LyricsEditor";

/**
 * A song's lyrics in Now playing (D-267): timed ones follow it, the line being sung lit and kept in
 * view, and a click on a line goes there; plain ones show as text. From a .lrc file beside the song
 * (with its name) or from its tags. A song with none can have them found on LRCLIB right here (D-316),
 * or a .lrc added, as in Edit details.
 */
export function LyricsView({ track, time, onSeek }: { track: Track | null; time: number; onSeek: (seconds: number) => void }) {
  const lyrics = useQuery({ queryKey: ["lyrics", track?.id], queryFn: () => api.trackLyrics(track!.id), enabled: !!track });
  const list = useRef<HTMLOListElement>(null);
  const lines = lyrics.data?.synced ?? null;
  // The line being sung: the last one whose time has come.
  let current = -1;
  if (lines) {
    for (let i = 0; i < lines.length && lines[i].time <= time + 0.15; i++) current = i;
  }
  useEffect(() => {
    if (current < 0) return;
    const line = list.current?.children[current] as HTMLElement | undefined;
    line?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [current]);

  if (!track) return <p className="now-queue-empty">Play a song to see its lyrics.</p>;
  if (lyrics.isLoading) return null;
  if (!lyrics.data) {
    return (
      <div className="lyrics-none">
        <p className="now-queue-empty">
          No lyrics for this song. Find them on LRCLIB, add its .lrc, put one with the song's name beside it (Breeze.mp3 and Breeze.lrc), or add them to its tags, and they show here.
        </p>
        <LyricsEditor tracks={[{ id: track.id, number: track.number, title: track.title }]} />
      </div>
    );
  }
  if (!lines) return <div className="lyrics-plain">{lyrics.data.plain}</div>;
  return (
    <ol className="lyrics-lines" ref={list}>
      {lines.map((line, index) => (
        <li key={`${index}:${line.time}`} aria-current={index === current ? "true" : undefined} className={index < current ? "sung" : undefined}>
          <button type="button" onClick={() => onSeek(line.time)} title="Play from here">
            {line.text || "♪"}
          </button>
        </li>
      ))}
    </ol>
  );
}
