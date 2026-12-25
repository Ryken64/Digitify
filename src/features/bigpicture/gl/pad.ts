import type { Cell } from "./glyphs";

/** A controller in little cubes (D-390), as it is this moment: each kind with its own places for the sticks and the D-pad. */

/** `L R` triggers, `l r` bumpers, `o O` sticks, `u d < >` the D-pad and `+` its middle, `A B X Y` as Xbox's are, `V M G` View, Menu and the middle one, `T` a touchpad. */
const SHAPES = {
  xbox: `
......LLLLLL...........RRRRRR......
......LLLLLL...........RRRRRR......
.....llllllll.........rrrrrrrr.....
....###########################....
...#############GGG#######YY####...
..#####ooo######GGG#######YY#####..
..####ooooo###V#####M##XX####BB##..
.#####ooooo############XX####BB###.
.#####ooooo###############AA######.
.######ooo################AA######.
.###########uu####################.
.###########uu######OOO###########.
##########<<++>>###OOOOO###########
##########<<++>>###OOOOO###########
############dd#####OOOOO###########
############dd######OOO############
############...........############
#########.................#########
.#######...................#######.
..####.......................####..`,
  playstation: `
......LLLLLL...........RRRRRR......
......LLLLLL...........RRRRRR......
.....llllllll.........rrrrrrrr.....
....###########################....
...####uu####V#TTTTT#M####YY####...
..#####uu####V#TTTTT#M####YY#####..
..###<<++>>####TTTTT###XX####BB##..
.####<<++>>####TTTTT###XX####BB###.
.######dd#################AA######.
.######dd########G########AA######.
.#################################.
.###########ooo#####OOO###########.
###########ooooo###OOOOO###########
###########ooooo###OOOOO###########
###########ooooo###OOOOO###########
############ooo#####OOO############
############...........############
#########.................#########
.#######...................#######.
..####.......................####..`,
} as const;

export type PadKind = keyof typeof SHAPES;
/** How many cubes it takes, across and down. */
export const PAD_SIZE = [35, 20] as const;

/** Which button each letter is, in the browser's standard order. */
const BUTTON: Record<string, number> = { A: 0, B: 1, X: 2, Y: 3, l: 4, r: 5, L: 6, R: 7, V: 8, M: 9, u: 12, d: 13, "<": 14, ">": 15, G: 16, T: 17 };
const BODY = "#5753b4";
const GREY = "#c3c9de";
const COLORS: Record<PadKind, Record<string, string>> = {
  xbox: { A: "#2fd673", B: "#ff4558", X: "#4a8cff", Y: "#ffc32e" },
  playstation: { A: "#5a94ff", B: "#ff4d5e", X: "#ff74bd", Y: "#2fd6a4" },
};

export interface PadState {
  /** How far down each button is, 0 to 1. */
  buttons: number[];
  /** Left x and y, right x and y, −1 to 1, down and right the positive. */
  axes: number[];
}

/** Its cubes: what's pressed lights up and goes in, the triggers fill, and the sticks lean. Without a state, asleep. */
export function padCells(kind: PadKind, state: PadState | null): Cell[] {
  const rows = SHAPES[kind].trim().split("\n");
  const cells: Cell[] = [];
  const caps: Cell[] = [];
  const [w, h] = [rows[0].length, rows.length];
  const asleep = !state;
  rows.forEach((row, j) => {
    for (let i = 0; i < w; i++) {
      const letter = row[i];
      if (letter === ".") continue;
      const [x, y] = [i - (w - 1) / 2, (h - 1) / 2 - j];
      if (letter === "o" || letter === "O") {
        const right = letter === "O";
        const [sx, sy] = [state?.axes[right ? 2 : 0] ?? 0, state?.axes[right ? 3 : 1] ?? 0];
        const down = state?.buttons[right ? 11 : 10] ?? 0;
        cells.push({ x, y, z: 0, color: "#23253a", shade: 0.8, tall: 0.6 });
        const far = Math.min(1, Math.hypot(sx, sy));
        caps.push({ x: x + sx * 1.35, y: y - sy * 1.35, z: 1.5 - 0.5 * down, color: asleep ? "#6a7096" : right ? "#ffc83a" : GREY, shade: 1, glow: 0.5 * down + 0.22 * far, tall: 1.3, size: 0.44 });
        continue;
      }
      const button = BUTTON[letter];
      const on = button == null ? 0 : (state?.buttons[button] ?? 0);
      if (letter === "L" || letter === "R") {
        // Analog: it fills from the bottom as it's pulled.
        const full = on > (j ? 0.06 : 0.55);
        cells.push({ x, y, z: -0.6, color: asleep ? "#565c80" : full ? "#ffffff" : GREY, shade: full ? 1 : 0.62 + 0.3 * on, glow: full ? 0.45 : 0.25 * on, tall: 1.4 });
        continue;
      }
      if (button == null) {
        cells.push({ x, y, z: 0, color: letter === "+" ? (asleep ? "#6a7096" : GREY) : asleep ? "#474c70" : BODY, shade: letter === "+" ? 0.85 : 1, tall: letter === "+" ? 1.7 : 1 });
        continue;
      }
      const plain = COLORS[kind][letter] ?? (letter === "T" ? "#8f95b4" : GREY);
      cells.push({ x, y, z: 0, color: asleep ? "#6a7096" : on > 0.5 ? (COLORS[kind][letter] ?? "#ffffff") : plain, shade: on > 0.5 ? 1.25 : 0.82, glow: 0.6 * on, tall: (letter === "T" ? 1.25 : 1.9) - 0.75 * on });
    }
  });
  return [...cells, ...caps];
}
