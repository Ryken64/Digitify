/**
 * What Big Picture draws with little cubes (D-390): its letters and digits, five by seven, and each
 * section's icon. Digitify's own drawings, one character a cube.
 */

/** Each row's cubes as bits, the leftmost the highest; the narrow ones say how wide they are. */
const LETTERS: Record<string, [number, number[]]> = {
  A: [5, [14, 17, 17, 31, 17, 17, 17]],
  B: [5, [30, 17, 17, 30, 17, 17, 30]],
  C: [5, [15, 16, 16, 16, 16, 16, 15]],
  D: [5, [30, 17, 17, 17, 17, 17, 30]],
  E: [5, [31, 16, 16, 30, 16, 16, 31]],
  F: [5, [31, 16, 16, 30, 16, 16, 16]],
  G: [5, [15, 16, 16, 19, 17, 17, 15]],
  H: [5, [17, 17, 17, 31, 17, 17, 17]],
  I: [3, [7, 2, 2, 2, 2, 2, 7]],
  J: [5, [3, 1, 1, 1, 1, 17, 14]],
  K: [5, [17, 18, 20, 24, 20, 18, 17]],
  L: [5, [16, 16, 16, 16, 16, 16, 31]],
  M: [5, [17, 27, 21, 21, 17, 17, 17]],
  N: [5, [17, 25, 21, 21, 19, 17, 17]],
  O: [5, [14, 17, 17, 17, 17, 17, 14]],
  P: [5, [30, 17, 17, 30, 16, 16, 16]],
  Q: [5, [14, 17, 17, 17, 21, 18, 13]],
  R: [5, [30, 17, 17, 30, 20, 18, 17]],
  S: [5, [15, 16, 16, 14, 1, 1, 30]],
  T: [5, [31, 4, 4, 4, 4, 4, 4]],
  U: [5, [17, 17, 17, 17, 17, 17, 14]],
  V: [5, [17, 17, 17, 17, 17, 10, 4]],
  W: [5, [17, 17, 17, 21, 21, 27, 17]],
  X: [5, [17, 17, 10, 4, 10, 17, 17]],
  Y: [5, [17, 17, 10, 4, 4, 4, 4]],
  Z: [5, [31, 1, 2, 4, 8, 16, 31]],
  "0": [5, [14, 17, 17, 17, 17, 17, 14]],
  "1": [5, [4, 12, 4, 4, 4, 4, 14]],
  "2": [5, [30, 1, 1, 14, 16, 16, 31]],
  "3": [5, [30, 1, 1, 14, 1, 1, 30]],
  "4": [5, [17, 17, 17, 31, 1, 1, 1]],
  "5": [5, [31, 16, 16, 30, 1, 1, 30]],
  "6": [5, [14, 16, 16, 30, 17, 17, 14]],
  "7": [5, [31, 1, 1, 2, 4, 4, 4]],
  "8": [5, [14, 17, 17, 14, 17, 17, 14]],
  "9": [5, [14, 17, 17, 15, 1, 1, 14]],
  ":": [1, [0, 0, 1, 0, 1, 0, 0]],
  ".": [1, [0, 0, 0, 0, 0, 0, 1]],
  "-": [3, [0, 0, 0, 7, 0, 0, 0]],
  "'": [1, [1, 1, 0, 0, 0, 0, 0]],
  "!": [1, [1, 1, 1, 1, 1, 0, 1]],
  "&": [5, [12, 18, 20, 8, 21, 18, 13]],
  "%": [5, [25, 25, 2, 4, 8, 19, 19]],
  "/": [3, [1, 1, 2, 2, 2, 4, 4]],
  "+": [3, [0, 0, 2, 7, 2, 0, 0]],
  " ": [3, [0, 0, 0, 0, 0, 0, 0]],
};

