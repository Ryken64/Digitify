import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import { Clapperboard, Disc3, FileMusic, FilePlus, Folder, FolderPlus, Gamepad2, Globe, ListMusic, MousePointerClick, Music, RotateCcw, Video, Volume2, VolumeX, X } from "lucide-react";
import { CROSSFADE_SECONDS, FLOATING_SIZES, VISUALIZER_STYLES, type VisualizerStyle, DEFAULT_MUTES, DEFAULT_VOLUME, DEFAULT_VOLUMES, usePreferences, type MenuMusic, type Volumes } from "../../lib/preferences";
import { useMusic } from "../../lib/music/MusicProvider";
import { api, type ItemCard, type MusicSource } from "../../lib/api";
import { plural } from "../../lib/format";
import { useAmbient, type MenuId, type PlaylistInfo } from "../../lib/ambient/AmbientProvider";
import { useCategories } from "../../lib/queries";
import { Cover, Dialog, Switch } from "../../components/common";
import { Setting } from "./Setting";
import { VISUALIZER_NAMES } from "../music/Visualizer";

/** Formats WebView2 plays without extra codecs (matches the core's list). */
const MUSIC_EXTENSIONS = ["mp3", "m4a", "aac", "flac", "ogg", "oga", "opus", "wav", "webm"];

const sourceKey = (source: MusicSource) => (source.kind === "item" ? `item:${source.id}` : `${source.kind}:${source.path.toLowerCase()}`);

function sourceLabel(source: MusicSource): string {
  return source.kind === "item" ? source.title : source.path;
}

