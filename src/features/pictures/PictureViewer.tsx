import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { WallpaperAdjustDialog } from "../../components/WallpaperAdjust";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, ArrowLeftRight, ArrowUpDown, ChevronLeft, ChevronRight, Copy, Expand, FileText, Info, LoaderCircle, Move, Pause, Play, RotateCcw, RotateCw, Scan, Shrink, Wallpaper, ZoomIn, ZoomOut } from "lucide-react";
import { copyFiles } from "../../lib/copyFiles";
import { Marquee } from "../../components/Marquee";
import { api, errorText, pictureUrl, type ItemDetail, type PictureView, type QueryParams } from "../../lib/api";
import { useItem } from "../../lib/queries";
import { photoContext } from "../../lib/routes";
import { SLIDESHOW_SECONDS, usePreferences } from "../../lib/preferences";
import { WindowButtons } from "../../components/TitleBar";
import { isTyping } from "../../lib/shortcuts";
import { usePad } from "../../lib/gamepad";
import { BpClock, PlayerHints, usePlayerController, usePlayerHints } from "../bigpicture/consoleControls";
import { useAutoHide, useFullscreen } from "../reader/chrome";
import { bigPictureActive } from "../../lib/bigpicture";

/** The most a photo is enlarged: eight times its actual size (D-194). */
const MAX_ZOOM = 8;
const NO_VIEW: PictureView = { rotate: 0, flipH: false, flipV: false };

/** The photos the viewer steps through: the library view it was opened from, else the photo's album or category. */
function useNeighbors(item: ItemDetail | undefined) {
  const params = useMemo<Omit<QueryParams, "offset" | "limit"> | null>(() => {
    if (!item) return null;
    // In several albums (D-185), the first steps through.
    const album = item.collections[0]?.id ?? null;
    return { category: item.category, collection: album, sort: "takenDesc" };
  }, [item]);
  return useQuery({
    queryKey: ["picture-neighbors", item?.id ?? 0, photoContext.params, params],
    enabled: !!item && !!params,
    staleTime: 60_000,
    queryFn: async () => {
      if (photoContext.params) {
        const fromView = await api.queryIds({ ...photoContext.params, handler: "image" });
        if (item && fromView.includes(item.id)) return fromView;
      }
      return api.queryIds({ ...params!, handler: "image" });
    },
  });
}

function viewOf(item: ItemDetail | undefined): PictureView {
  const view = (item?.metadata?.view ?? null) as Partial<PictureView> | null;
  if (!view) return NO_VIEW;
  const rotate = [0, 90, 180, 270].includes(Number(view.rotate)) ? (Number(view.rotate) as PictureView["rotate"]) : 0;
  return { rotate, flipH: !!view.flipH, flipV: !!view.flipV };
}