/** One cube's place in a drawing, in cubes, from its middle: x to the right, y up, z toward you; and how it looks, when it isn't as the rest. */
export interface Cell {
  x: number;
  y: number;
  z: number;
  /** "#rrggbb". */
  color?: string;
  /** How bright it is beside the rest, 1 as they are. */
  shade?: number;
  glow?: number;
  /** How many cubes deep it stands. */
  tall?: number;
  /** Half its side, in cubes. */
  size?: number;
}

/** How many cubes across a line of words takes. */
export function wordsWidth(words: string, gap = 1): number {
  let width = -gap;
  for (const char of words.toUpperCase()) width += (LETTERS[char] ?? LETTERS[" "])[0] + gap;
  return Math.max(0, width);
}

/** A line of words in cubes, around its middle (or from its left edge). */
export function words(text: string, align: "middle" | "left" = "middle", gap = 1): Cell[] {
  const cells: Cell[] = [];
  let x = align === "middle" ? -wordsWidth(text, gap) / 2 : 0;
  for (const char of text.toUpperCase()) {
    const [width, rows] = LETTERS[char] ?? LETTERS[" "];
    rows.forEach((bits, row) => {
      for (let i = 0; i < width; i++) if (bits & (1 << (width - 1 - i))) cells.push({ x: x + i + 0.5, y: 3 - row, z: 0 });
    });
    x += width + gap;
  }
  return cells;
}

const ICONS = {
  home: `
......###......
.....#####.....
....#######....
...#########...
..###########..
.#############.
###############
..###########..
..###########..
..####...####..
..####...####..
..####...####..
..####...####..`,
  library: `
.#####...#####.
#######.#######
#.....###.....#
#.###..#..###.#
#......#......#
#.####.#.####.#
#......#......#
#.####.#.####.#
#......#......#
#####..#..#####
.######.######.
......###......`,
  music: `
.....##########
.....##########
.....##########
.....##......##
.....##......##
.....##......##
.....##......##
.....##......##
..#####..######
.######.#######
.######.#######
.######.#######
..####...#####.`,
  arcade: `
...###...###...
..###########..
.#############.
.##.######.###.
##...####.#.###
###.######.####
###############
###############
#####.....#####
####.......####
###.........###
.#...........#.`,
  profile: `
.....#####.....
....#######....
....#######....
....#######....
....#######....
.....#####.....
......###......
...#########...
..###########..
.#############.
.#############.
.#############.
.#############.`,
  options: `
......###......
..##..###..##..
..###########..
...#########...
...###...###...
.####.....####.
.####.....####.
.####.....####.
...###...###...
...#########...
..###########..
..##..###..##..
......###......`,
  search: `
....#####......
..#########....
..##.....##....
.##.......##...
.##.......##...
.##.......##...
..##.....##....
..#########....
....#########..
..........####.
...........####
............###
.............#.`,
  heart: `
..###...###..
.#####.#####.
#############
#############
#############
.###########.
..#########..
...#######...
....#####....
.....###.....
......#......`,
  check: `
..........##
.........###
........###.
##.....###..
###...###...
.###.###....
..#####.....
...###......
....#.......`,
  play: `
##.......
####.....
######...
########.
#########
########.
######...
####.....
##.......`,
} as const;

export type IconName = keyof typeof ICONS;

/** A section's icon in cubes, `deep` layers thick, around its middle. */
export function icon(name: IconName, deep = 3): Cell[] {
  const rows = ICONS[name].trim().split("\n");
  const cells: Cell[] = [];
  const width = rows[0].length;
  rows.forEach((row, j) => {
    for (let i = 0; i < width; i++) {
      if (row[i] !== "#") continue;
      for (let k = 0; k < deep; k++) cells.push({ x: i - (width - 1) / 2, y: (rows.length - 1) / 2 - j, z: (k - (deep - 1) / 2) });
    }
  });
  return cells;
}

/** Digitify's logo (D-399): its mark on 17 cubes by 17, white and raised on its blue tile with rounded corners. */
const MARK = `
.................
.................
.................
.................
.................
...##............
...##............
...##.##.........
...##.##..####...
...##.##.##..##..
...##.##.#....#..
...##.##.#....#..
...##.##.##..##..
...##.##..####...
.................
.................
.................`.trim().split("\n");
/** How many cubes across the logo is. */
export const LOGO = MARK.length;

