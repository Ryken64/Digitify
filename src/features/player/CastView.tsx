import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Cast, LoaderCircle, MonitorPlay, Pause, Play, RotateCcw, RotateCw, SkipForward, Square, Volume2, VolumeX } from "lucide-react";
import { api, artworkUrl, errorText } from "../../lib/api";
import { casting, isCasting, useCastStatus } from "../../lib/cast";
import { useItem } from "../../lib/queries";
import { useCoverShape } from "../../lib/preferences";
import { Cover } from "../../components/common";
import { BackButton } from "../../components/BackButton";
import { SeekBar } from "../../components/SeekBar";

const NEXT_COUNTDOWN = 8;

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

const control = (action: "play" | "pause" | "seek" | "volume" | "mute", value?: number) => void api.castControl(action, value).catch(() => {});

/**
 * `/cast` (D-202): a film or an episode playing on a Chromecast, and its remote: play and pause,
 * seek, the TV's volume, the next episode, back to this computer, or stop casting. It keeps playing
 * while you browse; the title bar's Casting button comes back here.
 */
export function CastPage() {
  const status = useCastStatus();
  const navigate = useNavigate();
  const item = useItem(status?.itemId ?? 0, !!status);
  const shapeOf = useCoverShape();
  const [volume, setVolume] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = isCasting(status);
  const data = status ? item.data : undefined;
  const backdrop = data ? ((data.metadata as Record<string, unknown>).backdropKey as string | undefined) : undefined;
  const look = data ? shapeOf({ handler: data.handler, category: data.category, coverShape: (data.metadata as Record<string, unknown>).coverShape as never }) : null;

  // At the end, the next episode in a moment, as in the player.
  const ended = status?.state === "ended";
  useEffect(() => setCountdown(ended && status?.next ? NEXT_COUNTDOWN : null), [ended, status?.next]);
  const playNext = () => {
    if (!status?.next) return;
    setCountdown(null);
    api.castStart(status.deviceId, status.itemId, status.next, null).catch((reason) => setError(errorText(reason)));
  };
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      playNext();
      return;
    }
    const timer = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const leave = () => {
    if (window.history.length > 1) window.history.back();
    else if (status) void navigate({ to: "/item/$id", params: { id: String(status.itemId) } });
    else void navigate({ to: "/" });
  };
  const stop = async () => {
    await casting.saveNow();
    await api.castStop().catch(() => {});
    leave();
  };
  // Back on this computer, from where it got to (films and series; videos start over).
  const watchHere = async () => {
    if (!status) return;
    await casting.saveNow();
    await api.castStop().catch(() => {});
    void navigate({ to: "/watch/$id", params: { id: String(status.itemId) }, search: status.partId ? { part: status.partId } : {}, replace: true });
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

  const shownVolume = volume ?? Math.round(status.volume * 100);
  const stateText = {
    connecting: `Connecting to ${status.device}…`,
    buffering: status.converting ? "Converting for the Chromecast…" : "Loading…",
    playing: null,
    paused: "Paused",
    ended: "Finished",
    stopped: "Casting stopped",
    error: status.message ?? "The Chromecast stopped.",
  }[status.state];
  const waiting = status.state === "connecting" || status.state === "buffering";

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
              {stateText}
              {error && <span className="error"> {error}</span>}
            </p>
            {live && (
              <>
                <div className="cast-seek">
                  <SeekBar time={status.time} duration={status.duration} clock={clock} timeClassName="watch-time" onSeek={(seconds, exact) => exact && control("seek", seconds)} />
                </div>
                <div className="cast-controls">
                  <button type="button" className="round-btn" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => control("seek", Math.max(0, status.time - 10))}>
                    <RotateCcw size={17} />
                  </button>
                  <button
                    type="button"
                    className="round-btn cast-play"
                    aria-label={status.state === "paused" ? "Play" : "Pause"}
                    disabled={status.state === "connecting" || ended}
                    onClick={() => control(status.state === "paused" ? "play" : "pause")}
                  >
                    {status.state === "paused" ? <Play size={20} /> : <Pause size={20} />}
                  </button>
                  <button type="button" className="round-btn" aria-label="Forward 30 seconds" title="Forward 30 seconds" onClick={() => control("seek", status.time + 30)}>
                    <RotateCw size={17} />
                  </button>
                  <span className="cast-gap" />
                  <button type="button" className="round-btn" aria-label={status.muted ? "Unmute the TV" : "Mute the TV"} onClick={() => control("mute", status.muted ? 0 : 1)}>
                    {status.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                  </button>
                  <input
                    type="range"
                    className="watch-volume"
                    aria-label="The TV's volume"
                    min={0}
                    max={100}
                    value={shownVolume}
                    style={{ "--fill": `${shownVolume}%` } as CSSProperties}
                    onChange={(event) => {
                      setVolume(Number(event.target.value));
                      control("volume", Number(event.target.value) / 100);
                    }}
                    onPointerUp={() => setVolume(null)}
                    onBlur={() => setVolume(null)}
                  />
                  <span className="watch-time">{shownVolume}%</span>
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
                  <button type="button" className="btn" onClick={() => setCountdown(null)}>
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
                  <button type="button" className="btn" onClick={() => void watchHere()}>
                    <MonitorPlay size={16} /> Watch here
                  </button>
                  <button type="button" className="btn" onClick={() => void stop()}>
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
