import { useLayoutEffect, useRef } from "react";
import { Cast, ChevronLeft, LoaderCircle, Minus, MonitorPlay, Pause, Play, Plus, RotateCcw, RotateCw, SkipForward, Square, Volume2, VolumeX } from "lucide-react";
import { useAmbientHold } from "../../lib/ambient/AmbientProvider";
import { focusFirst } from "../../lib/bigpicture";
import { isCasting, useCastStatus } from "../../lib/cast";
import { usePad, type PadAction } from "../../lib/gamepad";
import { usePreferences } from "../../lib/preferences";
import { SeekBar } from "../../components/SeekBar";
import { useCastRemote } from "../player/castRemote";
import { Meter } from "./figures";
import { stage } from "./gl/stage";
import { Button, Empty, Hint, Page, Room, STAGE, useGo } from "./kit";
import { One, useDetailThing } from "./OnePage";
import { bpSound, quietly } from "./sounds";
import { Pane } from "./Stage";

/** What a press changes the TV's volume by, in percent. */
const LOUDER = 5;

/**
 * What's playing on a Chromecast, in Big Picture (D-411): the film itself, and its remote, as `/cast` is in the
 * regular app (D-202). X plays or pauses, LB and RB go back 10 seconds and ahead 30, LT and RT are the TV's volume.
 */
export function CastPage() {
  const remote = useCastRemote();
  const { status, item, live, countdown } = remote;
  const thing = useDetailThing();
  const { preferences } = usePreferences();
  const cursor = preferences.bigPicture.navigation === "cursor";
  const next = countdown !== null && !!status?.next;
  // The TV is what's heard.
  useAmbientHold("media", live);
  // The buttons change as it ends, the next one is about to begin or something else plays: the selection goes to the new first one.
  const was = useRef({ live, next });
  useLayoutEffect(() => {
    const changed = was.current.live !== live || (next && !was.current.next);
    was.current = { live, next };
    const page = document.querySelector(".bp-cast");
    if (page && !cursor && (changed || document.activeElement === document.body)) quietly(() => focusFirst(page, STAGE));
  }, [live, next, cursor, item?.id]);
  const releasing = useRef(0);
  const louder = (by: number) => {
    remote.askVolume(Math.max(0, Math.min(100, remote.volume + by)));
    window.clearTimeout(releasing.current);
    releasing.current = window.setTimeout(remote.releaseVolume, 2500);
  };
  usePad((action) => {
    if (!live) return;
    if (action === "x") {
      bpSound(status?.state === "paused" ? "on" : "off");
      remote.toggle();
      return true;
    }
    if (action === "lb" || action === "rb") remote.seekBy(action === "lb" ? -10 : 30);
    else if (action === "lt" || action === "rt") louder(action === "lt" ? -LOUDER : LOUDER);
    else return;
    bpSound("key", { up: action === "rb" || action === "rt" });
    return true;
  });
  const leave = () => {
    stage.pass("back");
    window.history.back();
  };
  if (!status)
    return (
      <Page className="bp-cast">
        <Room section="library" />
        <Empty>Nothing is being cast. Play a film, an episode or a video, and press Cast in its player.</Empty>
      </Page>
    );
  // Its cover comes a moment after what the TV says.
  if (!item) return <Page className="bp-cast">{null}</Page>;
  const paused = status.state === "paused";
  return (
    <One
      spec={thing(item)}
      section="library"
      color={item.coverColor}
      mark={{ item: item.id, favorite: item.isFavorite }}
      eyebrow={
        <>
          <Cast /> {live ? `Playing on ${status.device}` : status.device}
        </>
      }
      title={status.title}
      sub={status.episode}
    >
      <div className="bp-cast">
        <p className={`bp-cast-state${status.state === "error" || remote.error ? " error" : ""}`} role="status">
          {remote.waiting && <LoaderCircle className="spin" aria-hidden />}
          {remote.error ?? remote.said ?? "Subtitles stay on this computer: they aren't sent to the TV."}
        </p>
        {live && (
          <>
            <div className="bp-playing-line">
              <Meter value={status.duration ? status.time / status.duration : 0} cubes={60} label="Position" />
              <SeekBar time={status.time} duration={status.duration} timeClassName="bp-playing-time" onSeek={(seconds, exact) => exact && remote.seek(seconds)} />
            </div>
            <div className="bp-playing-controls">
              <Button round className="lg" icon={<RotateCcw />} label="Back 10 seconds" onPress={() => remote.seekBy(-10)} />
              <Button round main className="xl" autofocus={!next} icon={paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />} label={paused ? "Play" : "Pause"} onPress={remote.toggle} />
              <Button round className="lg" icon={<RotateCw />} label="Forward 30 seconds" onPress={() => remote.seekBy(30)} />
              <span className="bp-cast-volume" role="group" aria-label="The TV's volume">
                <Button round icon={status.muted ? <VolumeX /> : <Volume2 />} label={status.muted ? "Unmute the TV" : "Mute the TV"} toggle on={status.muted} onPress={remote.mute} />
                <Button round icon={<Minus />} label="Lower the TV's volume" onPress={() => louder(-LOUDER)} />
                <b>{remote.volume}%</b>
                <Button round icon={<Plus />} label="Raise the TV's volume" onPress={() => louder(LOUDER)} />
              </span>
            </div>
          </>
        )}
        {next && (
          <p className="bp-cast-next" role="status">
            <span>Next episode in {countdown}</span>
            <strong>{status.nextLabel}</strong>
          </p>
        )}
        <div className="bp-actions">
          {next ? (
            <>
              <Button main autofocus icon={<Play fill="currentColor" />} onPress={remote.playNext}>
                Play now
              </Button>
              <Button onPress={remote.cancelNext}>Cancel</Button>
            </>
          ) : (
            live &&
            status.next && (
              <Button icon={<SkipForward />} label={status.nextLabel ? `Next episode: ${status.nextLabel}` : undefined} onPress={remote.playNext}>
                Next episode
              </Button>
            )
          )}
          {live ? (
            <>
              <Button icon={<MonitorPlay />} onPress={() => void remote.watchHere()}>
                Watch here
              </Button>
              <Button icon={<Square fill="currentColor" />} onPress={() => void remote.stop().then(leave)}>
                Stop casting
              </Button>
            </>
          ) : (
            <Button main autofocus icon={<ChevronLeft />} onPress={leave}>
              Back
            </Button>
          )}
        </div>
      </div>
    </One>
  );
}

