import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type Playlist } from "../../lib/api";
import { playlistsChanged } from "../../lib/queries";
import { duration } from "../../lib/format";
import { PickerDialog } from "../../components/PickerDialog";
import { useTracks } from "./Tracks";

/**
 * Adds music from the library to a playlist without leaving it: search every track (by title,
 * artist, album or genre), tick the ones to add, and they go to the end of the playlist. Those in
 * it are ticked (*In playlist*): untick one to take it out (D-185), as in a collection's Add media.
 */
export function AddMusicDialog({ playlist, open, onOpenChange }: { playlist: Playlist; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const tracks = useTracks({ search: query || undefined });
  const inPlaylist = useTracks({ playlist: playlist.id });
  const inside = useMemo(() => new Set(inPlaylist.data?.map((t) => t.id)), [inPlaylist.data]);
  // Online songs can't go in a playlist (D-185).
  const rows = useMemo(
    () =>
      (tracks.data ?? [])
        .filter((t) => !t.online)
        .map((t) => ({
          id: t.id,
          cover: { title: t.title, coverKey: t.coverKey, coverView: t.coverView, handler: "audio" as const },
          title: t.title,
          sub: [t.artist, t.album].filter(Boolean).join(" · "),
          end: <span className="track-time">{duration(t.durationMs)}</span>,
        })),
    [tracks.data],
  );
  return (
    <PickerDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Add music to “${playlist.name}”`}
      description="Pick tracks from your library; they're added at the end of the playlist. Untick one to take it out."
      placeholder="Search by track, artist, album or genre"
      rows={rows}
      loading={tracks.isLoading}
      inside={inside}
      insideLabel="In playlist"
      addLabel="Add to playlist"
      empty={(q) => (q ? "No tracks match." : "No music in your library yet.")}
      onQuery={setQuery}
      onSave={async (picked, dropped) => {
        for (const id of dropped) await api.playlistRemove(playlist.id, id);
        if (picked.length) await api.playlistAdd(playlist.id, picked);
        playlistsChanged(queryClient);
      }}
    />
  );
}