/** Tracks (or any audio items with files) to add as ambient music. */
function AlbumPicker({ open: isOpen, onOpenChange, onAdd }: { open: boolean; onOpenChange: (open: boolean) => void; onAdd: (sources: MusicSource[]) => void }) {
  const categories = useCategories();
  const audioCategories = categories.data?.filter((category) => category.handler === "audio").map((category) => category.key) ?? [];
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Map<number, string>>(new Map());
  const text = search.trim();
  const albums = useQuery({
    queryKey: ["album-picker", audioCategories, text],
    queryFn: async () => {
      const pages = await Promise.all(
        audioCategories.map((category) => api.query({ category, search: text || null, sort: text ? null : "title", offset: 0, limit: 500 })),
      );
      return pages.flatMap((page) => page.items).filter((item) => item.hasDigital);
    },
    enabled: isOpen && audioCategories.length > 0,
  });

  useEffect(() => {
    if (isOpen) {
      setSearch("");
      setChosen(new Map());
    }
  }, [isOpen]);

  const toggle = (item: ItemCard) =>
    setChosen((current) => {
      const next = new Map(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item.title);
      return next;
    });

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}
      title="Add tracks from your library"
      description="They join your ambient music, played from wherever the files are."
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={chosen.size === 0}
            onClick={() => {
              onAdd([...chosen].map(([id, title]) => ({ kind: "item", id, title })));
              onOpenChange(false);
            }}
          >
            {chosen.size > 1 ? `Add ${chosen.size} tracks` : "Add track"}
          </button>
        </>
      }
    >
      <input className="input" type="search" placeholder="Search tracks and artists" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search tracks" autoFocus />
      {albums.data?.length === 0 && <p className="hint">{text ? "No tracks match." : "There is no music with files in your library yet."}</p>}
      <ul className="album-picker">
        {albums.data?.map((item) => (
          <li key={item.id}>
            <label>
              <input type="checkbox" checked={chosen.has(item.id)} onChange={() => toggle(item)} />
              <span className="thumb">
                <Cover item={item} />
              </span>
              <span style={{ minWidth: 0 }}>
                <strong style={{ display: "block", fontWeight: 900 }}>{item.title}</strong>
                <span className="muted">{[item.subtitle, item.year].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** The songs, folders and library tracks one menu plays as "My music", with adding and removing. */
function MusicSources({ sources, onChange, playlist, label }: { sources: MusicSource[]; onChange: (sources: MusicSource[]) => void; playlist: PlaylistInfo; label: string }) {
  const [picking, setPicking] = useState(false);
  const addSources = (added: MusicSource[]) => {
    const known = new Set(sources.map(sourceKey));
    const fresh = added.filter((source) => !known.has(sourceKey(source)));
    if (fresh.length) onChange([...sources, ...fresh]);
  };
  const addSongs = async () => {
    const picked = await open({ multiple: true, title: "Choose music", filters: [{ name: "Music", extensions: MUSIC_EXTENSIONS }] });
    const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
    addSources(paths.map((path) => ({ kind: "file", path })));
  };
  const addFolder = async () => {
    const picked = await open({ directory: true, multiple: false, title: "Choose a music folder" });
    if (typeof picked === "string") addSources([{ kind: "folder", path: picked }]);
  };

  let summary: string | null = null;
  if (playlist.loading) summary = "Finding your music…";
  else if (playlist.error) summary = `Couldn't read your music: ${playlist.error}`;
  else if (sources.length > 0) {
    summary = playlist.tracks > 0 ? `${plural(playlist.tracks, "song")} ready${playlist.truncated ? " (the first 10,000)" : ""}.` : "No playable music found in these sources.";
    if (playlist.unavailable > 0) summary += ` ${plural(playlist.unavailable, "source")} couldn't be found; the drive may be disconnected.`;
  }

  return (
    <div className="music-sources">
      {sources.length === 0 ? (
        <p className="hint">Add songs, a folder of music, or tracks from your library. Supported: MP3, AAC/M4A, FLAC, Ogg Vorbis, Opus, WAV and WebM audio.</p>
      ) : (
        <ul className="source-list" aria-label={label}>
          {sources.map((source, index) => (
            <li key={sourceKey(source)}>
              {source.kind === "item" ? <Disc3 size={17} aria-hidden /> : source.kind === "folder" ? <Folder size={17} aria-hidden /> : <FileMusic size={17} aria-hidden />}
              <span className={source.kind === "item" ? "label" : "path"} title={sourceLabel(source)}>
                {sourceLabel(source)}
              </span>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                aria-label={`Remove ${sourceLabel(source)}`}
                onClick={() => onChange(sources.filter((_, i) => i !== index))}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button type="button" className="btn btn-sm" onClick={() => void addSongs()}>
          <FilePlus size={15} /> Add songs…
        </button>
        <button type="button" className="btn btn-sm" onClick={() => void addFolder()}>
          <FolderPlus size={15} /> Add a folder…
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setPicking(true)}>
          <Disc3 size={15} /> Add tracks from your library…
        </button>
      </div>
      {summary && (
        <p className="hint" role="status">
          {summary}
        </p>
      )}
      <AlbumPicker open={picking} onOpenChange={setPicking} onAdd={addSources} />
    </div>
  );
}

const MENU_THEMES: Record<MenuId, { name: string; place: string; about: string; label?: string; classic?: { name: string; about: string } }> = {
  settings: {
    name: "Digitify Settings Music",
    place: "Settings",
    about: "light and bouncy, like a console's settings screen",
  },
  bigpicture: {
    name: "Digitify Cube Music",
    place: "Big Picture",
    about: "slow, wide chords and drops of glass, like a console's menu in 2002",
    // The theme it had before the cube (D-391).
    classic: { name: "Digitify Big Picture Music", about: "spacious and warm, for the TV" },
  },
  rewind: {
    name: "Digitify Rewind Music",
    place: "the Rewind",
    label: "Rewind",
    about: "bright and a little nostalgic, like a game's end credits",
  },
};

/** Settings' or Big Picture's own music (D-174): its theme, the main menu's music, or songs of its own. */
function MenuMusicSettings({ menu }: { menu: MenuId }) {
  const { music, updateMenuMusic, playlists } = useAmbient();
  const own: MenuMusic = menu === "settings" ? music.settingsMusic : menu === "bigpicture" ? music.bigPictureMusic : music.rewindMusic;
  const theme = MENU_THEMES[menu];
  const played = (own.source === "classic" && theme.classic) || theme;
  const Start = theme.place.charAt(0).toUpperCase() + theme.place.slice(1);
  const Place = theme.label ?? Start;
  const text =
    own.source === "off"
      ? `No music in ${theme.place}; the other menus keep theirs.`
      : own.source === "custom"
      ? `Your own songs, played only in ${theme.place}: files, folders, or tracks from your Digitify library.`
      : own.source === "main"
        ? `${Start} keeps playing the main menu's music${music.source === "off" ? ", which is off" : ""}.`
        : `“${played.name}”, an original theme written for Digitify: ${played.about}. Switching to and from ${theme.place} crossfades the music.`;
  return (
    <>
      <Setting title={`${Place} music`} text={text}>
        <div className="segmented" role="group" aria-label={`${Place} music`}>
          <button type="button" aria-pressed={own.source === "original"} onClick={() => updateMenuMusic(menu, { source: "original" })}>
            {theme.classic ? "Cube" : "Digitify original"}
          </button>
          {theme.classic && (
            <button type="button" aria-pressed={own.source === "classic"} onClick={() => updateMenuMusic(menu, { source: "classic" })}>
              Classic
            </button>
          )}
          <button type="button" aria-pressed={own.source === "main"} onClick={() => updateMenuMusic(menu, { source: "main" })}>
            Main menu's
          </button>
          <button type="button" aria-pressed={own.source === "custom"} onClick={() => updateMenuMusic(menu, { source: "custom" })}>
            My music
          </button>
          {/* No music in this menu (D-208). */}
          <button type="button" aria-pressed={own.source === "off"} onClick={() => updateMenuMusic(menu, { source: "off" })}>
            Off
          </button>
        </div>
      </Setting>
      {own.source === "custom" && (
        <>
          <MusicSources sources={own.sources} onChange={(sources) => updateMenuMusic(menu, { sources })} playlist={playlists[menu]} label={`${Place} music sources`} />
          <Setting title="Shuffle" text={`Play ${theme.place}'s music in a random order.`}>
            <Switch checked={own.shuffle} onChange={(shuffle) => updateMenuMusic(menu, { shuffle })} label={`Shuffle ${Place} music`} />
          </Setting>
        </>
      )}
    </>
  );
}

/** One sound's volume in Settings › Sound (D-289): its slider, its percent, and its own silence. */
function VolumeRow({ icon, title, text, volume, muted, onVolume, onMute }: { icon: ReactNode; title: string; text: string; volume: number; muted: boolean; onVolume: (volume: number) => void; onMute: (muted: boolean) => void }) {
  const shown = Math.round(Math.min(100, Math.max(0, volume)));
  return (
    <div className={`setting volume-row${muted ? " muted" : ""}`}>
      <span className="volume-row-icon" aria-hidden>
        {icon}
      </span>
      <div className="setting-text">
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
      <div className="setting-control volume-row-control">
        <button type="button" className="round-btn" aria-pressed={muted} aria-label={muted ? `Unmute ${title}` : `Mute ${title}`} title={muted ? "Unmute" : "Mute"} onClick={() => onMute(!muted)}>
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={shown}
          aria-label={`${title} volume`}
          style={{ "--fill": `${muted ? 0 : shown}%` } as CSSProperties}
          onChange={(event) => onVolume(Number(event.target.value))}
        />
        <output>{muted ? "Muted" : `${shown}%`}</output>
      </div>
    </div>
  );
}

/** Settings › Sound: each sound's volume (D-289), ambient music (D-016), each menu's own music
 *  (D-174), interface sounds, and Now playing's look (D-260). */
export function SoundSettings() {
  const { music, updateMusic, playlists, interfaceSounds, setInterfaceSounds } = useAmbient();
  const { preferences, update } = usePreferences();
  const player = useMusic();
  const custom = music.source === "custom";
  const { volumes, mutes } = preferences;
  // Moving a slider unmutes it, as everywhere else.
  const setVolume = (key: Exclude<keyof Volumes, "interface">, volume: number) =>
    update((current) => ({ volumes: { ...current.volumes, [key]: volume }, mutes: { ...current.mutes, [key]: false } }));
  const setMuted = (key: Exclude<keyof Volumes, "interface">, muted: boolean) => update((current) => ({ mutes: { ...current.mutes, [key]: muted } }));
  // Library music playing: its player is set, and keeps what it's set to (D-185, D-289).
  const playing = !player.idle;
  // Reset All to Default (D-291): every sound back at 70% and heard, the players that are playing
  // too. Only when asked: a volume kept is never put back by itself.
  const atDefault =
    Object.values(volumes).every((volume) => volume === DEFAULT_VOLUME) &&
    Object.values(mutes).every((muted) => !muted) &&
    music.volume === DEFAULT_VOLUME &&
    !music.muted &&
    interfaceSounds &&
    (!playing || ((!player.volumeKnown || player.volume === DEFAULT_VOLUME) && !(player.mutedKnown && player.muted)));
  const resetAll = () => {
    update({ volumes: { ...DEFAULT_VOLUMES }, mutes: { ...DEFAULT_MUTES } });
    updateMusic({ volume: DEFAULT_VOLUME, muted: false });
    if (!interfaceSounds) setInterfaceSounds(true);
    if (playing) {
      player.setVolume(DEFAULT_VOLUME);
      if (player.muted) player.toggleMute();
    }
  };

  return (
    <>
    <section className="panel" id="sound">
      <div className="panel-head">
        <h2>Volume</h2>
        <button type="button" className="btn btn-sm" disabled={atDefault} title={atDefault ? "Every sound is at 70%" : "Every sound back at 70%, none muted"} onClick={resetAll}>
          <RotateCcw size={14} /> Reset All to Default
        </button>
      </div>
      <p className="hint">Each sound has a volume of its own, kept for next time. The players' own volume and mute change these too.</p>
      <VolumeRow
        icon={<Music size={18} />}
        title="Menu music"
        text="The menus' music: the main menu, Settings, Big Picture and the Rewind. Also in the music capsule at the top of the window."
        volume={music.volume}
        muted={music.muted}
        onVolume={(volume) => updateMusic({ volume, muted: false })}
        onMute={(muted) => updateMusic({ muted })}
      />
      <VolumeRow
        icon={<ListMusic size={18} />}
        title="Library music"
        text="Songs from your library, in the player at the top of the window and on Now playing."
        volume={playing && player.volumeKnown ? player.volume : volumes.music}
        muted={playing && player.mutedKnown ? player.muted : mutes.music}
        onVolume={(volume) => {
          if (!playing) return setVolume("music", volume);
          player.setVolume(volume);
          if (player.muted) player.toggleMute();
        }}
        onMute={(muted) => (playing ? player.muted !== muted && player.toggleMute() : setMuted("music", muted))}
      />
      <VolumeRow
        icon={<Video size={18} />}
        title="Videos"
        text="Videos' player, for what's in Videos, game clips opened from the Library too."
        volume={volumes.video}
        muted={mutes.video}
        onVolume={(volume) => setVolume("video", volume)}
        onMute={(muted) => setMuted("video", muted)}
      />
      <VolumeRow
        icon={<Clapperboard size={18} />}
        title="Movies & Series"
        text="Movies & Series' player, and a film played from a disc."
        volume={volumes.films}
        muted={mutes.films}
        onVolume={(volume) => setVolume("films", volume)}
        onMute={(muted) => setMuted("films", muted)}
      />
      <VolumeRow
        icon={<Gamepad2 size={18} />}
        title="Game clips"
        text="A game's clips, played in its page in Arcade."
        volume={volumes.clips}
        muted={mutes.clips}
        onVolume={(volume) => setVolume("clips", volume)}
        onMute={(muted) => setMuted("clips", muted)}
      />
      <VolumeRow
        icon={<MousePointerClick size={18} />}
        title="Interface sounds"
        text="The soft tones as you point and press, and Big Picture's opening sound. Muting them turns them off."
        volume={volumes.interface}
        muted={!interfaceSounds}
        onVolume={(volume) => {
          update((current) => ({ volumes: { ...current.volumes, interface: volume } }));
          if (!interfaceSounds) setInterfaceSounds(true);
        }}
        onMute={(muted) => setInterfaceSounds(!muted)}
      />
      <VolumeRow
        icon={<Globe size={18} />}
        title="Online player"
        text="A link Digitify plays itself. A site's own player (YouTube, Spotify and the like) keeps its own volume."
        volume={volumes.online}
        muted={mutes.online}
        onVolume={(volume) => setVolume("online", volume)}
        onMute={(muted) => setMuted("online", muted)}
      />
      <VolumeRow
        icon={<Disc3 size={18} />}
        title="Audio CD"
        text="A CD's tracks, played in Discs before they're ripped."
        volume={volumes.disc}
        muted={mutes.disc}
        onVolume={(volume) => setVolume("disc", volume)}
        onMute={(muted) => setMuted("disc", muted)}
      />
    </section>
    <section className="panel" id="menu-music">
      <h2>Menu music</h2>
      <Setting title="Menu music" text="Plays softly while you browse, and pauses by itself while Digitify plays video. Also switched on and off next to Customize Home.">
        <Switch checked={music.enabled} onChange={(enabled) => updateMusic({ enabled })} label="Ambient music" />
      </Setting>
      <h3 className="settings-subhead">Main menu</h3>
      <Setting
        title="Main menu music"
        text={
          music.source === "off"
            ? "No music on the main menu (Home, the Library, Arcade and the rest); Settings and Big Picture keep theirs, unless they play the main menu's."
            : custom
            ? "Your own songs: files, folders, or tracks from your Digitify library."
            : "“Digitify Main Menu Music”, an original theme written for Digitify. It improvises a little, so it never plays exactly the same way twice."
        }
      >
        <div className="segmented" role="group" aria-label="Main menu music">
          <button type="button" aria-pressed={music.source === "lounge"} onClick={() => updateMusic({ source: "lounge" })}>
            Digitify original
          </button>
          <button type="button" aria-pressed={custom} onClick={() => updateMusic({ source: "custom" })}>
            My music
          </button>
          {/* No music on the main menu (D-208). */}
          <button type="button" aria-pressed={music.source === "off"} onClick={() => updateMusic({ source: "off" })}>
            Off
          </button>
        </div>
      </Setting>
      {custom && <MusicSources sources={music.sources} onChange={(sources) => updateMusic({ sources })} playlist={playlists.main} label="Music sources" />}
      {custom && (
        <Setting title="Shuffle" text="Play your music in a random order.">
          <Switch checked={music.shuffle} onChange={(shuffle) => updateMusic({ shuffle })} label="Shuffle" />
        </Setting>
      )}
      <h3 className="settings-subhead">Settings</h3>
      <MenuMusicSettings menu="settings" />
      <h3 className="settings-subhead">Big Picture</h3>
      <MenuMusicSettings menu="bigpicture" />
      <h3 className="settings-subhead">Rewind</h3>
      <MenuMusicSettings menu="rewind" />
      <h3 className="settings-subhead">Everywhere</h3>
      <Setting title="Pause while reading" text="The reader stays quiet; the music picks up again when you close it.">
        <Switch checked={music.pauseWhileReading} onChange={(pauseWhileReading) => updateMusic({ pauseWhileReading })} label="Pause while reading" />
      </Setting>
      <Setting title="Pause when minimized" text="The music picks up again when you come back to Digitify.">
        <Switch checked={music.pauseWhenMinimized} onChange={(pauseWhenMinimized) => updateMusic({ pauseWhenMinimized })} label="Pause when minimized" />
      </Setting>
    </section>
    <section className="panel" id="interface-sounds">
      <h2>Interface sounds</h2>
      <Setting title="Interface sounds" text="Soft tones when you point at tiles and covers, and when you press buttons. Their volume is under Volume.">
        <Switch checked={interfaceSounds} onChange={setInterfaceSounds} label="Interface sounds" />
      </Setting>
    </section>
    {/* The music player's page (D-260; in Appearance at first, D-258, where it wasn't found). */}
    <section className="panel" id="playback">
      <h2>Playback</h2>
      <Setting
        title="Crossfade"
        text="The end of one song and the start of the next sound together for these seconds, one fading out as the other comes in. Songs already follow each other without a gap; a song played on repeat, or one you skip to, doesn't fade."
      >
        <select className="select" style={{ width: 160 }} aria-label="Crossfade" value={preferences.crossfadeSeconds} onChange={(event) => update({ crossfadeSeconds: Number(event.target.value) })}>
          {CROSSFADE_SECONDS.map((seconds) => (
            <option key={seconds} value={seconds}>
              {seconds === 0 ? "Off" : `${seconds} seconds`}
            </option>
          ))}
        </select>
      </Setting>
      {/* The queue as it was left, back when Digitify opens again (D-345). */}
      <Setting title="Remember the queue" text="Close Digitify and open it again: your queue and the song you were on are where you left them, at the same second, paused until you press Play. Off, the music starts empty each time.">
        <Switch checked={preferences.resumeMusic} label="Remember the queue" onChange={(resumeMusic) => update({ resumeMusic })} />
      </Setting>
    </section>
    <section className="panel" id="now-playing">
      <h2>Now playing</h2>
      <Setting title="Song's cover behind it" text="Now playing, in the app and in Big Picture, shows the song's cover blurred behind it, in its colors. Off, it has the page's own background.">
        <Switch checked={preferences.nowPlayingCover} label="Song's cover behind Now playing" onChange={(nowPlayingCover) => update({ nowPlayingCover })} />
      </Setting>
      {/* The music's visuals (D-383, D-384), from each song heard once on this computer (D-382). */}
      <Setting title="Visualizer" text="Around the cover, in the song's colors, moving with the music. Digitify listens to each song once, on this computer, the first time it plays; songs only online have none.">
        <select className="select" style={{ width: 160 }} aria-label="Visualizer" value={preferences.visualizer} onChange={(event) => update({ visualizer: event.target.value as VisualizerStyle })}>
          {VISUALIZER_STYLES.map((style) => (
            <option key={style} value={style}>
              {VISUALIZER_NAMES[style]}
            </option>
          ))}
        </select>
      </Setting>
      <Setting title="Covers beat with the music" text="The song's cover pulses on its beats: in Now playing, the title bar's player, the floating player and Big Picture.">
        <Switch checked={preferences.coverBeat} label="Covers beat with the music" onChange={(coverBeat) => update({ coverBeat })} />
      </Setting>
      {/* Queue or Lyrics beside the player (D-321): where you left it, or always one. */}
      <Setting title="Opens on" text="Beside the player: the Queue or the Lyrics, as you last left them, or always the same one.">
        <div className="segmented" role="group" aria-label="Now playing opens on">
          {(
            [
              ["last", "Where you left it"],
              ["queue", "Queue"],
              ["lyrics", "Lyrics"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={preferences.nowPlayingPanel === value} onClick={() => update({ nowPlayingPanel: value })}>
              {label}
            </button>
          ))}
        </div>
      </Setting>
      {/* The floating player (D-328): Undock in the title bar's player. */}
      <Setting
        title="Floating player"
        text="Undock, in the title bar's player, puts the player in a small window over every other, games in a window or borderless too (not over exclusive full screen). It never takes the keyboard from the game. At rest it's this solid; pointed at, whole."
      >
        <select className="select" style={{ width: 160 }} aria-label="Floating player opacity" value={preferences.floatingOpacity} onChange={(event) => update({ floatingOpacity: Number(event.target.value) })}>
          {[1, 0.95, 0.85, 0.7, 0.55, 0.4].map((opacity) => (
            <option key={opacity} value={opacity}>
              {opacity === 1 ? "Solid" : `${Math.round(opacity * 100)}%`}
            </option>
          ))}
        </select>
      </Setting>
      {/* Its size (D-340): as it came, or bigger if it's hard to see. */}
      <Setting title="Floating player's size" text="How big the floating player is, all of it: as it comes, or bigger if it's hard to see over a game.">
        <div className="segmented" role="group" aria-label="Floating player's size">
          {FLOATING_SIZES.map((size, index) => (
            <button key={size} type="button" aria-pressed={preferences.floatingSize === size} onClick={() => update({ floatingSize: size })}>
              {["Normal", "Large", "Larger"][index]}
            </button>
          ))}
        </div>
      </Setting>
    </section>
    </>
  );
}
