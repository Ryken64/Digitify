import { useCallback, useEffect, useRef, type SyntheticEvent } from "react";
import { usePreferences, type Mutes } from "./preferences";

/** The sounds an audio or video element of the page plays at, as kept (D-289). */
type KeptSound = keyof Mutes & ("clips" | "online" | "disc");

/**
 * An `<audio>` or `<video>` at its sound's kept volume (D-289): it starts there, follows Settings
 * › Sound, and what's changed with its own controls is kept for next time.
 */
export function useKeptVolume(key: KeptSound) {
  const { preferences, update } = usePreferences();
  const volume = preferences.volumes[key];
  const muted = preferences.mutes[key];
  const kept = useRef({ volume, muted });
  kept.current = { volume, muted };
  const element = useRef<HTMLMediaElement | null>(null);
  const apply = (media: HTMLMediaElement) => {
    const wanted = kept.current.volume / 100;
    if (Math.abs(media.volume - wanted) > 0.004) media.volume = wanted;
    if (media.muted !== kept.current.muted) media.muted = kept.current.muted;
  };
  const ref = useCallback((media: HTMLMediaElement | null) => {
    element.current = media;
    if (media) apply(media);
  }, []);
  useEffect(() => {
    if (element.current) apply(element.current);
  }, [volume, muted]);
  const setVolume = useCallback((next: number) => update((current) => ({ volumes: { ...current.volumes, [key]: Math.round(next) }, mutes: { ...current.mutes, [key]: false } })), [key, update]);
  const setMuted = useCallback((next: boolean) => update((current) => ({ mutes: { ...current.mutes, [key]: next } })), [key, update]);
  // Changed with the element's own controls: kept.
  const onVolumeChange = useCallback(
    (event: SyntheticEvent<HTMLMediaElement>) => {
      const media = event.currentTarget;
      const next = Math.round(media.volume * 100);
      if (next === kept.current.volume && media.muted === kept.current.muted) return;
      update((current) => ({ volumes: { ...current.volumes, [key]: next }, mutes: { ...current.mutes, [key]: media.muted } }));
    },
    [key, update],
  );
  return { ref, onVolumeChange, volume, muted, setVolume, setMuted };
}
