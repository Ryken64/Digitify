import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { focusFirst } from "../../lib/bigpicture";
import type { PadAction } from "../../lib/gamepad";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePreferences } from "../../lib/preferences";
import { useDashboard } from "../../lib/queries";
import { useProfile, useProfileExtras } from "../profile/data";
import { playTime, useArcade } from "../arcade/shared";
import { SECTIONS, toward, type Face, type Turn } from "./gl/sections";
import { stage } from "./gl/stage";
import { icon, iconRows } from "./gl/glyphs";
import { useGo } from "./kit";
import { FlatBlocks, useFlat } from "./Stage";
import { bpSound } from "./sounds";
import type { BigPictureSearch } from "./BigPicture";

/** The side of the cube one was last at: leaving a section comes back to it. */
let side: Face = "home";
export const cubeSide = () => side;
export const setCubeSide = (face: Face) => void (side = face);

/** Where each side leads. */
const LEADS: Record<Face, BigPictureSearch> = {
  home: { screen: "home" },
  library: { screen: "library" },
  music: { screen: "music" },
  arcade: { screen: "arcade" },
  profile: { screen: "profile" },
  options: { screen: "options" },
};

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What each side holds right now, in a line under its name. */
function useSides(): Record<Face, string> {
  const dashboard = useDashboard();
  const { games } = useArcade();
  const music = useMusic();
  const profile = useProfile();
  const extras = useProfileExtras();
  const { preferences } = usePreferences();
  const playlists = useQuery({ queryKey: ["playlists"], queryFn: api.playlistsList });
  return useMemo(() => {
    const totals = dashboard.data?.totals;
    const played = (games.data ?? []).reduce((sum, game) => sum + game.playSeconds, 0);
    const last = [...(games.data ?? [])].filter((game) => game.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""))[0];
    const next = dashboard.data?.continueWatching[0] ?? dashboard.data?.continueItems[0];
    const name = profile.data?.name?.trim();
    return {
      home: next ? `Continue ${next.title}` : last ? `Last played ${last.title}` : "What's new, what's next and your shortcuts",
      library: totals ? count(totals.items, "item") : "Your books, films, videos and pictures",
      music: music.active && music.current ? `${music.paused ? "Paused" : "Playing"}: ${music.current.title}${music.current.artist ? `, ${music.current.artist}` : ""}` : playlists.data?.length ? count(playlists.data.length, "playlist") : "Your songs, albums and playlists",
      arcade: games.data?.length ? `${count(games.data.length, "game")}${played > 60 ? ` · ${playTime(played)} played` : ""}` : "Your games",
      profile: [name, extras.data ? `Level ${extras.data.level.level}` : null].filter(Boolean).join(" · ") || "Your profile",
      options: `${preferences.bigPicture.navigation === "cursor" ? "Cursor" : "Selection"} · controller, sound and startup`,
    };
  }, [dashboard.data, games.data, music.active, music.current, music.paused, profile.data, extras.data, preferences.bigPicture.navigation, playlists.data]);
}

/**
 * Big Picture's main menu (D-390): a cube of glass with a section on each side. The stick turns it, A goes
 * in. For the mouse and the cursor, each side's name and the cube itself are buttons, just where they're drawn.
 */
export function CubeMenu({ boot, pad, onMenu }: { boot: boolean; pad: RefObject<((action: PadAction) => boolean) | null>; onMenu: () => void }) {
  const go = useGo();
  const [face, setFace] = useState<Face>(side);
  const [booting, setBooting] = useState(boot);
  const root = useRef<HTMLDivElement>(null);
  const sides = useSides();
  const hush = useRef(() => {});

  useLayoutEffect(() => {
    if (!boot) return stage.gather(side);
    // Its sound starts when it does: as soon as the stage can draw.
    stage.onBoot = () => void (hush.current = bpSound("boot"));
    stage.boot(side, () => setBooting(false));
    return () => void (stage.onBoot = null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const skip = () => {
    hush.current();
    bpSound("enter", { section: side });
    stage.cube.skipBoot(stage.now());
    setBooting(false);
  };
  useEffect(() => {
    if (root.current && !booting) focusFirst(root.current, { show: () => {}, scroll: () => {} });
  }, [booting]);

  const turn = (way: Turn) => {
    const next = stage.cube.turn(way, stage.now());
    stage.wake();
    side = next;
    setFace(next);
    bpSound("turn", { at: way === "left" ? -1 : way === "right" ? 1 : 0, up: way === "up" ? true : way === "down" ? false : undefined, section: next });
  };
  const enter = () => {
    bpSound("enter", { section: face });
    stage.cube.enter();
    side = face;
    go(LEADS[face], "cube");
  };
  // The controller is the cube's first; what it doesn't use is the page's.
  useLayoutEffect(() => {
    pad.current = (action) => {
      if (booting) {
        skip();
        return true;
      }
      switch (action) {
        case "up":
        case "down":
        case "left":
        case "right":
          turn(action);
          return true;
        case "lb":
        case "rb":
          turn(action === "lb" ? "left" : "right");
          return true;
        case "back":
          onMenu();
          return true;
        default:
          return false;
      }
    };
    return () => void (pad.current = null);
  });
  const from = stage.cube.from;
  // Where the stage can't be drawn, the side one is at, flat, with what's around it.
  const flat = useFlat();
  const drawn = SECTIONS[face].icon;
  return (
    <div className={`bp-cube${booting ? " booting" : ""}`} ref={root} data-face={face} onClickCapture={booting ? skip : undefined} style={{ ["--tint" as string]: SECTIONS[face].color }}>
      <h1 className={flat ? "bp-cube-name" : "sr-only"}>{SECTIONS[face].name}</h1>
      <div className="bp-cube-sides">
        <button type="button" className="bp-cube-in" data-bp-focus data-bp-autofocus aria-label={`Open ${SECTIONS[face].name}`} onClick={enter}>
          {flat && <FlatBlocks key={face} spec={{ color: `color-mix(in srgb, ${SECTIONS[face].color} 55%, #fff)`, cells: icon(drawn, 1), across: iconRows(drawn)[0].length, down: iconRows(drawn).length }} />}
        </button>
        {(["left", "right", "up", "down"] as const).map((way) => (
          <button key={way} type="button" className={`bp-cube-side ${way}`} tabIndex={-1} aria-label={`Turn to ${SECTIONS[toward(face, way, from)].name}`} onClick={() => turn(way)}>
            {flat && SECTIONS[toward(face, way, from)].name}
          </button>
        ))}
      </div>
      <p className="bp-cube-says" key={face}>
        {sides[face]}
      </p>
    </div>
  );
}