/** What the controller's buttons do there, along the bottom. */
export function CastHints({ onPress }: { onPress: (action: PadAction) => void }) {
  const status = useCastStatus();
  const turn = <Hint of={["rs"]} icon={<i className="bp-stick right" aria-hidden />} label="Turn it" onPress={() => stage.turnOver()} />;
  if (!isCasting(status)) return status && turn;
  return (
    <>
      {turn}
      <Hint of={["x"]} label={status?.state === "paused" ? "Play" : "Pause"} onPress={onPress} />
      <Hint of={["lb", "rb"]} label="Skip" onPress={onPress} />
      <Hint of={["lt", "rt"]} label="TV volume" onPress={onPress} />
    </>
  );
}

/** At the top while something plays on a TV: the way back to its remote, as the regular title bar's button is. */
export function CastPill({ quiet }: { quiet: boolean }) {
  const status = useCastStatus();
  const go = useGo();
  if (!status || !isCasting(status) || quiet) return null;
  return (
    <div className="bp-now" role="group" aria-label="Casting">
      <Pane radius="round" full={0.16} thick={12} quiet />
      <button type="button" className="bp-now-open bp-casting" data-bp-focus aria-label={`Casting ${status.title} to ${status.device}: open its remote`} onClick={() => go({ screen: "cast" })}>
        <Pane radius="round" full={0} thick={6} alpha={0.5} />
        <Cast aria-hidden />
        <span className="bp-now-text">
          <strong>{status.title}</strong>
          <span>On {status.device}</span>
        </span>
      </button>
    </div>
  );
}
