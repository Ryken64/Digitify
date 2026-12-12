import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { api } from "../../lib/api";
import { useMusic } from "../../lib/music/MusicProvider";
import { viewList } from "../../lib/routes";

/**
 * A song opened from a list (D-323): it plays at once, with the rest of the list it was opened from
 * after it (D-091), and Now playing takes its place, with Details for its page. The song already
 * playing isn't started again. One that can't be played opens its page.
 */
export function PlaySongPage() {
  const { id } = useParams({ from: "/play/$id" });
  const music = useMusic();
  const navigate = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const item = Number(id);
    void (async () => {
      try {
        const items = await viewList(item, "audio").catch(() => null);
        const tracks = await api.musicTracks({ items: items ?? [item] });
        const at = tracks.findIndex((track) => track.itemId === item);
        if (at < 0) throw new Error("no song to play");
        if (music.current?.id !== tracks[at].id) await music.play(tracks.map((track) => track.id), at);
        void navigate({ to: "/now-playing", replace: true });
      } catch {
        void navigate({ to: "/item/$id", params: { id }, replace: true });
      }
    })();
  }, [id, music, navigate]);
  return <div className="page" aria-busy="true" />;
}
