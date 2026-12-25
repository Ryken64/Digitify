import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { api, errorText, type QueueEntry, type Track, type TrackFilter } from "../api";
import { useAmbientHold } from "../ambient/AmbientProvider";
import { useActivity } from "../activity";
import { usePreferences } from "../preferences";
import { pulse } from "./pulse";

/** A message from the music player's mpv, forwarded by the core. */
interface MpvMessage {
  event?: string;
  name?: string;
  data?: unknown;
}

export type Repeat = "off" | "all" | "one";

interface Playback {
  /** mpv's playlist: the files in play order. */
  playlist: string[];
  index: number;
  paused: boolean;
  time: number;
  duration: number;
  volume: number;
  /** Whether `volume` is mpv's own (it reported it), not a stand-in (D-185). */
  volumeKnown: boolean;
  muted: boolean;
  /** Whether `muted` is mpv's own (it reported it), D-289. */
  mutedKnown: boolean;
  repeat: Repeat;
  idle: boolean;
}

const IDLE: Playback = { playlist: [], index: -1, paused: true, time: 0, duration: 0, volume: 100, volumeKnown: false, muted: false, mutedKnown: false, repeat: "off", idle: true };

/** A crossfade under way (D-273): the song ending, over how long, from when. */
export interface Mixing {
  from: Track;
  seconds: number;
  /** A new one each time, so the players' animations start over. */
  key: number;
}

interface MusicContext extends Playback {
  /** The crossfade under way, if one is (D-273). */
  mixing: Mixing | null;
  /** The queue in play order, as library tracks. */
  queue: Track[];
  current: Track | null;
  /** Something is queued: the title-bar capsule is the mini-player (D-020). */
  active: boolean;
  shuffled: boolean;
  error: string | null;
  play: (tracks: number[], start?: number) => Promise<void>;
  /** These tracks from a random one, the queue shuffled (D-263): Play on an empty Now playing. */
  playShuffled: (tracks: number[]) => Promise<void>;
  /**
   * Every song in the library from a random one, shuffled (D-343): Play with nothing playing, in the
   * title bar's player and the floating one. False when the library has no music.
   */
  playLibrary: () => Promise<boolean>;
  enqueue: (tracks: number[], next: boolean) => Promise<void>;
  toggle: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  jump: (index: number) => void;
  remove: (index: number) => void;
  /** Moves a queued track to another place in the queue (D-078). */
  move: (from: number, to: number) => void;
  stop: () => void;
  /** Keeps a track's details (favorite, title) current after an edit. */
  updateTrack: (track: Track) => void;
}

const Context = createContext<MusicContext | null>(null);

const command = (args: unknown[]) => void api.musicCommand(args).catch(() => {});

function apply(state: Playback, name: string, data: unknown): Playback {
  switch (name) {
    case "pause":
      return { ...state, paused: data === true };
    case "time-pos":
      return typeof data === "number" ? { ...state, time: data } : state;
    case "duration":
      return typeof data === "number" ? { ...state, duration: data } : state;
    case "playlist-pos":
      return typeof data === "number" ? { ...state, index: data } : state;
    case "playlist":
      return Array.isArray(data) ? { ...state, playlist: (data as { filename: string }[]).map((entry) => entry.filename) } : state;
    case "volume":
      return typeof data === "number" ? { ...state, volume: data, volumeKnown: true } : state;
    case "mute":
      return { ...state, muted: data === true, mutedKnown: true };
    case "loop-file":
      return data === "inf" || data === true ? { ...state, repeat: "one" } : state.repeat === "one" ? { ...state, repeat: "off" } : state;
    case "loop-playlist":
      return data === "inf" || data === true ? { ...state, repeat: state.repeat === "one" ? "one" : "all" } : state.repeat === "all" ? { ...state, repeat: "off" } : state;
    case "idle-active":
      return { ...state, idle: data === true };
    default:
      return state;
  }
}

