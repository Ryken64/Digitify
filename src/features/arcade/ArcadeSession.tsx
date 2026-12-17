import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { api } from "../../lib/api";
import { useAmbient } from "../../lib/ambient/AmbientProvider";
import { usePreferences } from "../../lib/preferences";
import { libraryChanged } from "../../lib/queries";

/**
 * While an Arcade game runs (D-035, D-041), the menu music is silenced (it can be switched back on
 * for the game); a song of the library playing goes on (D-357). Whether Digitify stays open or hides
 * meanwhile is the core's part. When the game closes, the menu music carries on.
 */
export function ArcadeSession() {
  const { setInGame } = useAmbient();

  // A game installed or removed in a store (D-037): Arcade looks again by itself.
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();
  const downloadCovers = useRef(preferences.arcade.downloadCovers);
  downloadCovers.current = preferences.arcade.downloadCovers;
  // Steam's and Epic Games' covers kept as their launchers show them (D-198): when Digitify opens,
  // and after a store's games change.
  const followLaunchers = useRef(preferences.arcade.followLauncherCovers);
  followLaunchers.current = preferences.arcade.followLauncherCovers;
  useEffect(() => {
    if (followLaunchers.current) void api.arcadeFollowLauncherCovers(downloadCovers.current).catch(() => {});
  }, []);
  useEffect(() => {
    const off = listen("arcade-stores-changed", () => {
      void api
        .arcadeScan(downloadCovers.current)
        .then(() => (followLaunchers.current ? api.arcadeFollowLauncherCovers(downloadCovers.current).catch(() => 0) : 0))
        .then(() => {
          void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
          void queryClient.invalidateQueries({ queryKey: ["arcade-status"] });
        })
        .catch(() => {});
    });
    return () => void off.then((stop) => stop());
  }, [queryClient]);
  // Game clips and screenshots brought in (D-274): Videos, Pictures and the games' details show them.
  useEffect(() => {
    const off = listen("game-media", () => {
      libraryChanged(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["game-media"] });
      void queryClient.invalidateQueries({ queryKey: ["game-media-overview"] });
    });
    return () => void off.then((stop) => stop());
  }, [queryClient]);

  // Games added, found or given a cover, wherever Digitify is: the search (D-105) and Home see them.
  useEffect(() => {
    const off = listen("arcade-changed", () => void queryClient.invalidateQueries({ queryKey: ["arcade-games"] }));
    return () => void off.then((stop) => stop());
  }, [queryClient]);

  useEffect(() => {
    const off = listen<{ running?: number | null; ended?: number }>("arcade-session", (event) => {
      // Only a game that runs (or ended) matters here, not one still being started by its store.
      if (!event.payload || !("running" in event.payload)) return;
      const running = event.payload.running != null;
      setInGame(running);
      // Which game runs, wherever Digitify is: the profile's status shows it (D-358).
      void queryClient.invalidateQueries({ queryKey: ["arcade-status"] });
      // Time played counts in Home's statistics (D-041), whenever one of the games ends (D-360).
      if (!running || event.payload.ended != null) {
        void queryClient.invalidateQueries({ queryKey: ["stats"] });
        void queryClient.invalidateQueries({ queryKey: ["week-review"] });
      }
      // Only the menu music falls silent while a game runs (setInGame); a song of the library playing
      // goes on (D-357).
    });
    return () => void off.then((stop) => stop());
  }, [setInGame, queryClient]);
  return null;
}
