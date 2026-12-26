import type { CSSProperties } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Cast, LoaderCircle, MonitorPlay, Pause, Play, RotateCcw, RotateCw, SkipForward, Square, Volume2, VolumeX } from "lucide-react";
import { artworkUrl, saidShape } from "../../lib/api";
import { useCoverShape } from "../../lib/preferences";
import { Cover } from "../../components/common";
import { BackButton } from "../../components/BackButton";
import { SeekBar } from "../../components/SeekBar";
import { useCastRemote } from "./castRemote";

/**
 * `/cast` (D-202): a film or an episode playing on a Chromecast, and its remote: play and pause,
 * seek, the TV's volume, the next episode, back to this computer, or stop casting. It keeps playing
 * while you browse; the title bar's Casting button comes back here.
 */
export function CastPage() {
  const remote = useCastRemote();
  const { status, item: data, live, ended, waiting, countdown, playNext } = remote;
  const navigate = useNavigate();
  const shapeOf = useCoverShape();
  const backdrop = data ? ((data.metadata as Record<string, unknown>).backdropKey as string | undefined) : undefined;
  const look = data ? shapeOf({ handler: data.handler, category: data.category, coverShape: saidShape(data.metadata) }) : null;
  const leave = () => {
    if (window.history.length > 1) window.history.back();
    else if (status) void navigate({ to: "/item/$id", params: { id: String(status.itemId) } });
    else void navigate({ to: "/" });
  };

  if (!status) {
    return (
      <div className="library-view">
        <div className="cast-page">
          <BackButton />
          <div className="empty">
            <Cast size={30} aria-hidden />
            <h1 className="display">Nothing is being cast</h1>
            <p className="hint">Cast a film, an episode or a video from its player: the Cast button is beside Full screen.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="library-view">
      <div className="cast-page">
        <BackButton />
        <section className="cast-card" aria-label={`Casting ${status.title}`}>
          {(backdrop || data?.coverKey) && (
            <div className="cast-backdrop" aria-hidden style={{ backgroundImage: `url(${backdrop ? artworkUrl(backdrop, "cover") : artworkUrl(data!.coverKey!)})` }} />
          )}
          {data && look && (
            <div className="cast-cover" data-shape={look.shape} style={{ aspectRatio: look.aspect }}>
              <Cover item={data} size="cover" />
            </div>
          )}
          <div className="cast-info">
            <span className={`cast-where${live ? " live" : ""}`}>
              <Cast size={16} aria-hidden /> {live ? `Playing on ${status.device}` : status.device}
            </span>
            <h1 className="display cast-title">
              <Link to="/item/$id" params={{ id: String(status.itemId) }}>
                {status.title}
              </Link>
            </h1>
            {status.episode && <p className="cast-episode">{status.episode}</p>}
            <p className={`cast-state${status.state === "error" ? " error" : ""}`} role="status">
              {waiting && <LoaderCircle size={15} className="spin" aria-hidden />}
              {remote.said}
              {remote.error && <span className="error"> {remote.error}</span>}
            </p>
            {live && (
              <>
                <div className="cast-seek">
                  <SeekBar time={status.time} duration={status.duration} timeClassName="watch-time" onSeek={(seconds, exact) => exact && remote.seek(seconds)} />
                </div>
                <div className="cast-controls">
                  <button type="button" className="round-btn" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => remote.seekBy(-10)}>
                    <RotateCcw size={17} />
                  </button>
                  <button
                    type="button"
                    className="round-btn cast-play"
                    aria-label={status.state === "paused" ? "Play" : "Pause"}
                    disabled={status.state === "connecting" || ended}
                    onClick={remote.toggle}
                  >
                    {status.state === "paused" ? <Play size={20} /> : <Pause size={20} />}
                  </button>
                  <button type="button" className="round-btn" aria-label="Forward 30 seconds" title="Forward 30 seconds" onClick={() => remote.seekBy(30)}>
                    <RotateCw size={17} />
                  </button>
                  <span className="cast-gap" />
                  <button type="button" className="round-btn" aria-label={status.muted ? "Unmute the TV" : "Mute the TV"} onClick={remote.mute}>
                    {status.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                  </button>
                  <input
                    type="range"
                    className="watch-volume"
                    aria-label="The TV's volume"
                    min={0}
                    max={100}
                    value={remote.volume}
                    style={{ "--fill": `${remote.volume}%` } as CSSProperties}
                    onChange={(event) => remote.askVolume(Number(event.target.value))}
                    onPointerUp={remote.releaseVolume}
                    onBlur={remote.releaseVolume}
                  />
                  <span className="watch-time">{remote.volume}%</span>
                </div>
              </>
            )}
            {countdown !== null && status.next && (
              <div className="cast-next" role="status">
                <span className="eyebrow">Next episode in {countdown}</span>
                <strong>{status.nextLabel}</strong>
                <div className="cast-actions">
                  <button type="button" className="btn btn-primary" onClick={playNext}>
                    <Play size={16} /> Play now
                  </button>
                  <button type="button" className="btn" onClick={remote.cancelNext}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <div className="cast-actions">
              {live && status.next && countdown === null && (
                <button type="button" className="btn" title={status.nextLabel ?? undefined} onClick={playNext}>
                  <SkipForward size={16} /> Next episode
                </button>
              )}
              {live ? (
                <>
                  <button type="button" className="btn" onClick={() => void remote.watchHere()}>
                    <MonitorPlay size={16} /> Watch here
                  </button>
                  <button type="button" className="btn" onClick={() => void remote.stop().then(leave)}>
                    <Square size={14} fill="currentColor" /> Stop casting
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={leave}>
                  Back
                </button>
              )}
            </div>
            {live && <p className="hint cast-note">Subtitles stay on this computer: they aren&rsquo;t sent to the TV.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
