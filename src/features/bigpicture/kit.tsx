import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { createStore, useStore } from "../../lib/store";
import { focusFirst, moveFocus, type Reveal } from "../../lib/bigpicture";
import { buttonFor, controllerKind, onControllerChange, padFamily, usePad, useSticks, type PadAction } from "../../lib/gamepad";
import { useInput } from "../../lib/input";
import { KeyGlyph, MouseGlyph, PadGlyph, StickGlyph } from "../../components/InputGlyph";
import { KEY_OF } from "./keys";
import { usePreferences } from "../../lib/preferences";
import { stage, type Passage } from "./gl/stage";
import type { Section } from "./gl/sections";
import { reachOf, type ThingSpec } from "./gl/things";
import { remember, useHere } from "./left";
import { Marquee } from "../../components/Marquee";
import { Pane, Thing } from "./Stage";
import { bpSound, quietly } from "./sounds";
import { wall, type Span } from "./wall";
import type { BigPictureSearch } from "./BigPicture";

/** What Big Picture's screens are put together from (D-390): its own buttons, tabs, things and rows, nothing of the regular app's. */

/** The selection is brought into view by the stage, so the page and what's drawn move as one. */
export const STAGE: Reveal = {
  show: (element) => stage.bring(element),
  scroll: (scroller, by) => void stage.scroll(scroller, by),
};

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Where a screen of Big Picture's was opened from: the cube, or another screen. B goes back there. */
    from?: "cube" | "screen";
  }
}

/** Which controller there is, and whose buttons are drawn: the one used last, or the one chosen in Options › Controller (D-183). */
export function useController() {
  const [kind, setKind] = useState(controllerKind);
  const { preferences } = usePreferences();
  useEffect(() => onControllerChange(() => setKind(controllerKind())), []);
  return { kind, settings: preferences.controller, family: padFamily(preferences.controller) };
}

/** Goes to another of Big Picture's screens, everything passing the way it should: into the cube's side, deeper, to the next tab. */
export function useGo() {
  const navigate = useNavigate();
  return useCallback(
    (search: BigPictureSearch, how: Passage = "deeper", replace = false) => {
      stage.pass(how);
      // In place of the one shown (another tab of it), it's still come to from the same.
      void navigate({ to: "/bp", search, replace, state: (was) => (replace ? was : { from: how === "cube" ? "cube" : "screen" }) });
    },
    [navigate],
  );
}
/** Where the screen shown was opened from, if it was from Big Picture. */
export const useCameFrom = () => useRouterState({ select: (state) => state.location.state.from });

const place = createStore<{ section: Section; own: string | null }>({ section: "home", own: null });
/** The section a screen is in: its light over the room and its words, or a light of its own (a cover's, a profile's). */
export function useSection(section: Section, own: string | null = null) {
  useLayoutEffect(() => {
    stage.enter(section, own);
    const now = place.get();
    if (now.section !== section || now.own !== own) place.set({ section, own });
  }, [section, own]);
}
/** What the screen shown says of itself with `useSection`. */
export const usePlace = () => useStore(place);
/** The same, as part of a screen. */
export function Room({ section, own }: { section: Section; own?: string | null }) {
  useSection(section, own);
  return null;
}

// ------------------------------------------------------------------ what's said of what's chosen

/** What the panel at the bottom says about something: only plain facts, so it's compared at once. */
export interface Info {
  title: string;
  facts?: (string | null | undefined | false)[];
  note?: string | null;
  /** 0 to 1, how far along. */
  progress?: number | null;
  favorite?: boolean;
  completed?: string | null;
  rating?: number | null;
  /** The one figure worth reading from the sofa: its value, and what it is. */
  figure?: [string, string] | null;
}

const said = new WeakMap<Element, Info>();
const shown = createStore<{ id: string; info: Info | null }>({ id: "", info: null });
let current: Element | null = null;

