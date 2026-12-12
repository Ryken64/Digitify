import { useEffect, useState } from "react";
import { DiscordPresence } from "../lib/discord";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { api, pictureUrl } from "../lib/api";
import { AmbientProvider } from "../lib/ambient/AmbientProvider";
import { MusicProvider } from "../lib/music/MusicProvider";
import { FloatingMusicProvider } from "../lib/music/floating";
import { GlobalShortcuts } from "../lib/globalShortcuts";
import { DiscsProvider } from "../lib/discs";
import { DiscNotice } from "../features/discs/DiscsPage";
import { ImporterProvider } from "../lib/importer";
import { PreferencesProvider, usePreferences } from "../lib/preferences";
import { useAppStatus, useLibraryEvents } from "../lib/queries";
import { TitleBar } from "../components/TitleBar";
import { StatusBar } from "../components/StatusBar";
import { ScrollTop } from "../components/ScrollTop";
import { DownloadLimitSync } from "../lib/transfers";
import { DropOverlay, ImportReviewDialog } from "../features/import/ImportUI";
import { BookBuilderDialog } from "../features/builder/BookBuilder";
import { ImportUrlDialog, OnlineQueueRefresh } from "../features/online/ImportUrl";
import { Onboarding } from "../features/onboarding/Onboarding";
import { BuilderContext, ImportUrlContext } from "./catalog";
import { AppShortcuts } from "./AppShortcuts";
import { ArcadeSession } from "../features/arcade/ArcadeSession";
import { useSegmentedGlide } from "../lib/segmentedGlide";
import { MediaKeys } from "../lib/mediaKeys";
import { SleepTimerRunner } from "../lib/sleepTimer";
import { TrayHold } from "../lib/trayHold";
import { SteamHoursAuto } from "../features/arcade/shared";
import { ProgramPicker } from "../features/arcade/ProgramPicker";
import { ControllerSync } from "../features/settings/ControllerSettings";
import { CommandPalette } from "../features/palette/CommandPalette";
import { FloatingVideo } from "../features/player/FloatingVideo";
import { AchievementNotice } from "../features/home/YearViews";
import { ResumeNotice } from "../features/home/ResumeNotice";
import { PerfWatch } from "../lib/perfWatch";
import { CloseConfirm, WhatsNew, UpdateDialog } from "../features/app/AppDialogs";
import { BigPictureCursor, BigPictureLauncher } from "../features/bigpicture/Launcher";
import { blockHistoryKeys } from "../components/BackButton";
import { watchCasting } from "../lib/cast";
import { BusyIndicator, CopyNote } from "./BusyIndicator";
import { wallpaperStyle } from "../components/WallpaperAdjust";

/** Colors per section (D-054): tells the preferences which section is on screen. */
function SectionColor() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { setSection } = usePreferences();
  useEffect(() => {
    const library = /^\/library\/([^/]+)/.exec(pathname);
    const section = pathname.startsWith("/arcade") ? "arcade" : library && !["all", "favorites"].includes(library[1]) ? decodeURIComponent(library[1]) : null;
    setSection(section);
  }, [pathname, setSection]);
  return null;
}

