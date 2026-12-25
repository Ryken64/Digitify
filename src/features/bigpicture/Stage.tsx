import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { artworkUrl } from "../../lib/api";
import { framedStyle } from "../../components/common";
import type { BlocksSpec } from "./gl/blocks";
import { words, wordsWidth } from "./gl/glyphs";
import { stage, type Anchor, type Body, type PaneSpec } from "./gl/stage";
import type { Print } from "./gl/textures";
import type { ThingSpec } from "./gl/things";
import type { VisualSpec } from "./gl/visual";

/** Big Picture's stage on the page (D-390): the picture behind everything, and the places on the page that have a body in it. */

/** This computer can't draw the stage (no WebGL2): everything is shown flat, on the page itself. */
export const useFlat = () => useSyncExternalStore((watcher) => stage.onChange(watcher), () => !stage.ok);

export function StageHost({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => stage.attach(ref.current!), []);
  return (
    <div className="bp-stage-host" ref={ref}>
      {children}
    </div>
  );
}

/** Gives a place on the page its body, for as long as it's there. */
function useBody(body: Body) {
  const ref = useRef<HTMLSpanElement>(null);
  const anchor = useRef<Anchor | null>(null);
  const latest = useRef(body);
  latest.current = body;
  useLayoutEffect(() => {
    const added = stage.add(ref.current!, latest.current);
    anchor.current = added;
    return () => {
      anchor.current = null;
      added.remove();
    };
  }, []);
  useLayoutEffect(() => {
    if (anchor.current && anchor.current.body !== body) anchor.current.update(body);
  });
  return ref;
}

/** A thing of the library, in three dimensions: it fills the place it's given. Its marks, a favorite's heart and what's finished, are on its corner, which the stage keeps them at as it moves. */
export function Thing({ spec, clip, className, style, favorite, completed }: { spec: ThingSpec; clip?: () => Promise<string | null>; className?: string; style?: CSSProperties; favorite?: boolean; completed?: boolean }) {
  const ref = useBody({ thing: spec, clip });
  const flat = useFlat();
  return (
    <span className={className ? `bp-thing ${className}` : "bp-thing"} ref={ref} style={style} data-thing={spec.id} aria-hidden>
      {flat && <FlatCover spec={spec} />}
      {(favorite || completed) && (
        <span className="bp-marks">
          {completed && (
            <span>
              <i className="bp-mark check" />
            </span>
          )}
          {favorite && (
            <span>
              <i className="bp-mark heart" />
            </span>
          )}
        </span>
      )}
    </span>
  );
}

/** Without a graphics card that can: the cover, as it is; of what holds several, a few side by side. */
function FlatCover({ spec }: { spec: ThingSpec }) {
  const held = spec.things?.map((thing) => thing.print) ?? spec.prints ?? [];
  if (spec.things || held.length > 1)
    return (
      <span className="bp-flat-cover several" style={{ ["--ratio" as string]: spec.aspect, background: spec.color ?? undefined }}>
        {held.slice(0, 3).map((print, i) => (
          <FlatPrint key={i} print={print} />
        ))}
      </span>
    );
  return (
    <span className="bp-flat-cover" style={{ ["--ratio" as string]: spec.aspect }}>
      <FlatPrint print={spec.print} big={spec.big} color={spec.color} />
    </span>
  );
}

function FlatPrint({ print, big, color }: { print: Print; big?: boolean; color?: string | null }) {
  const src = print.url ?? (print.key ? artworkUrl(print.key, big ? "cover" : "thumb") : null);
  const [failed, setFailed] = useState<string | null>(null);
  // Whole, when it's of another shape than its place (D-398).
  const [whole, setWhole] = useState(!!print.box);
  const measure = ({ currentTarget: img }: { currentTarget: HTMLImageElement }) => print.whole && !print.view && setWhole(Math.abs(img.naturalWidth / img.naturalHeight / (img.clientWidth / img.clientHeight) - 1) > 0.06);
  if (src && failed !== src) return <img src={src} alt="" draggable={false} style={whole ? { objectFit: "contain" } : print.view ? framedStyle(print.view) : undefined} onLoad={measure} onError={() => setFailed(src)} />;
  return (
    <span className="bp-flat-title" style={{ background: print.color ?? color ?? undefined }}>
      {print.title}
    </span>
  );
}

/** Without it, what's made of little cubes: their fronts, just where they'd be. */
export function FlatBlocks({ spec }: { spec: Pick<BlocksSpec, "cells" | "across" | "down" | "color" | "size"> }) {
  return (
    <svg className="bp-flat-blocks" viewBox={`${-spec.across / 2} ${-spec.down / 2} ${spec.across} ${spec.down}`} aria-hidden>
      {spec.cells.map((cell, i) => {
        const half = cell.size ?? spec.size ?? 0.46;
        const color = cell.color ?? spec.color ?? "var(--bright, #9db4ff)";
        return <rect key={i} x={cell.x - half} y={-cell.y - half} width={half * 2} height={half * 2} rx={half * 0.25} fill={cell.shade != null && cell.shade < 1 ? `color-mix(in srgb, ${color} ${Math.round(cell.shade * 100)}%, #0a0c16)` : color} />;
      })}
    </svg>
  );
}

/** The glass under what it's in, as big as that is. */
export function Pane(spec: PaneSpec) {
  const ref = useBody({ pane: spec });
  const flat = useFlat();
  return <span className={`bp-pane${spec.on ? " on" : ""}${spec.solid ? " solid" : ""}`} ref={ref} data-radius={spec.radius} style={flat ? { ["--full" as string]: spec.full, ["--round" as string]: typeof spec.radius === "number" ? spec.radius : undefined, ["--glass" as string]: spec.color } : undefined} aria-hidden />;
}

/** Something made of little cubes in the room, as big as its place: bars, a calendar. `label` says it to who can't see it. */
export function Blocks({ spec, label, className, style }: { spec: BlocksSpec; label?: string; className?: string; style?: CSSProperties }) {
  const ref = useBody({ blocks: spec });
  const flat = useFlat();
  return (
    <span className={className ? `bp-blocks ${className}` : "bp-blocks"} ref={ref} style={style} role={label ? "img" : undefined} aria-label={label}>
      {flat && <FlatBlocks spec={spec} />}
    </span>
  );
}

/** A figure in little cubes, `height` units tall: "159", "12:30". */
export function Figure({ text, height, color, glow, className }: { text: string; height: number; color?: string; glow?: number; className?: string }) {
  const across = wordsWidth(text);
  const cells = useMemo(() => words(text), [text]);
  const ref = useBody({ blocks: { id: text, cells, across, down: 7, color, glow, tilt: 0.08 } });
  const flat = useFlat();
  return (
    <span className={className ? `bp-figure ${className}` : "bp-figure"} ref={ref} style={{ height: `calc(${height} * var(--u))`, width: flat ? undefined : `calc(${((height / 7) * across).toFixed(1)} * var(--u))`, fontSize: `calc(${height * 1.2} * var(--u))` }}>
      <span className={flat ? undefined : "sr-only"}>{text}</span>
    </span>
  );
}

/** The music's effects in the room, around its place. */
export function Effects({ spec }: { spec: VisualSpec }) {
  const ref = useBody({ visual: spec });
  return <span className={`bp-effects ${spec.style}`} ref={ref} aria-hidden />;
}

/** The covers the little cubes wear, of what's in the library. */
export function useWorn(keys: string[]) {
  const id = keys.slice(0, 64).join(",");
  useEffect(() => stage.wear(id ? id.split(",") : []), [id]);
}