const publish = () => {
  const info = current ? (said.get(current) ?? null) : null;
  const id = JSON.stringify(info);
  if (id !== shown.get().id) shown.set({ id, info });
};

/** Something is chosen: the panel says what it is. */
export function tell(element: Element | null) {
  const next = element && said.has(element) ? element : null;
  if (next === current) return;
  current = next;
  publish();
}
export const useTold = () => useStore(shown).info;

/** For what isn't made here: a ref that says what the panel should. */
export const tellOf = (info: Info) => (element: Element | null) => describe(element, info);

function describe(element: Element | null, info: Info | undefined) {
  if (!element) return;
  if (info) said.set(element, info);
  else said.delete(element);
  if (element === current) window.queueMicrotask(publish);
}

// ------------------------------------------------------------------ things to choose

export interface ThingTileProps {
  spec: ThingSpec;
  info?: Info;
  /** Its size: its height, and its width by its shape (or given), in the page's units. */
  height: number;
  width?: number;
  onOpen: () => void;
  item?: number;
  game?: number;
  favorite?: boolean;
  completed?: boolean;
  progress?: number | null;
  autofocus?: boolean;
  /** Its name under it; what doesn't fit slides by while it's chosen. `bare` leaves it to the panel at the bottom. */
  name: string;
  bare?: boolean;
  detail?: string;
  clip?: () => Promise<string | null>;
  children?: ReactNode;
}

const units = (n: number) => `calc(${n} * var(--u))`;
/** What a disc out of its case keeps clear beside it. */
const BESIDE = 13;

/** A line of a list: what it is, more about it, and how much at its end. Without `onOpen` it's only read. */
export function Line({ before, title, sub, end, onOpen, autofocus, label }: { before?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; onOpen?: () => void; autofocus?: boolean; label?: string }) {
  return (
    <button type="button" className="bp-line" data-bp-focus data-bp-view={onOpen ? undefined : true} data-bp-quiet={onOpen ? undefined : true} data-bp-autofocus={autofocus || undefined} aria-label={label} onClick={onOpen}>
      <Pane radius={18} full={0.05} thick={10} alpha={onOpen ? 0.8 : 0.35} />
      {before && <span className="bp-line-before">{before}</span>}
      <span className="bp-line-words">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
      {end && <span className="bp-line-end">{end}</span>}
    </button>
  );
}

/** A thing of the library that can be chosen: a real button, its body on the stage. */
export function ThingTile({ spec, info, height, width, onOpen, item, game, favorite, completed, progress, autofocus, name, bare, detail, clip, children }: ThingTileProps) {
  const started = progress != null && progress > 0.01 && progress < 0.999;
  const wide = width ?? height * (spec.aspect ?? 1);
  const line = started && (
    <span className="bp-tile-line" aria-label={`${Math.round(progress * 100)}%`}>
      <i style={{ width: `${Math.round(progress * 100)}%` }} />
    </span>
  );
  return (
    <button
      type="button"
      className="bp-tile"
      ref={(element) => describe(element, info)}
      aria-label={info?.title ?? name}
      // A disc that comes out of its sleeve has its place beside it. What's said under it is clear of the frame
      // it gets, which goes further round a book with its cover open: `data-far`, for all of a row alike.
      style={{ width: units(wide), marginRight: reachOf(spec) ? units(height * (spec.aspect ?? 1) * reachOf(spec) + BESIDE) : undefined, ["--high" as string]: Math.round(height) }}
      data-far={spec.kind === "book" ? "cover" : reachOf(spec) ? "disc" : undefined}
      data-bp-focus
      data-bp-autofocus={autofocus || undefined}
      data-item={item}
      data-game={game}
      data-favorite={favorite || undefined}
      onClick={onOpen}
    >
      <Thing spec={spec} clip={clip} style={{ height: units(height) }} favorite={favorite} completed={completed} />
      {!bare && (
        <span className="bp-tile-name">
          <Marquee text={name} hover />
        </span>
      )}
      {detail && (
        <span className="bp-tile-detail">
          <Marquee text={detail} hover />
        </span>
      )}
      {line}
      {children}
    </button>
  );
}

