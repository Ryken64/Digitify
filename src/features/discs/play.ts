import { useRef, useState } from "react";
import { cdTrackUrl, errorText, type DiscContents, type DiscJob } from "../../lib/api";
import { useAmbientHold } from "../../lib/ambient/AmbientProvider";
import { useMusic } from "../../lib/music/MusicProvider";
import { useKeptVolume } from "../../lib/sound";

/** What the Discs page and Big Picture's (D-406) have in common: a CD's sound, and how a disc's parts are said. */

/** An audio CD's tracks, played straight from it, one after another. `props` are its <audio>'s. */
export function useDiscAudio(letter: string, tracks: Extract<DiscContents, { kind: "audio" }>["tracks"], onError: (message: string) => void) {
  const music = useMusic();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [paused, setPaused] = useState(true);
  useAmbientHold("media", playing !== null && !paused);
  // An audio CD's tracks play at their kept volume, set in Settings › Sound (D-289).
  const sound = useKeptVolume("disc");
  const play = (number: number) => {
    const element = audio.current;
    if (!element) return;
    if (playing === number) {
      if (element.paused) void element.play();
      else element.pause();
      return;
    }
    if (music.active && !music.paused) music.pause();
    element.src = cdTrackUrl(letter, number);
    setPlaying(number);
    void element.play().catch((reason) => onError(errorText(reason)));
  };
  return {
    playing,
    paused,
    play,
    props: {
      ref: (element: HTMLAudioElement | null) => {
        audio.current = element;
        sound.ref(element);
      },
      onVolumeChange: sound.onVolumeChange,
      onPlay: () => setPaused(false),
      onPause: () => setPaused(true),
      onEnded: () => {
        const next = tracks.find((t) => t.audio && t.number > (playing ?? 0));
        if (next) play(next.number);
        else setPlaying(null);
      },
      onError: () => {
        if (playing !== null) onError("This track can't be read from the disc.");
      },
    },
  };
}

export function languages(codes: string[]): string {
  const names = new Intl.DisplayNames(undefined, { type: "language" });
  const list = codes.map((code) => {
    if (!code) return "Unknown";
    try {
      return names.of(code) ?? code;
    } catch {
      return code;
    }
  });
  return list.length ? list.join(", ") : "None";
}

export const jobRunning = (job: DiscJob) => job.phase !== "done" && job.phase !== "failed" && job.phase !== "cancelled";
export const jobPhase = (job: DiscJob) =>
  ({
    reading: job.kind === "rip" ? "Reading and verifying" : "Copying",
    encoding: "Encoding",
    importing: "Adding to your library",
    done: "Done",
    failed: "Failed",
    cancelled: "Cancelled",
  })[job.phase];
