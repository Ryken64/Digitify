import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AudioLines, Check, Download, FileIcon, Folder, FolderOpen, HardDriveDownload, Library, Pause, Play, Plus, RefreshCw, ShieldAlert, Square, X } from "lucide-react";
import { api, driveName, errorText, onLinux, type DiscContents, type DiscJob, type DiscTitle, type DriveInfo } from "../../lib/api";
import { DISC_KINDS, useDiscs } from "../../lib/discs";
import { bytes, duration } from "../../lib/format";
import { libraryChanged } from "../../lib/queries";
import { DISC_CAN } from "../discs/DiscsPage";
import { jobPhase, jobRunning, languages, useDiscAudio } from "../discs/play";
import type { ThingSpec } from "./gl/things";
import { stage } from "./gl/stage";
import { Button, Choice, Line, Panel, useGo } from "./kit";
import { bpSound } from "./sounds";
import { Pane, Thing } from "./Stage";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Silver for a CD or a data disc, gold for a DVD, blue for a Blu-ray, as on the regular app's page (D-359). */
const METALS: Record<string, string> = { dvd: "#d9b25c", bluray: "#4f86e8" };
const discThing = (drive: DriveInfo, id = "drive"): ThingSpec => ({ id: `${id}:${drive.letter}`, kind: "disc", aspect: 1, print: { key: null }, color: drive.media ? (METALS[drive.media.kind] ?? "#ccd2dc") : "#3b4150", spinning: !!drive.media });

/**
 * Big Picture's Discs (D-406), the last of the Library's parts: the drives and what's in them, as on the
 * regular app's page (D-022). A CD plays and is ripped, a DVD's or a Blu-ray's titles play and are imported, a
 * data disc's folders open and its files are imported; protected discs are recognized, never unlocked.
 * `folder` is a data disc's that's open: its drive and its path.
 */