/** What a screen shows, going up and down under what stays: the stage scrolls it. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const here = useHere();
  useLayoutEffect(() => {
    const element = box.current!;
    const since = performance.now();
    return () => {
      if (performance.now() - since > 150) remember(here, { down: element.scrollTop });
    };
  }, [here]);
  return (
    <div ref={box} className={className ? `bp-under ${className}` : "bp-under"} data-bp-scroll="y" data-bp-fade="70">
      {children}
    </div>
  );
}

/**
 * What goes sideways. The selection brings it along by itself; for the mouse and the cursor there's an arrow
 * each way while there's more, beside the row's name, where they cover nothing.
 */
export function Sideways({ children, className, fade = 70 }: { children: ReactNode; className?: string; fade?: number }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const look = useCallback(() => {
    const { scrollLeft, clientWidth, scrollWidth } = row.current!;
    const now = { left: scrollLeft > 4, right: scrollLeft + clientWidth < scrollWidth - 4 };
    setMore((was) => (was.left === now.left && was.right === now.right ? was : now));
  }, []);
  // What it holds may have changed.
  useLayoutEffect(look);
  useEffect(() => {
    const element = row.current!;
    element.addEventListener("scroll", look, { passive: true });
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", look);
      observer.disconnect();
    };
  }, [look]);
  const by = (way: 1 | -1) => {
    bpSound("tab", { up: way > 0 });
    stage.scroll(row.current!, way * row.current!.clientWidth * 0.75);
  };
  return (
    <>
      <div ref={row} className={className ? `bp-row-items ${className}` : "bp-row-items"} data-bp-scroll="x" data-bp-fade={fade} data-bp-ends>
        {children}
      </div>
      {(more.left || more.right) && (
        // Pressing one leaves the selection where it is.
        <span className="bp-row-arrows" onMouseDown={(event) => event.preventDefault()}>
          <button type="button" tabIndex={-1} aria-label="Scroll left" disabled={!more.left} onClick={() => by(-1)}>
            <ChevronLeft />
          </button>
          <button type="button" tabIndex={-1} aria-label="Scroll right" disabled={!more.right} onClick={() => by(1)}>
            <ChevronRight />
          </button>
        </span>
      )}
    </>
  );
}

/** A row of things that goes sideways, under its name. */
export function Row({ title, children, className }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className ? `bp-row ${className}` : "bp-row"}>
      {title && <h2 className="bp-row-title">{title}</h2>}
      <Sideways>{children}</Sideways>
    </section>
  );
}

/** What a thing takes of its row (`wall`): its own width by its height, and its disc's when that comes out. */
export function spanOf(spec: Pick<ThingSpec, "kind" | "big" | "aspect">, aspect = spec.aspect ?? 1): Span {
  const out = reachOf(spec);
  return out ? [aspect + (spec.aspect ?? 1) * out, BESIDE] : [aspect, 0];
}

/** How wide a page's wall is, in its units, by the window's size: known before it's drawn from the second time on. */
const rooms = new Map<string, number>();

