import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ListMusic, Mic2, Play, Shuffle } from "lucide-react";
import { api, type Track } from "../../lib/api";
import { duration } from "../../lib/format";
import { useMusic } from "../../lib/music/MusicProvider";
import { Cover } from "../../components/common";
import { Marquee } from "../../components/Marquee";
import { usePlaylists } from "../music/Tracks";
import { BpCollectionCard } from "./BpCollectionCard";

const tracksText = (n: number) => `${n.toLocaleString()} ${n === 1 ? "track" : "tracks"}`;

/**
 * Music's playlists or artists in Big Picture (D-185), beside Library's collections: big cards as
 * the collections', and one opened lists its songs to play from, with Play and Shuffle. Online songs
 * aren't here: they play in their service's player.
 */
export function MusicSetsBP({ kind, open }: { kind: "playlists" | "artists"; open: string | null }) {
  const navigate = useNavigate();
  const playlists = usePlaylists();
  const artists = useQuery({ queryKey: ["artists"], queryFn: api.musicArtists, enabled: kind === "artists" });
  const scopeOf = (key: string) => `${kind === "playlists" ? "playlist" : "artist"}:${key}`;
  if (open != null) return <OpenSet kind={kind} open={open} />;
  const cards =
    kind === "playlists"
      ? (playlists.data ?? []).map((p) => ({ key: String(p.id), name: p.name, detail: `${tracksText(p.tracks)}${p.durationMs ? ` · ${duration(p.durationMs)}` : ""}`, covers: p.covers }))
      : (artists.data ?? []).map((a) => ({ key: a.name, name: a.name, detail: tracksText(a.tracks), covers: a.covers }));
  const loading = kind === "playlists" ? playlists.isLoading : artists.isLoading;
  if (!loading && cards.length === 0) {
    return <p className="bp-empty">{kind === "playlists" ? "No playlists yet. Make them in the regular app: Library › Music › Playlists." : "No artists yet."}</p>;
  }
  const Icon = kind === "playlists" ? ListMusic : Mic2;
  return (
    <div className="bp-grid bp-collections">
      {cards.map((card, index) => (
        <BpCollectionCard
          key={card.key}
          name={card.name}
          detail={card.detail}
          covers={card.covers}
          icon={<Icon size={40} />}
          tag={{ icon: <Icon size={16} strokeWidth={2.6} />, label: kind === "playlists" ? "Playlist" : "Artist" }}
          autofocus={index === 0}
          onOpen={() => void navigate({ to: "/bp", search: { screen: "library", scope: scopeOf(card.key) } })}
        />
      ))}
    </div>
  );
}

/** One playlist or artist opened: its name, Play and Shuffle, and its songs; a song plays the list from it. */
function OpenSet({ kind, open }: { kind: "playlists" | "artists"; open: string }) {
  const navigate = useNavigate();
  const music = useMusic();
  const playlists = usePlaylists();
  const filter = kind === "playlists" ? { playlist: Number(open) } : { artist: open };
  const tracks = useQuery({ queryKey: ["tracks", filter], queryFn: () => api.musicTracks(filter) });
  const name = kind === "playlists" ? (playlists.data?.find((p) => p.id === Number(open))?.name ?? "Playlist") : open;
  const list: Track[] = (tracks.data ?? []).filter((t) => !t.online);
  const ids = list.map((t) => t.id);
  const total = list.reduce((sum, t) => sum + (t.durationMs ?? 0), 0);
  const play = async (order: number[], start = 0) => {
    if (!order.length) return;
    await music.play(order, start);
    void navigate({ to: "/bp", search: { screen: "music" } });
  };
  const shuffled = () => {
    const order = [...ids];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  };
  return (
    <>
      <div className="bp-collection-head">
        <h2>{name}</h2>
        <span>{`${kind === "playlists" ? "Playlist" : "Artist"} · ${tracksText(list.length)}${total ? ` · ${duration(total)}` : ""}`}</span>
      </div>
      <div className="bp-actions bp-set-actions">
        <button type="button" className="bp-button primary" data-bp-focus data-bp-autofocus disabled={!ids.length} onClick={() => void play(ids)}>
          <Play size={26} /> Play
        </button>
        <button type="button" className="bp-button" data-bp-focus disabled={ids.length < 2} onClick={() => void play(shuffled())}>
          <Shuffle size={26} /> Shuffle
        </button>
      </div>
      <div className="bp-grid">
        {list.map((track, index) => (
          <button key={track.id} type="button" className="bp-tile" style={{ width: 240 }} data-bp-focus onClick={() => void play(ids, index)}>
            <span className="bp-tile-art" data-shape="square" style={{ width: 240, height: 240 }}>
              <Cover item={{ title: track.title, coverKey: track.coverKey, coverView: track.coverView, handler: "audio" }} size="cover" />
            </span>
            <span className="bp-tile-title">
              <Marquee hover text={track.title} />
            </span>
            {track.artist && kind === "playlists" && <span className="bp-tile-sub">{track.artist}</span>}
          </button>
        ))}
      </div>
      {tracks.isSuccess && list.length === 0 && <p className="bp-empty">{kind === "playlists" ? "This playlist is empty." : "No songs to play here."}</p>}
    </>
  );
}