export function Discs({ folder }: { folder: string }) {
  const { drives } = useDiscs();
  const queryClient = useQueryClient();
  const [looking, setLooking] = useState(false);
  const loaded = queryClient.getQueryState(["drives"])?.status === "success";
  const [letter, path] = folder ? [folder.slice(0, folder.indexOf(":")), folder.slice(folder.indexOf(":") + 1)] : [null, ""];
  const shown = letter ? drives.filter((drive) => drive.letter === letter) : drives;
  const look = async () => {
    setLooking(true);
    try {
      await Promise.all([queryClient.refetchQueries({ queryKey: ["drives"] }), new Promise((done) => setTimeout(done, 700))]);
    } finally {
      setLooking(false);
    }
  };
  if (!loaded) return null;
  const some = drives.some((drive) => drive.media);
  return (
    <div className="bp-discs">
      {drives.length === 0 && (
        <Panel className="bp-disc-none">
          <h2>No disc drive found</h2>
          <p>Connect a CD, DVD or Blu-ray drive (an external USB one works), and it shows up here by itself.</p>
          <Button main autofocus icon={<RefreshCw />} disabled={looking} onPress={() => void look()}>
            {looking ? "Looking…" : "Check again"}
          </Button>
        </Panel>
      )}
      {shown.map((drive, i) => (
        <Drive key={drive.letter} drive={drive} path={path} first={i === Math.max(0, shown.findIndex((one) => one.media))} />
      ))}
      {!letter && !some && (
        <div className="bp-disc-can">
          {DISC_CAN.map(({ key, icon: Icon, title, text }) => (
            <Panel key={key} icon={<Icon />} title={title}>
              <p>{text}</p>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

/** A drive: its disc, turning while it's in, what's being brought from it, and what's on it. */
function Drive({ drive, path, first }: { drive: DriveInfo; path: string; first: boolean }) {
  const { jobs } = useDiscs();
  const [error, setError] = useState<string | null>(null);
  const media = drive.media;
  const own = jobs.filter((job) => job.letter === drive.letter);
  return (
    <section className="bp-drive">
      <header className="bp-drive-head">
        <Thing spec={discThing(drive)} className="bp-drive-disc" />
        <div className="bp-drive-name">
          <span>{["Drive", driveName(drive.letter), drive.name ? `· ${drive.name}` : ""].filter(Boolean).join(" ")}</span>
          <h2>{media ? (media.label ?? DISC_KINDS[media.kind]) : "No disc"}</h2>
          <p>{media ? [media.label ? DISC_KINDS[media.kind] : null, media.protection ? `Protected · ${media.protection}` : null].filter(Boolean).join(" · ") : "Put in a CD, DVD or Blu-ray; Digitify notices it by itself."}</p>
        </div>
        {media && !drive.simulated && <Button onPress={() => void api.driveEject(drive.letter).catch((reason) => setError(errorText(reason)))}>Eject</Button>}
      </header>
      {error && <p className="bp-note error">{error}</p>}
      {own.map((job) => (
        <Job key={job.id} job={job} />
      ))}
      {media && <Contents drive={drive} path={path} first={first} onError={setError} />}
    </section>
  );
}

/** What's being copied or ripped, and how far along it is. */
function Job({ job }: { job: DiscJob }) {
  const { dismissJob } = useDiscs();
  const go = useGo();
  const running = jobRunning(job);
  return (
    <Panel className={`bp-disc-job ${job.phase}`}>
      <div className="bp-disc-job-words" role="status">
        <strong>{[job.kind === "rip" ? "Ripping" : "Importing", jobPhase(job), job.current].filter(Boolean).join(" · ")}</strong>
        {running && (
          <span className="bp-disc-line" role="progressbar" aria-valuenow={Math.round(job.fraction * 100)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${job.fraction * 100}%` }} />
          </span>
        )}
        {job.error && <span className="error">{job.error}</span>}
        {job.warnings.map((warning) => (
          <span key={warning}>{warning}</span>
        ))}
      </div>
      {running ? (
        <Button icon={<Square />} onPress={() => void api.discJobCancel(job.id)}>
          Cancel
        </Button>
      ) : (
        <>
          {job.itemId != null && (
            <Button main icon={<Library />} onPress={() => go({ screen: "item", id: job.itemId! })}>
              Open
            </Button>
          )}
          <Button round icon={<X />} label="Dismiss" onPress={() => dismissJob(job.id)} />
        </>
      )}
    </Panel>
  );
}

function Contents({ drive, path, first, onError }: { drive: DriveInfo; path: string; first: boolean; onError: (message: string | null) => void }) {
  const key = `${drive.media?.kind}:${drive.media?.label}`;
  const contents = useQuery({ queryKey: ["disc-contents", drive.letter, key, path], queryFn: () => api.discContents(drive.letter, path || null), staleTime: Infinity, retry: false });
  if (contents.isLoading) return <p className="bp-note">Reading the disc…</p>;
  if (contents.isError) return <p className="bp-note error">{errorText(contents.error)}</p>;
  const data = contents.data;
  if (!data || data.kind === "empty") return <p className="bp-note">This disc is blank or can't be read.</p>;
  switch (data.kind) {
    case "audio":
      return <AudioDisc key={key} letter={drive.letter} contents={data} first={first} onError={onError} />;
    case "dvd":
    case "bluray":
      return <VideoDisc letter={drive.letter} titles={data.titles} first={first} onError={onError} />;
    case "data":
      return <DataDisc key={path} letter={drive.letter} contents={data} first={first} onError={onError} />;
    case "protected":
      return (
        <Panel icon={<ShieldAlert />} title={`Copy-protected (${data.protection})`}>
          <p>{data.message}</p>
        </Panel>
      );
  }
}

/** Marks what's to be brought, beside its line. */
function Pick({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return <Button round toggle on={on} icon={on ? <Check /> : <Plus />} label={label} onPress={onPress} />;
}
const swap = <T,>(set: Set<T>, one: T) => {
  const next = new Set(set);
  if (!next.delete(one)) next.add(one);
  return next;
};

function AudioDisc({ letter, contents, first, onError }: { letter: string; contents: Extract<DiscContents, { kind: "audio" }>; first: boolean; onError: (message: string | null) => void }) {
  const { playing, paused, play, props } = useDiscAudio(letter, contents.tracks, onError);
  const [format, setFormat] = useState<"flac" | "wav">("flac");
  const [picked, setPicked] = useState(() => new Set(contents.tracks.filter((track) => track.audio).map((track) => track.number)));
  const album = contents.album?.trim() || "Audio CD";
  const start = contents.tracks.find((track) => track.audio)?.number;
  const rip = () => {
    onError(null);
    const titles = Object.fromEntries(contents.tracks.filter((track) => track.title?.trim()).map((track) => [track.number, track.title!]));
    void api.cdRip(letter, { tracks: [...picked].sort((a, b) => a - b), album, artist: contents.artist?.trim() || null, year: null, titles, format }).catch((reason) => onError(errorText(reason)));
  };
  return (
    <>
      <audio {...props} />
      <div className="bp-actions">
        <Button main autofocus={first} icon={playing !== null && !paused ? <Pause /> : <Play />} disabled={start == null} onPress={() => play(playing ?? start!)}>
          {playing !== null && !paused ? "Pause" : "Play"}
        </Button>
        <Button icon={<HardDriveDownload />} disabled={picked.size === 0} onPress={rip}>{`Rip ${plural(picked.size, "track")} to your library`}</Button>
      </div>
      <Choice label="Ripped as" hint="Every part is read twice and compared" value={format} options={[{ value: "flac", name: "FLAC" }, { value: "wav", name: "WAV" }]} onChoose={setFormat} />
      {!contents.album && <p className="bp-note">This CD has no names on it: it's ripped as Audio CD, with its tracks numbered. Name them later in the regular app.</p>}
      <div className="bp-list">
        {contents.tracks.map((track) => {
          const on = playing === track.number;
          const name = track.title || (track.audio ? `Track ${track.number}` : "Data track");
          return (
            <div key={track.number} className="bp-disc-row">
              <Line before={on ? paused ? <Pause aria-hidden /> : <AudioLines aria-hidden /> : <b>{track.number}</b>} title={name} sub={track.artist ?? undefined} end={duration(track.seconds * 1000)} label={`${on && !paused ? "Pause" : "Play"} ${name}`} onOpen={track.audio ? () => play(track.number) : undefined} />
              {track.audio && <Pick on={picked.has(track.number)} label={`Rip ${name}`} onPress={() => setPicked((set) => swap(set, track.number))} />}
            </div>
          );
        })}
      </div>
    </>
  );
}

function VideoDisc({ letter, titles, first, onError }: { letter: string; titles: DiscTitle[]; first: boolean; onError: (message: string | null) => void }) {
  const navigate = useNavigate();
  if (titles.length === 0) return <p className="bp-note">This disc has no titles Digitify can show.</p>;
  const play = (title: number) => {
    bpSound("play");
    stage.launch(document.querySelector(".bp-drive-disc"));
    void navigate({ to: "/disc/$letter/$title", params: { letter, title: String(title) } });
  };
  const bring = (title: number) => {
    onError(null);
    void api.discImport(letter, title).catch((reason) => onError(errorText(reason)));
  };
  return (
    <>
      <p className="bp-note">Titles play straight from the disc. Importing one copies it into your library as it is, with its chapters, audio and subtitles.</p>
      <div className="bp-list">
        {titles.map((title, i) => (
          <div key={title.number} className="bp-disc-row">
            <Line before={<Play aria-hidden />} autofocus={first && i === 0} title={`Title ${title.number}${i === 0 && titles.length > 1 ? " · Longest" : ""}`} sub={`${plural(title.chapters.length, "chapter")} · Audio: ${languages(title.audio)} · Subtitles: ${languages(title.subtitles)}`} end={duration(title.seconds * 1000)} onOpen={() => play(title.number)} />
            <Button icon={<Download />} label={`Import title ${title.number}`} onPress={() => bring(title.number)}>
              Import
            </Button>
          </div>
        ))}
      </div>
    </>
  );
}

function DataDisc({ letter, contents, first, onError }: { letter: string; contents: Extract<DiscContents, { kind: "data" }>; first: boolean; onError: (message: string | null) => void }) {
  const go = useGo();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState(new Set<string>());
  const [said, setSaid] = useState<string | null>(null);
  // The disc's own separator: "\" on Windows, "/" on Linux.
  const root = `${contents.root.replace(/[\\/]$/, "")}${onLinux ? "/" : "\\"}`;
  const all = contents.entries.length > 0 && picked.size === contents.entries.length;
  const bring = async () => {
    onError(null);
    try {
      await api.importStart([...picked].map((path) => root + path), "copy", null);
      libraryChanged(queryClient);
      setSaid(`Importing ${plural(picked.size, "item")}: copies go into your library folder, so they stay after the disc is out.`);
      setPicked(new Set());
    } catch (reason) {
      onError(errorText(reason));
    }
  };
  return (
    <>
      {contents.path && (
        <p className="bp-note bp-disc-where">
          <FolderOpen aria-hidden /> {contents.path.split(/[\\/]/).join("  ›  ")}
        </p>
      )}
      <div className="bp-actions">
        <Button main icon={<HardDriveDownload />} disabled={picked.size === 0} onPress={() => void bring()}>
          {picked.size ? `Import ${plural(picked.size, "item")}` : "Import"}
        </Button>
        <Button icon={all ? <X /> : <Check />} disabled={contents.entries.length === 0} onPress={() => setPicked(all ? new Set() : new Set(contents.entries.map((entry) => entry.path)))}>
          {all ? "Select none" : "Select all"}
        </Button>
      </div>
      {said && <p className="bp-note playing">{said}</p>}
      {contents.entries.length === 0 && <p className="bp-note">This folder is empty.</p>}
      <div className="bp-list">
        {contents.entries.map((entry, i) => {
          const pick = () => setPicked((set) => swap(set, entry.path));
          return (
            <div key={entry.path} className="bp-disc-row">
              <Line before={entry.dir ? <Folder aria-hidden /> : <FileIcon aria-hidden />} autofocus={first && i === 0} title={entry.name} end={entry.dir ? "Folder" : bytes(entry.size)} onOpen={entry.dir ? () => go({ screen: "library", scope: `discs:${letter}:${entry.path}` }) : pick} />
              <Pick on={picked.has(entry.path)} label={`Import ${entry.name}`} onPress={pick} />
            </div>
          );
        })}
      </div>
    </>
  );
}

/** At the top for a while when a disc goes in: the way to it, as the regular app's notice is. */
export function DiscPill({ quiet }: { quiet: boolean }) {
  const { inserted, dismissInserted } = useDiscs();
  const go = useGo();
  const there = !!inserted?.media;
  useEffect(() => {
    if (!there) return;
    if (quiet) {
      dismissInserted();
      return;
    }
    const timer = window.setTimeout(dismissInserted, 20_000);
    return () => window.clearTimeout(timer);
  }, [there, quiet, dismissInserted]);
  if (!inserted?.media || quiet) return null;
  const kind = DISC_KINDS[inserted.media.kind];
  return (
    <div className="bp-now" role="status">
      <Pane radius="round" full={0.16} thick={12} quiet />
      <button
        type="button"
        className="bp-now-open"
        data-bp-focus
        aria-label={`${kind} inserted: open Discs`}
        onClick={() => {
          dismissInserted();
          go({ screen: "library", scope: "discs" });
        }}
      >
        <Pane radius="round" full={0} thick={6} alpha={0.5} />
        <Thing spec={{ ...discThing(inserted, "in"), flat: true }} />
        <span className="bp-now-text">
          <strong>{`${kind} inserted`}</strong>
          <span>{inserted.media.label ?? `Drive ${driveName(inserted.letter)}`}</span>
        </span>
      </button>
    </div>
  );
}
