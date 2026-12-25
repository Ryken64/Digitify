import { useState } from "react";
import { useRouterState } from "@tanstack/react-router";

/**
 * How each screen of Big Picture was left (D-390), by its place in the history: what was chosen, how far
 * down it was and how much of a long list was out. Going back to it, from an item's page, a reader, the
 * player or a game, finds it as it was.
 */
interface Left {
  chosen?: { item?: string; game?: string; words: string; index: number };
  down?: number;
  more?: number;
}
const places = new Map<string, Left>();

export const useHere = () => useRouterState({ select: (state) => state.location.state.__TSR_key ?? state.location.state.key ?? state.location.href });

export const leftAt = (here: string) => places.get(here);
export function remember(here: string, change: Left) {
  const was = places.get(here);
  // The latest last: the oldest are forgotten.
  places.delete(here);
  places.set(here, { ...was, ...change });
  if (places.size > 120) places.delete(places.keys().next().value!);
}

const all = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>("[data-bp-focus]")];
const wordsOf = (element: HTMLElement) => element.getAttribute("aria-label") ?? element.textContent ?? "";

export function rememberChosen(here: string, root: ParentNode, element: HTMLElement) {
  remember(here, { chosen: { item: element.dataset.item, game: element.dataset.game, words: wordsOf(element), index: all(root).indexOf(element) } });
}
/** What was chosen, when it's there: the same item, game or button, the one nearest to where it was if there are several. */
export function chosenAgain(root: ParentNode, was: NonNullable<Left["chosen"]>): HTMLElement | null {
  let found: HTMLElement | null = null;
  let least = Infinity;
  all(root).forEach((element, index) => {
    const same = was.item ? element.dataset.item === was.item : was.game ? element.dataset.game === was.game : wordsOf(element) === was.words;
    if (!same || Math.abs(index - was.index) >= least) return;
    found = element;
    least = Math.abs(index - was.index);
  });
  return found;
}

/** How many of a long list are out, `step` more each time it's asked. */
export function useMore(step: number, most: number): [number, () => void] {
  const here = useHere();
  const [, draw] = useState(0);
  const out = places.get(here)?.more ?? step;
  return [
    out,
    () => {
      remember(here, { more: Math.min(most, out + step) });
      draw((n) => n + 1);
    },
  ];
}