/** The logo in cubes, around its middle: what the startup puts together. */
export function logo(): Cell[] {
  const cells: Cell[] = [];
  const half = LOGO / 2;
  const round = LOGO * 0.27;
  for (let j = 0; j < LOGO; j++)
    for (let i = 0; i < LOGO; i++) {
      const [x, y] = [i + 0.5 - half, half - j - 0.5];
      if (Math.hypot(Math.max(0, Math.abs(x) - half + round), Math.max(0, Math.abs(y) - half + round)) > round - 0.1) continue;
      const white = MARK[j][i] === "#";
      // Its gloss is over its upper half, as on the icon.
      const down = j / (LOGO - 1);
      const blue = down < 0.47 ? BLUES[0][Math.min(3, Math.floor((down / 0.47) * 4))] : BLUES[1][Math.min(3, Math.floor(((down - 0.47) / 0.53) * 4))];
      cells.push({ x, y, z: white ? 0.35 : 0, color: white ? "#ffffff" : blue, glow: white ? 0.34 : 0.1, tall: white ? 2.1 : 1.3, size: 0.475 });
    }
  return cells;
}
const BLUES = [
  ["#9adcf8", "#82d0f4", "#69c3ee", "#51b6e8"],
  ["#2a9dd8", "#2292cd", "#1a88c4", "#137fbb"],
];

/** A drawing in cubes, a letter a colour, around its middle. */
export function drawing(rows: readonly string[], colors: Record<string, Partial<Cell>>): Cell[] {
  const cells: Cell[] = [];
  const width = Math.max(...rows.map((row) => row.length));
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (colors[row[i]]) cells.push({ x: i - (width - 1) / 2, y: (rows.length - 1) / 2 - j, z: 0, ...colors[row[i]] });
  });
  return cells;
}

/** An achievement's levels, small enough for its medal. */
const LEVELS = [
  [".#.", ".#.", ".#.", ".#.", ".#."],
  ["#.#", "#.#", "#.#", "#.#", "#.#"],
  ["#.#.#", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
  ["#.#.#", "#.#.#", "#.#.#", "#.#.#", "#..#."],
  ["#...#", "#...#", ".#.#.", ".#.#.", "..#.."],
];
/** What each level's medal is made of: bronze, silver, gold, then two of its own. */
const METALS = ["#d9793a", "#b9c6dd", "#ffbe1a", "#21d08e", "#a274ff"];
/** How many cubes across a medal is. */
export const MEDAL = 11;

/** An achievement's medal in cubes: its rim, its field and its level raised on it; dark until it's reached. */
export function medal(level: number, reached: boolean): Cell[] {
  const at = Math.max(0, Math.min(LEVELS.length - 1, level));
  const rows = LEVELS[at];
  const cells: Cell[] = [];
  const middle = (MEDAL - 1) / 2;
  for (let j = 0; j < MEDAL; j++)
    for (let i = 0; i < MEDAL; i++) {
      const [x, y] = [i - middle, middle - j];
      const far = Math.hypot(x, y);
      if (far > middle + 0.45) continue;
      const mark = rows[2 - y]?.[x + (rows[0].length - 1) / 2] === "#";
      const rim = far > middle - 0.75;
      cells.push({
        x,
        y,
        z: 0,
        color: mark ? (reached ? "#ffffff" : "#7d86aa") : reached ? METALS[at] : "#2a2f45",
        shade: mark || rim ? 1 : 0.5,
        glow: reached ? (mark ? 0.3 : rim ? 0.1 : 0) : 0,
        tall: mark ? 2.1 : rim ? 1.7 : 0.9,
        size: 0.475,
      });
    }
  return cells;
}

/** An icon's rows, for drawing it flat. */
export const iconRows = (name: IconName) => ICONS[name].trim().split("\n");
