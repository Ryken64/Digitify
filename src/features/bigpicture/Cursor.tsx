import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { HIDE_MS, REST_MS } from "../reader/chrome";
import { claimSticksForCursor, onPadUsed, usePad, useSticks } from "../../lib/gamepad";
import { inFront } from "../../lib/front";
import { stage } from "./gl/stage";
import { quietly } from "./sounds";

const CLICKABLE = "button, a, input, select, label, [data-bp-focus], [role=button], [role=tab], [role=slider], [role=checkbox]";
/** What only it can choose: the controller has a button for that (those named along the bottom, D-401). */
const POINTED = "[data-bp-point]";
const SELECTABLE = `[data-bp-focus]:not([disabled]), ${POINTED}`;
/** How far the cursor reaches for something to use when it's just off one (CSS pixels). */
const REACH = 16;
/** How often it looks at what has come under it while it rests (milliseconds). */
const LOOK = 150;

/** Where the mouse left the cursor and whether it's the one in use: a screen opened with a click starts with it there (D-399). */
const mouse = { x: -1, y: -1, on: false };
/** Big Picture is left: the next time, it's hidden until the mouse moves. */
export const forgetMouse = () => void (mouse.on = false);

/** Whether `element` is what's drawn at a point of it nearest (x, y): not covered (by a dialog, the bars). */
function showsAt(element: HTMLElement, x: number, y: number) {
  const r = element.getBoundingClientRect();
  const px = Math.min(Math.max(x, r.left + 2), r.right - 2);
  const py = Math.min(Math.max(y, r.top + 2), r.bottom - 2);
  const there = document.elementFromPoint(px, py);
  return !!there && (there === element || element.contains(there));
}

/**
 * What the cursor at (x, y) points at in Big Picture (D-369): the selectable thing under it, or, just
 * off one (a rounded corner, a lifted cover, the gap between a calendar's days), the nearest within a
 * few pixels, so what's lit up is what A or a click uses. A part that's only there to be seen (marked
 * `data-bp-view`, a panel of figures) isn't pointed at: the controller selects it to go through the
 * page, but there's nothing in it to press.
 */
function pointed(x: number, y: number): HTMLElement | null {
  const under = document.elementFromPoint(x, y);
  if (!under) return null;
  const direct = under.closest<HTMLElement>(SELECTABLE);
  if (direct && !direct.hasAttribute("data-bp-view")) return direct;
  // Something else that takes clicks is what's there (a field, a reader's control).
  if (!direct && under.closest(CLICKABLE)) return null;
  const root = under.closest<HTMLElement>(".bp, [role=dialog]");
  if (!root) return null;
  let best: HTMLElement | null = null;
  let nearest = REACH;
  for (const element of root.querySelectorAll<HTMLElement>(SELECTABLE)) {
    if (element.hasAttribute("data-bp-view") || element.querySelector(SELECTABLE)) continue;
    const r = element.getBoundingClientRect();
    if (!r.width || r.left - x > nearest || x - r.right > nearest || r.top - y > nearest || y - r.bottom > nearest) continue;
    const distance = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (distance < nearest && showsAt(element, x, y)) {
      nearest = distance;
      best = element;
    }
  }
  return best;
}

/**
 * The round pointer of Big Picture (D-025): the left stick moves it, the right stick scrolls what's
 * under it, A clicks. The mouse moves it too, replacing the system pointer inside the window. While
 * it's shown, the left stick moves only the cursor (it doesn't also step a selection).
 *
 * `mouseOnly` (selection mode): the controller keeps its selection, and the round cursor is the
 * mouse's alone. It shows when the mouse moves and stays, whatever it clicks or holds, until the
 * controller or a key is used (D-399).
 */