/** A wall of things: every row as wide as the page, whatever their shapes, and near `height`; or `across` in each (D-412), no lower than it. */
export function Grid<T>({ of, span, height, gap = 38, starts, across, className = "", children }: { of: T[]; span: (one: T) => Span; height: number; gap?: number; starts?: (index: number) => boolean; across?: number; className?: string; children: (one: T, index: number, height: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const known = () => rooms.get(`${window.innerWidth}x${window.innerHeight} ${className}`) ?? 0;
  const [room, setRoom] = useState(known);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const wide = Math.floor(element.clientWidth / Math.min(window.innerHeight / 1080, window.innerWidth / 1600)) - 1;
      if (wide <= 0) return;
      rooms.set(`${window.innerWidth}x${window.innerHeight} ${className}`, wide);
      setRoom(wide);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [className]);
  const heights = room ? wall(of.map(span), room, gap, height, starts, across) : null;
  return (
    <div ref={box} className={className ? `bp-grid ${className}` : "bp-grid"} data-bp-ends style={{ columnGap: units(gap) }}>
      {of.map((one, index) => children(one, index, heights?.[index] ?? height))}
    </div>
  );
}

// ------------------------------------------------------------------ things to press

export interface ButtonProps {
  children?: ReactNode;
  icon?: ReactNode;
  onPress: () => void;
  /** The one the screen is about. */
  main?: boolean;
  on?: boolean;
  /** Says it's on or off to who can't see it. */
  toggle?: boolean;
  disabled?: boolean;
  autofocus?: boolean;
  label?: string;
  color?: string;
  className?: string;
  style?: CSSProperties;
  round?: boolean;
  info?: Info;
  /** It makes a sound of its own instead of the usual press. */
  ownSound?: boolean;
}

export function Button({ children, icon, onPress, main, on, toggle, disabled, autofocus, label, color, className, style, round, info, ownSound }: ButtonProps) {
  return (
    <button
      type="button"
      ref={(element) => describe(element, info)}
      // Being on isn't a class: written again as it changes, the selection's own would go with it.
      className={`bp-btn${main ? " main" : ""}${round ? " round" : ""}${className ? ` ${className}` : ""}`}
      data-bp-focus
      data-bp-autofocus={autofocus || undefined}
      data-bp-quiet={ownSound || undefined}
      aria-pressed={toggle ? !!on : undefined}
      aria-label={label}
      disabled={disabled}
      onClick={onPress}
      style={style}
    >
      <Pane radius={round ? "round" : 18} full={main ? 0.85 : 0.22} on={on} color={color} thick={round ? 12 : 18} alpha={disabled ? 0.4 : 1} />
      {icon && <span className="bp-btn-icon">{icon}</span>}
      {children != null && <span className="bp-btn-text">{children}</span>}
    </button>
  );
}

export interface Tab {
  key: string;
  name: string;
  /** Of another kind than the one before: a line between them (D-410). */
  apart?: boolean;
}

/** The parts of a section, along the top; LB and RB go from one to the next. */
export function Tabs({ tabs, current: at, onChoose, bumpers = true }: { tabs: Tab[]; current: string; onChoose: (key: string, how: "left" | "right") => void; bumpers?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const index = tabs.findIndex((tab) => tab.key === at);
  const choose = (to: number) => {
    const next = tabs[(to + tabs.length) % tabs.length];
    if (!next || next.key === at) return;
    bpSound("tab", { up: to > index });
    onChoose(next.key, to > index ? "right" : "left");
  };
  usePad((action) => {
    if (!bumpers || (action !== "lb" && action !== "rb")) return;
    choose(index + (action === "rb" ? 1 : -1));
    return true;
  });
  // The one it's in is always in sight.
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (tab) stage.bring(tab);
  }, [at]);
  return (
    <div className="bp-tabs">
      {bumpers && <ActionGlyph action="lb" />}
      <div className="bp-tabs-row" role="tablist" ref={row} data-bp-choices data-bp-scroll="x" data-bp-fade="60">
        {tabs.map((tab, i) => (
          <Fragment key={tab.key}>
            {tab.apart && <span className="bp-tab-line" aria-hidden />}
            <button type="button" role="tab" aria-selected={tab.key === at} className="bp-tab" data-bp-focus data-bp-tab onClick={() => choose(i)}>
              <Pane radius="round" full={0.12} on={tab.key === at} thick={10} />
              <span className="bp-tab-text">{tab.name}</span>
            </button>
          </Fragment>
        ))}
      </div>
      {bumpers && <ActionGlyph action="rb" />}
    </div>
  );
}