export function Root() {
  // Button groups' highlight slides to the chosen button (D-047).
  useSegmentedGlide();
  const status = useAppStatus();
  // Decided from the route being rendered rather than the address: while a navigation is in
  // progress the address already changed, and deciding from it would mount the old page again.
  // The image viewer takes the whole window too, with its own top bar and window buttons (D-222).
  const fullWindow = useRouterState({ select: (state) => state.matches.some((match) => match.routeId === "/read/$id" || match.routeId === "/watch/$id" || match.routeId === "/view/$id" || match.routeId === "/disc/$letter/$title" || match.routeId === "/bp") });
  const bigPictureRoute = useRouterState({ select: (state) => state.matches.some((match) => match.routeId === "/bp") });
  const [builderCategory, setBuilderCategory] = useState<string | null>(null);
  const [importUrlCategory, setImportUrlCategory] = useState<string | null>(null);
  useLibraryEvents();
  // What's cast to a Chromecast, followed from every screen (D-202).
  useEffect(() => watchCasting(), []);
  // A page's Back is the one way back (D-138): no mouse side buttons or Alt+←/→.
  useEffect(() => blockHistoryKeys(), []);
  // No right-click menu (D-185) unless a part of the app gives one of its own, or in a text field
  // (copy and paste). On something with a ⋯ (a cover, a game, a collection, a song's row), a right
  // click opens that ⋯ (D-197).
  useEffect(() => {
    const block = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, [contenteditable='true'], [data-context-menu]")) return;
      event.preventDefault();
      const more = quickMenuFor(target);
      if (more) {
        // Radix's menus open as their button is pressed, not on a click.
        more.focus({ preventScroll: true });
        more.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse", isPrimary: true }));
      }
    };
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);
  // The manual that comes with Digitify (D-149), once a library is open: added the first time,
  // replaced by a newer one, or left gone if it was deleted.
  const libraryReady = status.data?.libraryOpen ?? false;
  useEffect(() => {
    if (libraryReady) void api.manualSync().catch(() => undefined);
  }, [libraryReady]);

  if (!status.data) return null;
  const libraryOpen = status.data.libraryOpen;

  // Preferences and ambient music wrap every screen, so the music carries on between them.
  return (
    <PreferencesProvider initial={status.data.preferences}>
      <AmbientProvider>
        <MusicProvider>
        <FloatingMusicProvider>
        <DiscsProvider>
        <AppShortcuts />
        <GlobalShortcuts />
        <MediaKeys />
        <SleepTimerRunner />
        <TrayHold />
        <SteamHoursAuto />
        <DownloadLimitSync />
        <DiscordPresence />
        <ProgramPicker />
        <ControllerSync />
        <CloseConfirm />
        <SectionColor />
        <ArcadeSession />
        <BigPictureLauncher />
        <BusyIndicator />
        <CopyNote />
        {fullWindow ? (
          // Readers, the players, the image viewer and Big Picture take the whole window.
          <>
            <Outlet />
            {/* From Big Picture, readers and the player are used with its cursor. */}
            {!bigPictureRoute && <BigPictureCursor />}
          </>
        ) : (
          <ImporterProvider enabled={libraryOpen}>
            <BuilderContext.Provider value={setBuilderCategory}>
            <ImportUrlContext.Provider value={setImportUrlCategory}>
              <div className="app">
                {libraryOpen && <AppWallpaper />}
                <TitleBar searchEnabled={libraryOpen} />
                {libraryOpen ? (
                  <main className="app-main">
                    <Outlet />
                    {/* Back to the top of Home, a Library view or Arcade (D-239). */}
                    <ScrollTop />
                  </main>
                ) : (
                  <Onboarding status={status.data} />
                )}
                {/* Recent games, Downloads and imports, and the version (D-217). */}
                {libraryOpen && <StatusBar version={status.data.version} />}
              </div>
              {libraryOpen && (
                <>
                  <ImportReviewDialog />
                  <DropOverlay />
                  <BookBuilderDialog category={builderCategory} onClose={() => setBuilderCategory(null)} />
                  <ImportUrlDialog category={importUrlCategory} onClose={() => setImportUrlCategory(null)} />
                  <OnlineQueueRefresh />
                  <DiscNotice />
                  <CommandPalette />
                  <FloatingVideo />
                  <AchievementNotice />
                  <PerfWatch />
                  <ResumeNotice />
                  <WhatsNew />
                  <UpdateDialog />
                </>
              )}
            </ImportUrlContext.Provider>
            </BuilderContext.Provider>
          </ImporterProvider>
        )}
        </DiscsProvider>
        </FloatingMusicProvider>
        </MusicProvider>
      </AmbientProvider>
    </PreferencesProvider>
  );
}

/** The ⋯ buttons of covers, games, collections and songs' rows (D-185, D-197). */
const QUICK_MORE = ".item-quick-button, .arcade-quick-button, [data-quick-more]";

/**
 * The ⋯ of the thing right-clicked (D-197): the nearest enclosing element holding exactly one ⋯,
 * so a click in a grid's gap opens none. None while selecting, when the ⋯ is hidden.
 */
function quickMenuFor(target: Element | null): HTMLElement | null {
  for (let node = target, depth = 0; node && node !== document.body && depth < 10; node = node.parentElement, depth++) {
    const found = node.matches(QUICK_MORE) ? [node] : [...node.querySelectorAll(QUICK_MORE)];
    if (found.length > 1) return null;
    const [more] = found;
    if (more instanceof HTMLElement) return more.offsetParent !== null && getComputedStyle(more).visibility !== "hidden" ? more : null;
  }
  return null;
}

/** Digitify's background (D-198): the photo picked in the image viewer, behind the whole app. */
function AppWallpaper() {
  const { preferences } = usePreferences();
  if (preferences.homeWallpaper == null) return null;
  // Placed as Adjust background says (D-212); what's over it (Fade, Dim, Blur, Vignette or none,
  // D-260) is the wallpaper's ::after.
  return (
    <div className="app-wallpaper" data-effect={preferences.wallpaperView.effect ?? "fade"} aria-hidden>
      {/* A photo whose file is gone shows nothing, not a broken picture. */}
      <img
        key={preferences.homeWallpaper}
        src={pictureUrl(preferences.homeWallpaper)}
        alt=""
        draggable={false}
        style={wallpaperStyle(preferences.wallpaperView)}
        onError={(event) => (event.currentTarget.style.visibility = "hidden")}
      />
    </div>
  );
}