/** Library music (D-020): the queue, what's playing, and the controls, for every screen. */
export function MusicProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { preferences, update } = usePreferences();
  const startVolume = useRef(preferences.volumes.music);
  startVolume.current = preferences.volumes.music;
  // Silenced in Settings › Sound or with the player's mute (D-289): music starts so.
  const startMuted = useRef(preferences.mutes.music);
  startMuted.current = preferences.mutes.music;
  // Play with nothing to play draws from the library or the playlist chosen on Now playing (D-375).
  const playFrom = useRef(preferences.playFrom);
  playFrom.current = preferences.playFrom;
  const [playback, setPlayback] = useState<Playback>(IDLE);
  const [tracks, setTracks] = useState<Map<string, Track>>(new Map());
  const [shuffled, setShuffled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(playback);
  latest.current = playback;
  // A queue brought back as it was left (D-345): the second to go to once its song has loaded.
  const resumeSeek = useRef<{ index: number; time: number } | null>(null);
  // mpv's playlist position as it says it, before the page catches up; and the one last loaded.
  const position = useRef(-1);
  const loaded = useRef(-1);

  useEffect(() => {
    const unlisten = listen<MpvMessage>("music-event", ({ payload }) => {
      if (payload.event === "property-change" && payload.name) {
        const name = payload.name;
        if (name === "playlist-pos" && typeof payload.data === "number") position.current = payload.data;
        setPlayback((state) => apply(state, name, payload.data));
      } else if (payload.event === "file-loaded") {
        loaded.current = position.current;
        const waiting = resumeSeek.current;
        if (waiting && position.current === waiting.index) {
          resumeSeek.current = null;
          if (waiting.time >= 1) command(["seek", waiting.time, "absolute"]);
        }
      } else if (payload.event === "closed") {
        setPlayback(IDLE);
      }
    });
    return () => void unlisten.then((stop) => stop());
  }, []);

  const remember = (entries: QueueEntry[]) =>
    setTracks((current) => {
      const next = new Map(current);
      for (const entry of entries) next.set(entry.path, entry.track);
      return next;
    });

  // The volume is remembered for next time (mpv starts at it), once mpv has reported it (D-185).
  useEffect(() => {
    if (playback.idle || playback.playlist.length === 0 || !playback.volumeKnown) return;
    const volume = Math.round(Math.min(100, playback.volume));
    if (volume === startVolume.current) return;
    const timer = window.setTimeout(() => update((current) => ({ volumes: { ...current.volumes, music: volume } })), 600);
    return () => window.clearTimeout(timer);
  }, [playback.volume, playback.volumeKnown, playback.idle, playback.playlist.length, update]);
  // And whether it's silenced (D-289).
  useEffect(() => {
    if (playback.idle || !playback.mutedKnown || playback.muted === startMuted.current) return;
    update((current) => ({ mutes: { ...current.mutes, music: playback.muted } }));
  }, [playback.muted, playback.mutedKnown, playback.idle, update]);

  // Crossfade (D-266): with this many seconds of the song left, the next one starts and the two
  // sound together. Not on repeat-one, at the queue's end without Repeat, or for a song too short.
  const crossfade = preferences.crossfadeSeconds;
  const faded = useRef<string | null>(null);
  // When the last one started: the next song's own time comes a moment after it does, still showing
  // the old song's, which mustn't start another.
  const fadedAt = useRef(0);
  useEffect(() => {
    const { time, duration, paused, idle, index, playlist, repeat, volume, muted } = playback;
    // Well before its end, a song may fade again (the queue coming round, or a seek back).
    if (time < duration - crossfade - 1) faded.current = null;
    if (crossfade <= 0 || paused || idle || index < 0 || duration < crossfade * 2 + 2 || repeat === "one") return;
    if (playlist.length < 2 || (index >= playlist.length - 1 && repeat !== "all")) return;
    if (time < duration - crossfade || time >= duration - 0.3) return;
    const key = `${index}:${playlist[index]}`;
    if (faded.current === key || Date.now() - fadedAt.current < (crossfade + 1) * 1000) return;
    faded.current = key;
    fadedAt.current = Date.now();
    void api.musicCrossfade(playlist[index], time, crossfade, Math.min(100, volume), muted).catch(() => {});
  }, [playback, crossfade]);

  // The crossfade under way (D-273), as the core tells it: the ending song, for the players' transition.
  const [mixing, setMixing] = useState<Mixing | null>(null);
  const tracksNow = useRef(tracks);
  tracksNow.current = tracks;
  useEffect(() => {
    let timer = 0;
    const stop = listen<{ path: string; seconds: number } | null>("music-crossfade", ({ payload }) => {
      window.clearTimeout(timer);
      const from = payload ? tracksNow.current.get(payload.path) : undefined;
      if (!payload || !from) {
        setMixing(null);
        return;
      }
      setMixing({ from, seconds: payload.seconds, key: Date.now() });
      // Over when its seconds are, even if the core's word is lost.
      timer = window.setTimeout(() => setMixing(null), payload.seconds * 1000 + 400);
    });
    return () => {
      window.clearTimeout(timer);
      void stop.then((off) => off());
    };
  }, []);

  const queue = useMemo(() => playback.playlist.map((path) => tracks.get(path)).filter((t): t is Track => !!t), [playback.playlist, tracks]);

  // The queued songs as the library has them now (D-185): an edit while they play (a new name,
  // artist, cover or its framing) shows in the players at once. Under "tracks", which every
  // change to the library refreshes; the queue's own copies were taken when it started.
  const queuedIds = useMemo(() => [...new Set([...tracks.values()].map((t) => t.id))].sort((a, b) => a - b), [tracks]);
  const fresh = useQuery({
    queryKey: ["tracks", "queued", queuedIds],
    queryFn: () => api.musicTracks({ ids: queuedIds }),
    enabled: queuedIds.length > 0,
  });
  useEffect(() => {
    if (!fresh.data?.length) return;
    const byId = new Map(fresh.data.map((t) => [t.id, t]));
    setTracks((current) => {
      let changed = false;
      const next = new Map(current);
      for (const [path, old] of current) {
        const now = byId.get(old.id);
        if (now && JSON.stringify(now) !== JSON.stringify(old)) {
          next.set(path, now);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [fresh.data]);

  // Songs removed from the library leave the queue (D-183); an empty queue stops.
  useEffect(() => {
    const onRemoved = (event: Event) => {
      const removed = new Set((event as CustomEvent<number[]>).detail);
      const { playlist } = latest.current;
      const gone = playlist.map((path, index) => (removed.has(tracks.get(path)?.itemId ?? -1) ? index : -1)).filter((index) => index >= 0);
      if (gone.length === 0) return;
      if (gone.length === playlist.length) {
        void api.musicStop().catch(() => {});
        setPlayback(IDLE);
        void api.musicResumeSave(null).catch(() => {});
        return;
      }
      // From the end, so the indexes still to remove don't shift.
      for (const index of gone.reverse()) command(["playlist-remove", index]);
    };
    window.addEventListener("digitify:items-removed", onRemoved);
    return () => window.removeEventListener("digitify:items-removed", onRemoved);
  }, [tracks]);
  const current = playback.index >= 0 ? (tracks.get(playback.playlist[playback.index]) ?? null) : null;
  const active = playback.playlist.length > 0 && !playback.idle;
  useAmbientHold("media", active && !playback.paused);
  useActivity(current?.itemId, "listen", active && !playback.paused);

  // The music's pulse (D-382) follows the song and its place; the next song is heard ahead.
  const nextId = playback.index >= 0 ? tracks.get(playback.playlist[playback.index + 1] ?? playback.playlist[0])?.id : undefined;
  useEffect(() => {
    pulse.follow(active ? (current?.id ?? null) : null, playback.time, playback.paused || !active);
  }, [current?.id, playback.time, playback.paused, active]);
  useEffect(() => {
    if (active && !playback.paused) pulse.prefetch(nextId);
  }, [nextId, active, playback.paused, current?.id]);

  // "Recently played" counts a track once it starts.
  const played = useRef<string | null>(null);
  useEffect(() => {
    const path = playback.playlist[playback.index];
    const key = `${playback.index}:${path}`;
    const track = path ? tracks.get(path) : undefined;
    // The track's details can arrive after mpv starts it; count it once they're known.
    if (!track || playback.idle || played.current === key) return;
    played.current = key;
    void api
      .musicPlayed(track.id)
      .then(() => queryClient.invalidateQueries({ queryKey: ["tracks", { recent: true }] }))
      .catch(() => {});
  }, [playback.index, playback.playlist, playback.idle, tracks]);

  // A player left with nothing to play keeps its volume: it starts at Settings › Sound's again (D-289).
  const levelIfIdle = () => {
    command(["set_property", "volume", startVolume.current]);
    command(["set_property", "mute", startMuted.current]);
  };
  const play = useCallback(async (ids: number[], start = 0) => {
    setError(null);
    try {
      const wasIdle = latest.current.idle;
      remember(await api.musicPlay(ids, start, startVolume.current, startMuted.current));
      if (wasIdle) levelIfIdle();
      setShuffled(false);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);
  const playShuffled = useCallback(async (ids: number[]) => {
    if (ids.length === 0) return;
    setError(null);
    try {
      const wasIdle = latest.current.idle;
      remember(await api.musicPlay(ids, Math.floor(Math.random() * ids.length), startVolume.current, startMuted.current));
      if (wasIdle) levelIfIdle();
      // mpv shuffles the rest around the song it started, so the first one is random too.
      command(["playlist-shuffle"]);
      setShuffled(true);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);
  const playLibrary = useCallback(async () => {
    const fetchTracks = (filter: TrackFilter) => queryClient.fetchQuery({ queryKey: ["tracks", filter], queryFn: () => api.musicTracks(filter) }).catch(() => [] as Track[]);
    const from = playFrom.current;
    // A playlist since emptied or deleted leaves the whole library.
    let all = from != null ? await fetchTracks({ playlist: from }) : [];
    if (all.length === 0) all = await fetchTracks({});
    if (all.length === 0) return false;
    await playShuffled(all.map((t) => t.id));
    return true;
  }, [queryClient, playShuffled]);
  const enqueue = useCallback(async (ids: number[], next: boolean) => {
    setError(null);
    try {
      remember(await api.musicEnqueue(ids, next, startVolume.current, startMuted.current));
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);

  // The queue kept for the next time Digitify opens (D-345), unless Settings › Sound says not to:
  // brought back once, paused at the second it was left; then kept as it changes (what's queued, the
  // song, shuffle and repeat at once; how far into it every few seconds and when it's paused).
  // Only Stop and clear forgets it: a queue played to its end, or mpv closing, leaves it as it was.
  const keep = preferences.resumeMusic;
  const resumed = useRef(false);
  useEffect(() => {
    if (!keep) {
      resumed.current = true;
      return;
    }
    let gone = false;
    void (async () => {
      try {
        const kept = await api.musicResumeLoad();
        if (gone || !kept?.tracks.length || !latest.current.idle) return;
        loaded.current = -1;
        const entries = await api.musicPlay(kept.tracks, kept.index, startVolume.current, startMuted.current, true);
        if (gone) return;
        remember(entries);
        levelIfIdle();
        const index = Math.max(0, entries.findIndex((entry) => entry.track.id === kept.tracks[kept.index]));
        // Its song may have loaded already, before the answer came back: then it goes there now.
        if (loaded.current === index) {
          if (kept.time >= 1) command(["seek", kept.time, "absolute"]);
        } else resumeSeek.current = { index, time: kept.time };
        // Its song may never load (its drive gone): the queue is kept as it is from then on.
        window.setTimeout(() => (resumeSeek.current = null), 15000);
        setShuffled(kept.shuffled);
        if (kept.repeat !== "off") {
          command(["set_property", "loop-playlist", kept.repeat === "all" ? "inf" : "no"]);
          command(["set_property", "loop-file", kept.repeat === "one" ? "inf" : "no"]);
          setPlayback((state) => ({ ...state, repeat: kept.repeat }));
        }
      } catch {
        // Nothing to bring back, or its songs are gone: it starts empty, as before.
      } finally {
        if (!gone) resumed.current = true;
      }
    })();
    return () => {
      gone = true;
    };
    // Once, as Digitify opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!keep) void api.musicResumeSave(null).catch(() => {});
  }, [keep]);
  const kept = useRef({ key: "", time: -1, paused: true });
  useEffect(() => {
    if (!keep || !resumed.current || resumeSeek.current || !active || queue.length === 0 || queue.length !== playback.playlist.length || playback.index < 0) return;
    const tracks = queue.map((track) => track.id);
    const key = JSON.stringify([tracks, playback.index, shuffled, playback.repeat]);
    const time = Math.max(0, Math.floor(playback.time));
    const last = kept.current;
    if (key === last.key && Math.abs(time - last.time) < 5 && playback.paused === last.paused) return;
    kept.current = { key, time, paused: playback.paused };
    void api.musicResumeSave({ tracks, index: playback.index, time, shuffled, repeat: playback.repeat }).catch(() => {});
  }, [keep, active, queue, playback.playlist.length, playback.index, playback.time, playback.paused, playback.repeat, shuffled]);
  const forget = () => {
    kept.current = { key: "", time: -1, paused: true };
    void api.musicResumeSave(null).catch(() => {});
  };

  const value = useMemo<MusicContext>(
    () => ({
      ...playback,
      mixing: playback.idle ? null : mixing,
      queue,
      current,
      active,
      shuffled,
      error,
      play,
      playShuffled,
      playLibrary,
      enqueue,
      toggle: () => command(["cycle", "pause"]),
      pause: () => command(["set_property", "pause", true]),
      next: () => command(["playlist-next", "force"]),
      previous: () => (latest.current.time > 3 ? command(["seek", 0, "absolute"]) : command(["playlist-prev", "force"])),
      seek: (seconds) => command(["seek", seconds, "absolute"]),
      setVolume: (volume) => command(["set_property", "volume", volume]),
      toggleMute: () => command(["cycle", "mute"]),
      cycleRepeat: () => {
        const next: Repeat = latest.current.repeat === "off" ? "all" : latest.current.repeat === "all" ? "one" : "off";
        command(["set_property", "loop-playlist", next === "all" ? "inf" : "no"]);
        command(["set_property", "loop-file", next === "one" ? "inf" : "no"]);
        setPlayback((state) => ({ ...state, repeat: next }));
      },
      toggleShuffle: () => {
        command([shuffled ? "playlist-unshuffle" : "playlist-shuffle"]);
        setShuffled(!shuffled);
      },
      jump: (index) => command(["playlist-play-index", index]),
      remove: (index) => command(["playlist-remove", index]),
      // mpv puts the entry before the one at the second index, so moving down needs one more.
      move: (from, to) => from !== to && command(["playlist-move", from, to > from ? to + 1 : to]),
      stop: () => {
        void api.musicStop().catch(() => {});
        setPlayback(IDLE);
        forget();
      },
      updateTrack: (track) =>
        setTracks((current) => {
          const next = new Map(current);
          for (const [path, known] of current) if (known.id === track.id) next.set(path, track);
          return next;
        }),
    }),
    [playback, mixing, queue, current, active, shuffled, error, play, playShuffled, playLibrary, enqueue],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useMusic(): MusicContext {
  const context = useContext(Context);
  if (!context) throw new Error("useMusic must be used inside MusicProvider");
  return context;
}