/** One of a few, side by side: a setting. */
export function Choice<T extends string | number | boolean>({ label, value, options, onChoose, hint, about, autofocus }: { label: string; value: T; options: { value: T; name: string; icon?: ReactNode }[]; onChoose: (value: T) => void; hint?: string; about?: string; autofocus?: boolean }) {
  return (
    <div className="bp-setting">
      <span className="bp-setting-name">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="bp-setting-choice" role="group" aria-label={label} data-bp-choices>
        {options.map((option) => (
          <Button key={String(option.value)} icon={option.icon} on={option.value === value} toggle autofocus={autofocus && option.value === value} info={about ? { title: label, note: about } : undefined} onPress={() => option.value !== value && onChoose(option.value)}>
            {option.name}
          </Button>
        ))}
      </span>
    </div>
  );
}

/** A value a step at a time, − and + around it: a setting. */
export function Stepper({ label, value, shown, low, high, step, onChange, hint }: { label: string; value: number; shown: string; low: number; high: number; step: number; onChange: (value: number) => void; hint?: string }) {
  const to = (next: number) => onChange(Math.round(Math.min(high, Math.max(low, next)) * 100) / 100);
  return (
    <div className="bp-setting">
      <span className="bp-setting-name">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="bp-setting-choice" role="group" aria-label={label}>
        <Button round icon={<Minus />} label={`Less: ${label}`} disabled={value <= low} onPress={() => to(value - step)} />
        <b className="bp-step">{shown}</b>
        <Button round icon={<Plus />} label={`More: ${label}`} disabled={value >= high} onPress={() => to(value + step)} />
      </span>
    </div>
  );
}

/**
 * A panel of glass with something to read. `select` lets the controller stop on it (there's nothing in it
 * to press), so the page moves with it; `onOpen` makes it one large button.
 */
export function Panel({ title, icon, children, className, color, info, select, autofocus, onOpen, style, mark, full = 0.16 }: { title?: ReactNode; icon?: ReactNode; children: ReactNode; className?: string; color?: string; info?: Info; select?: boolean; autofocus?: boolean; onOpen?: () => void; style?: CSSProperties; mark?: { item?: number; game?: number; favorite?: boolean }; full?: number }) {
  const shared = {
    "data-item": mark?.item,
    "data-game": mark?.game,
    "data-favorite": mark?.favorite || undefined,
    className: `bp-panel${className ? ` ${className}` : ""}`,
    style,
    "data-bp-focus": select || onOpen ? true : undefined,
    "data-bp-autofocus": autofocus || undefined,
  };
  const inside = (
    <>
      <Pane radius={26} full={full} thick={18} color={color} quiet={!select && !onOpen} frame />
      {title && (
        <h2 className="bp-panel-title">
          {icon}
          {title}
        </h2>
      )}
      {children}
    </>
  );
  if (onOpen)
    return (
      <button type="button" ref={(element) => describe(element, info)} {...shared} onClick={onOpen}>
        {inside}
      </button>
    );
  return (
    <section ref={(element) => describe(element, info)} {...shared} data-bp-view={select || undefined} tabIndex={select ? -1 : undefined}>
      {inside}
    </section>
  );
}

const layers = createStore(0);
/** Whether something is open over the page. */
export const useLayered = () => useStore(layers) > 0;

