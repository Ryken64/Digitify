import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cloud, ExternalLink, Pause, Play, RefreshCw, RotateCcw, RotateCw } from "lucide-react";
import { api, errorText, saidShape } from "../../lib/api";
import { useAmbientHold } from "../../lib/ambient/AmbientProvider";
import { useMusic } from "../../lib/music/MusicProvider";
import { usePad } from "../../lib/gamepad";
import { clock } from "../../lib/format";
import { useKeptVolume } from "../../lib/sound";
import { SourceTag } from "../../components/SourceTag";
import { embedUrl, refusal, useEmbedHost } from "../online/OnlinePlayer";
import { useEmbedControl } from "../online/embedControl";
import { glowing } from "./gl/sections";
import { Button, Empty, Page, Room } from "./kit";
import { Pane } from "./Stage";

/**
 * An online item (D-028) in Big Picture: the service's official player on a screen of its own, with
 * buttons a controller reaches (X plays or pauses, LB/RB go back or ahead 10 s).
 */
export function OnlinePage({ id }: { id: number }) {
  const item = useQuery({ queryKey: ["item", id], queryFn: () => api.item(id) });
  const frame = useRef<HTMLIFrameElement>(null);
  const [error, setError] = useState<string | null>(null);
  // A link Digitify plays itself, at the online player's kept volume (D-289).
  const sound = useKeptVolume("online");
  useAmbientHold("media", true);
  const music = useMusic();
  useEffect(() => {
    if (music.active && !music.paused) music.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const source = item.data?.online ?? null;
  const host = useEmbedHost();
  const control = useEmbedControl(frame, source?.provider ?? "");
  const canSeek = source?.provider === "youtube" || source?.provider === "soundcloud" || source?.provider === "spotify" || source?.provider === "tiktok";
  usePad((action) => {
    if (!source) return;
    if (action === "x") (control.state.refused ? control.again : control.toggle)();
    else if (action === "lb") control.seek(-10);
    else if (action === "rb") control.seek(10);
    else return;
    return true;
  });
  const data = item.data;
  if (!data) return <Page>{item.isError ? <Empty>That item isn't in your library anymore.</Empty> : null}</Page>;
  const room = <Room section={data.handler === "audio" ? "music" : "library"} own={glowing(data.coverColor)} />;
  if (!source || source.downloaded)
    return (
      <Page>
        {room}
        <Empty>This item plays from your library.</Empty>
      </Page>
    );
  const embed = host === undefined ? null : embedUrl(source, window.location.origin, host);
  const audio = data.handler === "audio" && source.provider !== "youtube";
  const upright = source.provider === "tiktok" || saidShape(data.metadata) === "tall";
  const { playing, time, duration, refused } = control.state;
  return (
    <Page className="bp-online">
      {room}
      <header>
        <h1>{data.title}</h1>
        <span className="bp-online-from">
          <SourceTag service={source.service} />
          <span>
            <Cloud /> Online, needs a connection
          </span>
        </span>
      </header>
      <div className={`bp-online-screen${audio ? " audio" : upright ? " upright" : ""}`}>
        <Pane radius={24} full={0.3} thick={26} quiet solid />
        <div>
          {host === undefined ? null : embed ? (
            <iframe ref={frame} src={embed} title={`${data.title} on ${source.service}`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" onLoad={control.onLoad} />
          ) : data.handler === "audio" ? (
            <audio ref={sound.ref} src={source.url} controls autoPlay onVolumeChange={sound.onVolumeChange} />
          ) : (
            <video ref={sound.ref} src={source.url} controls autoPlay onVolumeChange={sound.onVolumeChange} />
          )}
        </div>
      </div>
      <div className="bp-actions">
        {embed && canSeek && !refused && (
          <Button icon={<RotateCcw />} onPress={() => control.seek(-10)}>
            10 s
          </Button>
        )}
        {/* One button throughout, so the selection stays on it when the player refuses. */}
        {embed && (
          <Button main autofocus icon={refused ? <RefreshCw /> : playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />} onPress={refused ? control.again : control.toggle}>
            {refused ? "Try again" : playing ? "Pause" : "Play"}
          </Button>
        )}
        {embed && canSeek && !refused && (
          <Button icon={<RotateCw />} onPress={() => control.seek(10)}>
            10 s
          </Button>
        )}
        {embed && time != null && (
          <span className="bp-online-time">
            {clock(time)}
            {duration ? ` / ${clock(duration)}` : ""}
          </span>
        )}
        <Button icon={<ExternalLink />} autofocus={!embed} onPress={() => void api.onlineOpen(id).catch((reason) => setError(errorText(reason)))}>
          Open on {source.service}
        </Button>
      </div>
      {refused && <p className="bp-note bp-online-note">{refusal(source.service)}</p>}
      {error && <p className="bp-note error">{error}</p>}
    </Page>
  );
}