/** `/view/$id`: one photo, full window, with the album or gallery around it (D-033). */
export function PictureViewerPage() {
  const { id } = useParams({ from: "/view/$id" });
  const itemId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const item = useItem(itemId);
  const neighbors = useNeighbors(item.data);
  const { preferences, update } = usePreferences();
  const { shown, poke, hide, barProps } = useAutoHide();
  const [fullscreen, toggleFullscreen] = useFullscreen();
  const bigPicture = bigPictureActive();
  const [info, setInfo] = useState(false);
  const infoRef = useRef(false);
  infoRef.current = info;
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adjustingWallpaper, setAdjustingWallpaper] = useState(false);
  // How big the photo is drawn, against its actual size (1 = one of its pixels per screen pixel,
  // D-194); none means the default: whole in the window when it's bigger, at its actual size when
  // it's smaller (never stretched), as Windows' viewer opens a photo.
  const [zoomed, setZoomed] = useState<number | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [loaded, setLoaded] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const ids = neighbors.data ?? [];
  const index = ids.indexOf(itemId);
  const prevId = index > 0 ? ids[index - 1] : null;
  const nextId = index >= 0 && index < ids.length - 1 ? ids[index + 1] : null;
  const view = viewOf(item.data);
  const album = item.data?.collections[0] ?? null;

  const close = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: "/" });
  }, [navigate]);
  // Stepping replaces this photo in history, so closing goes back to where viewing began.
  const go = useCallback(
    (target: number | null) => {
      if (target == null) return;
      void navigate({ to: "/view/$id", params: { id: String(target) }, replace: true });
    },
    [navigate],
  );
  const first = ids[0] ?? null;

  // A new photo starts as it opens (whole, or at its actual size) and centered.
  useEffect(() => {
    setZoomed(null);
    setNatural(null);
    setPan({ x: 0, y: 0 });
    setFailed(false);
  }, [itemId]);
  // The room the photo has, kept as the window changes.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Its size on screen at 100%: its pixels as the screen's (a 4K screen at 150% shows a 3840-pixel
  // photo 2560 points wide).
  const dpr = window.devicePixelRatio || 1;
  const base = natural ? { w: natural.w / dpr, h: natural.h / dpr } : null;
  // Turned a quarter, its width and height swap places in the window.
  const quarter = view.rotate % 180 !== 0;
  const fit = base && room.w > 0 && room.h > 0 ? Math.min(room.w / (quarter ? base.h : base.w), room.h / (quarter ? base.w : base.h)) : 1;
  const best = Math.min(fit, 1);
  const zoom = zoomed ?? best;
  // Bigger than the window: it can be dragged around.
  const panning = zoom > fit + 0.001;
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Slideshow: the next photo after the chosen time, from the start again after the last; it waits
  // for each photo to load, and stops when anything is touched.
  useEffect(() => {
    if (!playing || loaded !== itemId) return;
    const timer = window.setTimeout(() => go(nextId ?? (ids.length > 1 ? first : null)), preferences.slideshowSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [playing, loaded, itemId, nextId, first, ids.length, go, preferences.slideshowSeconds]);

  // `next` is a zoom level (against the actual size), or a function of the current one (so quick
  // presses add up). Never smaller than the default; at or under the window's size it's centered.
  const zoomTo = useCallback(
    (next: number | ((current: number) => number), around?: { x: number; y: number }) => {
      setZoomed((stored) => {
        const current = stored ?? best;
        const target = typeof next === "function" ? next(current) : next;
        const clamped = Math.min(Math.max(MAX_ZOOM, fit), Math.max(best, target));
        if (clamped <= fit + 0.001) setPan({ x: 0, y: 0 });
        else if (around && stage.current) {
          // Keep the point under the pointer where it is.
          const rect = stage.current.getBoundingClientRect();
          const cx = around.x - rect.left - rect.width / 2;
          const cy = around.y - rect.top - rect.height / 2;
          setPan((p) => ({ x: cx - ((cx - p.x) * clamped) / current, y: cy - ((cy - p.y) * clamped) / current }));
        }
        return Math.abs(clamped - best) < 0.001 ? null : clamped;
      });
    },
    [best, fit],
  );
  // Zoom to fit: the whole photo, as big as the window allows. Actual size: one to one.
  const zoomToFit = () => zoomTo(fit);
  const actualSize = (around?: { x: number; y: number }) => zoomTo(1, around);
  // A double-click (or A) goes between the two, as in Windows' viewer.
  const toggleZoom = (around?: { x: number; y: number }) => (Math.abs(zoom - 1) < 0.001 ? zoomTo(fit > 1 ? fit : best) : actualSize(around));

  const setView = async (next: PictureView) => {
    if (!item.data) return;
    try {
      await api.pictureSetView(item.data.id, next);
      await queryClient.invalidateQueries({ queryKey: ["item", item.data.id] });
      void queryClient.invalidateQueries({ queryKey: ["library"] });
    } catch (reason) {
      setNotice(errorText(reason));
    }
  };
  const turn = (by: 90 | -90) => {
    setZoomed(null);
    setPan({ x: 0, y: 0 });
    void setView({ ...view, rotate: (((view.rotate + by) % 360) + 360) % 360 as PictureView["rotate"] });
  };
  const flip = (axis: "flipH" | "flipV") => void setView({ ...view, [axis]: !view[axis] });

  const useAsWallpaper = () => {
    if (!item.data) return;
    const on = preferences.homeWallpaper === item.data.id;
    update({ homeWallpaper: on ? null : item.data.id });
    setNotice(on ? "Digitify's background removed" : "Set as Digitify's background");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event) || adjustingWallpaper) return;
      poke();
      const keys: Record<string, () => void> = {
        Escape: () => (infoRef.current ? setInfo(false) : close()),
        ArrowLeft: () => go(prevId),
        ArrowRight: () => go(nextId),
        Home: () => go(first),
        End: () => go(ids.at(-1) ?? null),
        " ": () => setPlaying((p) => !p),
        "+": () => zoomTo((z) => z * 1.25),
        "=": () => zoomTo((z) => z * 1.25),
        "-": () => zoomTo((z) => z / 1.25),
        "0": zoomToFit,
        "1": () => actualSize(),
        i: () => setInfo((v) => !v),
        r: () => turn(event.shiftKey ? -90 : 90),
        f: () => void toggleFullscreen(),
      };
      const action = keys[event.key];
      if (!action) return;
      event.preventDefault();
      if (event.key !== " ") setPlaying(false);
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // A controller (Big Picture, D-025): left and right step, A zooms, X runs the slideshow, Y shows
  // the info, LB/RB zoom out and in, B closes. In Big Picture's selection mode A brings the
  // controls instead, to move through like a console (D-071), and the rest stays the same.
  const consoleMode = bigPicture && preferences.bigPicture.navigation === "focus";
  const root = useRef<HTMLDivElement>(null);
  const driving = usePlayerController(
    root,
    {
      left: () => { setPlaying(false); go(prevId); },
      right: () => { setPlaying(false); go(nextId); },
      lb: () => zoomTo((z) => z / 1.25),
      rb: () => zoomTo((z) => z * 1.25),
      x: () => setPlaying((p) => !p),
      y: () => setInfo((v) => !v),
      back: () => (infoRef.current ? setInfo(false) : close()),
    },
    { poke, hide },
    info,
  );
  const hints = usePlayerHints(driving, [
    { of: ["left", "right"], label: "Photos", keys: ["ArrowLeft", "ArrowRight"] },
    { of: ["x"], label: "Slideshow", keys: ["Space"] },
    { of: ["lb", "rb"], label: "Zoom", keys: ["-", "+"] },
    { of: ["y"], label: "Info", keys: ["I"] },
  ]);
  usePad((action) => {
    poke();
    if (action !== "x") setPlaying(false);
    switch (action) {
      case "left":
        go(prevId);
        return true;
      case "right":
        go(nextId);
        return true;
      case "accept":
        toggleZoom();
        return true;
      case "lb":
        zoomTo((z) => z / 1.25);
        return true;
      case "rb":
        zoomTo((z) => z * 1.25);
        return true;
      case "x":
        setPlaying((p) => !p);
        return true;
      case "y":
        setInfo((v) => !v);
        return true;
      case "back":
        if (info) setInfo(false);
        else close();
        return true;
      default:
        return;
    }
  }, !consoleMode);

  const onWheel = (event: ReactWheelEvent) => {
    poke();
    // The wheel zooms; with the photo whole it steps through the photos instead when scrolled sideways.
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && !panning) {
      if (Math.abs(event.deltaX) > 30) go(event.deltaX > 0 ? nextId : prevId);
      return;
    }
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    zoomTo((z) => z * factor, { x: event.clientX, y: event.clientY });
  };
  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, moved: false };
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    poke();
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true;
    if (panning) setPan({ x: d.panX + dx, y: d.panY + dy });
  };
  const onPointerUp = (event: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || panning) return;
    // With the photo whole, a sideways swipe steps to the next or previous one.
    const dx = event.clientX - d.x;
    if (d.moved && Math.abs(dx) > 80) go(dx < 0 ? nextId : prevId);
  };

  if (item.error) {
    return (
      <div className="reader picture-viewer">
        <div className="pv-message">
          <p>{errorText(item.error)}</p>
          <button type="button" className="btn" onClick={close}>Back</button>
        </div>
      </div>
    );
  }
  const data = item.data;
  const transform = `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${view.rotate}deg) scaleX(${view.flipH ? -1 : 1}) scaleY(${view.flipV ? -1 : 1})`;
  const position = index >= 0 && ids.length > 0 ? `${index + 1} of ${ids.length}` : "";
  const meta = (data?.metadata ?? {}) as Record<string, unknown>;
  const showBars = shown || driving || info || !data;

  // In a window the bars are docked, the photo between them; full screen they float over it and
  // hide when the pointer rests (D-288).
  const docked = !fullscreen && !bigPicture;
  const barsHidden = !docked && !showBars;
  const maxZoom = Math.max(MAX_ZOOM, fit);
  // The zoom slider runs evenly from the default to the most (a step there is the same feel everywhere).
  const sliderAt = maxZoom > best ? Math.round((Math.log(zoom / best) / Math.log(maxZoom / best)) * 1000) : 0;
  const facts = data ? pictureFacts(data, meta, natural) : [];

  return (
    <div ref={root} className={`reader picture-viewer${docked ? " docked" : ""}${showBars ? "" : " calm"}${info && data ? " with-info" : ""}`} onMouseMove={poke}>
      <div
        ref={stage}
        className={`pv-stage${panning ? " zoomed" : ""}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={(event) => toggleZoom({ x: event.clientX, y: event.clientY })}
      >
        {data && !failed && (
          <img
            key={`${data.id}:${data.updatedAt}`}
            className={`pv-image${loaded === data.id ? " shown" : ""}`}
            src={pictureUrl(data.id)}
            alt={data.title}
            draggable={false}
            // Drawn at its actual size, then scaled: so 100% is one to one, and a big photo fits.
            style={{ transform, ...(base ? { width: base.w, height: base.h } : {}) }}
            onLoad={(event) => {
              setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight });
              setLoaded(data.id);
            }}
            onError={() => setFailed(true)}
          />
        )}
        {data && failed && <div className="pv-message"><p>This photo can't be shown. Its file may have moved.</p></div>}
        {(!data || (loaded !== data.id && !failed)) && <LoaderCircle className="pv-spinner spin" size={34} />}
      </div>

      {prevId != null && (
        <button type="button" className={`pv-side left${showBars ? "" : " hidden"}`} aria-label="Previous photo" onClick={() => { setPlaying(false); go(prevId); }}>
          <ChevronLeft size={30} strokeWidth={2.4} />
        </button>
      )}
      {nextId != null && (
        <button type="button" className={`pv-side right${showBars ? "" : " hidden"}`} aria-label="Next photo" onClick={() => { setPlaying(false); go(nextId); }}>
          <ChevronRight size={30} strokeWidth={2.4} />
        </button>
      )}

      {/* As Windows' Photos (D-288): what can be done to the photo on the left, its name in the
          middle, the window's buttons on the right. */}
      <header className={`reader-bar top${barsHidden ? " hidden" : ""}`} data-tauri-drag-region {...barProps}>
        <div className="reader-bar-side" data-tauri-drag-region>
          <button type="button" className="round-btn" aria-label="Close the viewer" title="Close (Esc)" onClick={close}>
            <ArrowLeft size={18} strokeWidth={2.6} />
          </button>
          <button type="button" className={`round-btn${info ? " active" : ""}`} aria-label="Photo info" aria-pressed={info} title="Info (I)" onClick={() => setInfo((v) => !v)}>
            <Info size={17} />
          </button>
          {data && (
            <button type="button" className="round-btn" aria-label="Details" title="Details" onClick={() => void navigate({ to: "/item/$id", params: { id: String(data.id) } })}>
              <FileText size={17} />
            </button>
          )}
          {/* Copy (D-221) from the viewer too (D-375): its file, to paste in a chat or a folder. */}
          {data && (
            <button type="button" className="round-btn" aria-label="Copy" title="Copy its file, to paste in a chat or a folder" onClick={() => void copyFiles([data.id])}>
              <Copy size={17} />
            </button>
          )}
        </div>
        <div className="reader-title" data-tauri-drag-region>
          <Marquee className="reader-name" text={data?.title ?? ""} />
          <Marquee className="reader-sub" text={[album?.name, position].filter(Boolean).join(" · ")} />
        </div>
        <div className="reader-bar-side end" data-tauri-drag-region>
          {bigPicture && <BpClock />}
          {!fullscreen && !bigPicture && <WindowButtons back={{ run: close, what: "the viewer" }} />}
        </div>
      </header>

      {/* What the photo is and the slideshow on the left, turning, mirroring and the background in the middle (D-313, as the video player's), the view on the right. */}
      <footer className={`reader-bar bottom pv-bar${barsHidden ? " hidden" : ""}`} {...barProps}>
        <div className="reader-bar-side">
          <button type="button" data-bp-autofocus className={`round-btn${playing ? " active" : ""}`} aria-label={playing ? "Stop the slideshow" : "Start a slideshow"} title="Slideshow (Space)" disabled={ids.length < 2} onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <select
            className="pv-speed"
            aria-label="Seconds per photo"
            title="Seconds per photo"
            value={preferences.slideshowSeconds}
            onChange={(event) => update({ slideshowSeconds: Number(event.target.value) })}
          >
            {SLIDESHOW_SECONDS.map((s) => (
              <option key={s} value={s}>{s} s</option>
            ))}
          </select>
          {facts.length > 0 && <span className="pv-divider" />}
          {facts.map((fact) => (
            <span key={fact} className="pv-fact">
              {fact}
            </span>
          ))}
        </div>
        <div className="reader-bar-middle">
          <button type="button" className="round-btn" aria-label="Turn left" title="Turn left (Shift+R)" disabled={!data} onClick={() => turn(-90)}>
            <RotateCcw size={17} />
          </button>
          <button type="button" className="round-btn" aria-label="Turn right" title="Turn right (R)" disabled={!data} onClick={() => turn(90)}>
            <RotateCw size={17} />
          </button>
          <button type="button" className={`round-btn${view.flipH ? " active" : ""}`} aria-label="Mirror left to right" title="Mirror left to right" aria-pressed={view.flipH} disabled={!data} onClick={() => flip("flipH")}>
            <ArrowLeftRight size={17} />
          </button>
          <button type="button" className={`round-btn${view.flipV ? " active" : ""}`} aria-label="Mirror top to bottom" title="Mirror top to bottom" aria-pressed={view.flipV} disabled={!data} onClick={() => flip("flipV")}>
            <ArrowUpDown size={17} />
          </button>
          <span className="pv-divider" />
          <button
            type="button"
            className={`round-btn${data && preferences.homeWallpaper === data.id ? " active" : ""}`}
            aria-label="Use as Digitify's background"
            aria-pressed={!!data && preferences.homeWallpaper === data.id}
            title={data && preferences.homeWallpaper === data.id ? "Stop using as Digitify's background" : "Use as Digitify's background"}
            disabled={!data}
            onClick={useAsWallpaper}
          >
            <Wallpaper size={17} />
          </button>
          {data && preferences.homeWallpaper === data.id && (
            <button type="button" className="round-btn" aria-label="Adjust background" title="Adjust background" onClick={() => setAdjustingWallpaper(true)}>
              <Move size={17} />
            </button>
          )}
        </div>
        <div className="reader-bar-side end">
          {/* As Windows' viewer (D-194): the whole photo in the window, or one to one. */}
          <button type="button" className={`round-btn${Math.abs(zoom - fit) < 0.001 ? " active" : ""}`} aria-label="Zoom to fit" title="Zoom to fit (0)" disabled={!base} onClick={zoomToFit}>
            <Scan size={17} />
          </button>
          <button type="button" className={`round-btn pv-actual${Math.abs(zoom - 1) < 0.001 ? " active" : ""}`} aria-label="Actual size" title="Actual size (1)" disabled={!base} onClick={() => actualSize()}>
            1:1
          </button>
          <span className="pv-divider" />
          <button type="button" className="round-btn" aria-label="Zoom out" title="Zoom out (-)" disabled={zoom <= best + 0.001} onClick={() => zoomTo(zoom / 1.25)}>
            <ZoomOut size={17} />
          </button>
          <input
            type="range"
            className="pv-zoom-slider"
            aria-label="Zoom"
            aria-valuetext={`${Math.round(zoom * 100)}%`}
            min={0}
            max={1000}
            value={sliderAt}
            disabled={!base || maxZoom <= best}
            style={{ "--fill": `${sliderAt / 10}%` } as CSSProperties}
            onChange={(event) => zoomTo(best * Math.pow(maxZoom / best, Number(event.target.value) / 1000))}
          />
          <button type="button" className="round-btn" aria-label="Zoom in" title="Zoom in (+)" disabled={zoom >= maxZoom - 0.001} onClick={() => zoomTo(zoom * 1.25)}>
            <ZoomIn size={17} />
          </button>
          <span className="reader-zoom-value" title="Against its actual size">
            {Math.round(zoom * 100)}%
          </span>
          {!bigPicture && (
            <>
              <span className="pv-divider" />
              <button type="button" className="round-btn" aria-label={fullscreen ? "Leave full screen" : "Full screen"} title="Full screen (F)" onClick={() => void toggleFullscreen()}>
                {fullscreen ? <Shrink size={17} /> : <Expand size={17} />}
              </button>
            </>
          )}
        </div>
      </footer>

      {adjustingWallpaper && <WallpaperAdjustDialog onClose={() => setAdjustingWallpaper(false)} />}
      <PlayerHints shown={showBars} hints={hints} />
      {info && data && <InfoPanel item={data} meta={meta} />}
      {notice && <div className="pv-notice" role="status">{notice}</div>}
    </div>
  );
}

function InfoPanel({ item, meta }: { item: ItemDetail; meta: Record<string, unknown> }) {
  const file = item.versions.find((v) => v.kind === "digital")?.files[0];
  const width = Number(meta.width) || null;
  const height = Number(meta.height) || null;
  const taken = typeof meta.taken === "string" ? new Date(meta.taken) : null;
  const fileDate = typeof meta.fileDate === "number" ? new Date(meta.fileDate * 1000) : null;
  const location = meta.location as { lat?: number; lon?: number } | undefined;
  const rows: [string, string | null][] = [
    ["Taken", taken && !Number.isNaN(taken.getTime()) ? taken.toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" }) : null],
    ["File date", !taken && fileDate ? fileDate.toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" }) : null],
    ["Camera", typeof meta.camera === "string" ? meta.camera : null],
    ["Lens", typeof meta.lens === "string" ? meta.lens : null],
    ["Exposure", typeof meta.exposure === "string" ? meta.exposure : null],
    ["Size", width && height ? `${width} × ${height} (${((width * height) / 1e6).toFixed(1)} MP)` : null],
    ["File", file ? `${file.path.split(/[\\/]/).pop()}${file.size ? ` · ${formatBytes(file.size)}` : ""}` : null],
    ["Location", location?.lat != null && location.lon != null ? `${location.lat.toFixed(5)}, ${location.lon.toFixed(5)}` : null],
    [item.collections.length > 1 ? "Albums" : "Album", item.collections.map((c) => c.name).join(", ") || null],
    ["Added", new Date(item.addedAt).toLocaleDateString(undefined, { dateStyle: "medium" })],
  ];
  return (
    <aside className="pv-info" aria-label="Photo info">
      <h2>{item.title}</h2>
      <dl>
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {file && <p className="pv-path" title={file.path}>{file.path}</p>}
    </aside>
  );
}

/** The photo in a few words, as Windows' Photos shows them along the bottom (D-288): its kind, its
 *  size in pixels and on disk. */
function pictureFacts(item: ItemDetail, meta: Record<string, unknown>, natural: { w: number; h: number } | null): string[] {
  const file = item.versions.find((v) => v.kind === "digital")?.files[0];
  const kind = file?.path.match(/\.([a-z0-9]+)$/i)?.[1]?.toUpperCase().replace("JPEG", "JPG") ?? null;
  const width = Number(meta.width) || natural?.w || null;
  const height = Number(meta.height) || natural?.h || null;
  return [kind, width && height ? `${width} × ${height}` : null, file?.size ? formatBytes(file.size) : null].filter((fact): fact is string => !!fact);
}

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