/** What opens over the page: the quick menu, a day of the calendar. The controller is its own until it's closed, with B or by pressing beside it. */
export function Layer({ label, className, onClose, onAction, children }: { label: string; className?: string; onClose: () => void; onAction?: (action: string) => boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const { preferences } = usePreferences();
  const cursor = preferences.bigPicture.navigation === "cursor";
  useLayoutEffect(() => {
    const before = document.activeElement;
    layers.set(layers.get() + 1);
    return () => {
      layers.set(layers.get() - 1);
      // Back to what was chosen under it.
      if (before instanceof HTMLElement && before.isConnected) quietly(() => before.focus({ preventScroll: true }));
    };
  }, []);
  useEffect(() => {
    const inside = box.current;
    if (inside && !cursor) quietly(() => focusFirst(inside, STAGE));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = () => {
    bpSound("close");
    onClose();
  };
  const scrolls = () => box.current?.querySelector<HTMLElement>('[data-bp-scroll="y"]') ?? null;
  usePad((action) => {
    if (onAction?.(action)) return true;
    if (action === "back" || action === "start" || action === "guide") close();
    else if (action === "up" || action === "down" || action === "left" || action === "right") {
      if (!cursor && box.current && !moveFocus(box.current, action, undefined, STAGE)) {
        const area = scrolls();
        if (!(area && (action === "up" || action === "down") && stage.scroll(area, (action === "down" ? 1 : -1) * window.innerHeight * 0.3))) bpSound("no");
      }
    } else if (action === "accept") {
      // In cursor mode A goes on to the cursor, which clicks what it points at.
      if (cursor) return;
      const active = document.activeElement as HTMLElement | null;
      if (!active?.hasAttribute("data-bp-quiet")) bpSound("press");
      stage.pressed(active);
      active?.click();
    }
    return true;
  });
  useSticks((sticks, dt) => {
    const area = !cursor && sticks.ry ? scrolls() : null;
    if (area) stage.scroll(area, sticks.ry * 2100 * dt);
  });
  return createPortal(
    <div className="bp-layer" data-bp-layer onClick={close}>
      <div ref={box} className={className ? `bp-layer-box ${className}` : "bp-layer-box"} role="dialog" aria-label={label} onClick={(event) => event.stopPropagation()}>
        <Pane radius={34} full={0.2} thick={30} quiet solid />
        {children}
      </div>
    </div>,
    document.querySelector(".bp-stage-host") ?? document.body,
  );
}

/** Nothing here: said in the middle, plainly. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="bp-empty">
      <Pane radius={26} full={0.12} quiet />
      <p>{children}</p>
    </div>
  );
}

/**
 * What does `action`, as it looks: the controller's button, or with the keyboard or the mouse in use, the key (D-413).
 * A click opens what's pointed at; `combo` is another key than Big Picture's own.
 */
export function ActionGlyph({ action, combo }: { action: PadAction | "rs"; combo?: string }) {
  const input = useInput();
  const { family, settings } = useController();
  if (input !== "pad") {
    if (action === "accept" && input === "mouse") return <MouseGlyph of="left" />;
    return <KeyGlyph combo={combo ?? KEY_OF[action] ?? ""} />;
  }
  return action === "rs" ? <StickGlyph stick="rs" /> : <PadGlyph index={buttonFor(action, settings)} family={family} />;
}

/**
 * What one of the controller's buttons does, or the key that does it, named along the bottom. The mouse and the
 * cursor press it there as the controller does its own (D-401): with two buttons, each is its own. The
 * controller's selection never goes to it. `keys` are the keys for `of`, one each, where they aren't Big Picture's own.
 */
export function Hint<A extends PadAction | "rs">({ of, label, keys, glyph, onPress }: { of: readonly A[]; label: string; keys?: readonly string[]; glyph?: ReactNode; onPress: (action: A) => void }) {
  return (
    <span className="bp-hint-of">
      {of.map((action, i) => {
        const last = i === of.length - 1;
        return (
          <button
            key={action}
            type="button"
            className="bp-hint"
            tabIndex={-1}
            data-bp-point
            aria-label={of.length > 1 && !of.includes("back" as A) ? `${label}: ${i ? "next" : "previous"}` : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onPress(action);
            }}
          >
            {glyph ?? <ActionGlyph action={action} combo={keys?.[i]} />}
            {last && label}
          </button>
        );
      })}
    </span>
  );
}