export function Cursor({ speed, autoHide = false, mouseOnly = false }: { speed: number; autoHide?: boolean; mouseOnly?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Over a reader or the player, the cursor hides with the bars when it's left alone.
  const idle = useRef(0);
  const wake = () => {
    if (!autoHide) return;
    ref.current?.classList.remove("idle");
    window.clearTimeout(idle.current);
    // Never with the button held down.
    if (held.current) return;
    const rest = () => ref.current?.classList.add("idle");
    idle.current = window.setTimeout(() => {
      // With the bars, if they went; a little later over bars that stay (a video paused, a menu open).
      if (document.querySelector(".reader.calm")) rest();
      else idle.current = window.setTimeout(rest, REST_MS - HIDE_MS);
    }, HIDE_MS + 40);
  };
  const held = useRef(false);
  /** What it was over when the button went down. */
  const pressedOn = useRef<HTMLElement | null>(null);
  const position = useRef(mouse.on && mouse.x >= 0 ? { x: mouse.x, y: mouse.y } : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const lastHover = useRef<Element | null>(null);
  const lastPointed = useRef<HTMLElement | null>(null);
  const naming = useRef(false);

  const place = (x: number, y: number) => {
    position.current = { x, y };
    [mouse.x, mouse.y] = [x, y];
    if (ref.current) ref.current.style.transform = `translate(${x}px, ${y}px)`;
    wake();
  };
  /** What the cursor is over hears about it (selection rings, controls that show on movement). */
  const hover = (fromStick: boolean) => {
    const { x, y } = position.current;
    const under = document.elementFromPoint(x, y);
    if (fromStick && under && under !== lastHover.current) under.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: x, clientY: y }));
    lastHover.current = under;
    // What's lit up is what the cursor points at, and only that (D-369): over nothing to use, nothing is.
    const target = pointed(x, y);
    if (target === lastPointed.current && (!target || target.classList.contains("bp-selected"))) return;
    lastPointed.current = target;
    if (!target) {
      document.querySelectorAll(".bp-selected").forEach((e) => e.classList.remove("bp-selected"));
      return;
    }
    // What the controller doesn't go to lights up without taking its place from it.
    if (target.matches(POINTED)) document.querySelectorAll(".bp-selected").forEach((e) => e.classList.remove("bp-selected"));
    else if (document.activeElement !== target) target.focus({ preventScroll: true });
    target.classList.add("bp-selected");
  };

  // In selection mode the cursor is shown only while the mouse is in use.
  const show = (on: boolean) => {
    ref.current?.classList.toggle("hidden", !on);
    document.documentElement.classList.toggle("bp-cursor-on", on);
    mouse.on = on;
    // Back to the controller: its selection lights up again, wherever the mouse left it.
    if (!on) {
      if (lastPointed.current?.matches(POINTED)) lastPointed.current.classList.remove("bp-selected");
      lastPointed.current = null;
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.matches("[data-bp-focus]")) active.classList.add("bp-selected");
    }
  };

  useEffect(() => {
    const release = mouseOnly ? () => {} : claimSticksForCursor();
    wake();
    show(!mouseOnly || (mouse.on && inFront.get()));
    // The mouse drives the same cursor. Only when it really moves: the browser also tells of it when the page
    // moves under a mouse at rest, which would take the selection from the controller (D-395). And not while
    // a game is in front, which has the mouse.
    let at: [number, number] | null = null;
    const onMouse = (event: MouseEvent) => {
      if (!event.isTrusted) return;
      const moved = !!at && (at[0] !== event.screenX || at[1] !== event.screenY);
      at = [event.screenX, event.screenY];
      if (!moved || !inFront.get()) return;
      if (mouseOnly) show(true);
      place(event.clientX, event.clientY);
      hover(false);
    };
    window.addEventListener("mousemove", onMouse, { passive: true });
    // The system's own pointer goes while Big Picture is in front, moved or not, and is back over it with
    // another program there.
    const front = () => {
      document.documentElement.classList.toggle("bp-front", inFront.get());
      if (mouseOnly && !inFront.get()) show(false);
    };
    front();
    const unfollow = inFront.subscribe(front);
    // A click just off something to use (a rounded corner, the gap between two of a calendar's days)
    // uses it, as A does with the cursor there (D-369).
    const onClick = (event: MouseEvent) => {
      if (!event.isTrusted || event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest(".bp") || target.closest(`[data-bp-focus]:not([disabled]):not([data-bp-view]), ${POINTED}`) || (target.closest(CLICKABLE) && !target.closest("[data-bp-view]"))) return;
      const near = pointed(event.clientX, event.clientY);
      // Pressed on one and let go over another uses neither, as a button does (D-399).
      if (!near || near !== pressedOn.current) return;
      event.preventDefault();
      event.stopPropagation();
      near.focus({ preventScroll: true });
      near.click();
    };
    window.addEventListener("click", onClick, true);
    // Pressed, and for as long as it's held, it stays; and nothing is dragged off the page, which would freeze it.
    const onPress = (event: PointerEvent) => {
      if (!event.isTrusted || event.pointerType !== "mouse") return;
      held.current = event.type === "pointerdown";
      if (held.current) pressedOn.current = pointed(event.clientX, event.clientY);
      if (mouseOnly && held.current && inFront.get()) {
        show(true);
        place(event.clientX, event.clientY);
      } else wake();
    };
    const onDrag = (event: DragEvent) => event.preventDefault();
    for (const type of ["pointerdown", "pointerup", "pointercancel"] as const) window.addEventListener(type, onPress, true);
    window.addEventListener("dragstart", onDrag);
    // What comes under it while it rests (a page that opens, a list that scrolls) lights up too, without a
    // sound. A page opened with the mouse chooses its own first thing, until the mouse moves (selection mode).
    const look = window.setInterval(() => {
      const cursor = ref.current?.classList;
      if (!cursor || cursor.contains("hidden") || cursor.contains("idle") || (mouseOnly && !lastPointed.current?.isConnected)) return;
      quietly(() => hover(false));
    }, LOOK);
    // In selection mode, the controller (or a key that does the same) puts the mouse's cursor away, whatever takes
    // the button: a menu over the page too.
    const unheard = onPadUsed(() => {
      if (mouseOnly && mouse.on) show(false);
    });
    // Lets automated tests put the cursor somewhere without a controller.
    const w = window as unknown as { __digitifyCursor?: (x: number, y: number) => void };
    w.__digitifyCursor = (x, y) => {
      place(x, y);
      hover(true);
    };
    return () => {
      release();
      window.clearTimeout(idle.current);
      window.clearInterval(look);
      unfollow();
      unheard();
      document.documentElement.classList.remove("bp-cursor-on", "bp-front");
      window.removeEventListener("mousemove", onMouse);
      window.removeEventListener("click", onClick, true);
      for (const type of ["pointerdown", "pointerup", "pointercancel"] as const) window.removeEventListener(type, onPress, true);
      window.removeEventListener("dragstart", onDrag);
      delete w.__digitifyCursor;
    };
  }, []);

  useSticks((sticks, dt) => {
    if (mouseOnly) return;
    if (sticks.lx || sticks.ly) {
      const p = position.current;
      place(Math.max(0, Math.min(window.innerWidth - 2, p.x + sticks.lx * speed * dt)), Math.max(0, Math.min(window.innerHeight - 2, p.y + sticks.ly * speed * dt)));
      hover(true);
    }
    if (sticks.rx || sticks.ry) {
      // Up and down scroll what scrolls up and down under the cursor, sideways what scrolls sideways
      // (D-184): over a row of covers, up and down still scroll the page, not just the row (which
      // only scrolls sideways), and a clipped name or cover (overflow hidden) never takes it.
      const p = position.current;
      const under = document.elementFromPoint(p.x, p.y) as HTMLElement | null;
      const scroll = (axis: "x" | "y", amount: number) => {
        for (let e = under; e; e = e.parentElement) {
          // Big Picture's own pages move with their stage (D-390).
          if (e.dataset.bpScroll) {
            if (e.dataset.bpScroll === axis && stage.scroll(e, amount * 2100 * dt)) return true;
            continue;
          }
          const style = getComputedStyle(e);
          const overflow = axis === "y" ? style.overflowY : style.overflowX;
          if (overflow !== "auto" && overflow !== "scroll") continue;
          const room = axis === "y" ? (amount > 0 ? e.scrollHeight - e.clientHeight - e.scrollTop : e.scrollTop) : amount > 0 ? e.scrollWidth - e.clientWidth - e.scrollLeft : e.scrollLeft;
          if (room <= 1) continue;
          e.scrollBy({ [axis === "y" ? "top" : "left"]: amount * 1600 * dt, behavior: "instant" });
          return true;
        }
        return false;
      };
      if (sticks.ry) scroll("y", sticks.ry);
      // Sideways with nothing to scroll there: what's large on the page turns.
      if (sticks.rx && !scroll("x", sticks.rx) && under?.closest(".bp")) stage.turn(sticks.rx * 4.2 * dt);
    }
  });

  usePad((action) => {
    // With the selection in charge, a button is the page's.
    if (mouseOnly) return;
    // Any button brings a hidden cursor back, like the bars.
    wake();
    // Pressed on what names A along the bottom: it goes on to the page (D-401).
    if (action !== "accept" || naming.current) return;
    const { x, y } = position.current;
    const under = document.elementFromPoint(x, y);
    // What's lit up is what's pressed (D-369), just off it too; else what's under the cursor.
    const target = pointed(x, y) ?? under?.closest<HTMLElement>(CLICKABLE);
    const press = (element: Element) => {
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
        const Event = type.startsWith("pointer") ? PointerEvent : MouseEvent;
        element.dispatchEvent(new Event(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type.endsWith("down") ? 1 : 0, ...(type.startsWith("pointer") ? { pointerType: "mouse", pointerId: 1, isPrimary: true } : {}) }));
      }
    };
    if (target instanceof HTMLInputElement && target.type === "range") {
      // A slider (volume, a page): jump to where the cursor points.
      const r = target.getBoundingClientRect();
      const min = Number(target.min || 0);
      const max = Number(target.max || 100);
      const fraction = Math.min(1, Math.max(0, (x - r.left) / r.width));
      const value = target.dir === "rtl" ? max - fraction * (max - min) : min + fraction * (max - min);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, String(value));
      target.dispatchEvent(new Event("input", { bubbles: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (target?.getAttribute("role") === "slider") {
      // Digitify's own sliders (the player's position bar) work from presses.
      press(target);
    } else if (target) {
      // What names a button does it for what was pointed at before: it keeps its place.
      if (!target.matches(POINTED)) target.focus({ preventScroll: true });
      // Menus that open on a press (not a click) open too.
      press(target);
      naming.current = target.matches(POINTED);
      target.click();
      naming.current = false;
    } else {
      // Anything else (a reader's page, the video) gets an ordinary click where the cursor is.
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
        const Event = type.startsWith("pointer") ? PointerEvent : MouseEvent;
        under?.dispatchEvent(new Event(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
      }
    }
    return true;
  });

  // Drawn on top of everything, pop-ups included (menus, dialogs and panels open in their own
  // layer above the page, D-087).
  return createPortal(
    <div ref={ref} className={`bp-cursor${mouseOnly && !mouse.on ? " hidden" : ""}`} aria-hidden style={{ transform: `translate(${position.current.x}px, ${position.current.y}px)` }} />,
    document.body,
  );
}
