// Draws the Windows installer's artwork (D-352) from src-tauri/installer/art.html with Edge, at
// twice its size so it stays sharp on high-DPI screens (the installer scales it to fit), and
// writes the 24-bit BMPs NSIS wants: sidebar.bmp (Welcome and Finish) and header.bmp (the others).
// Run it again after changing the page: `npm run installer-art`.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const folder = join(root, "src-tauri", "installer");
const page = join(folder, "art.html");
const browser = [
  join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
  join(process.env.ProgramFiles ?? "C:\\Program Files", "Microsoft\\Edge\\Application\\msedge.exe"),
].find(existsSync);
if (!browser) {
  console.error("Microsoft Edge wasn't found: it draws the installer's artwork.");
  process.exit(1);
}

/** A PNG's pixels as RGB rows (8-bit RGB or RGBA, not interlaced: what Edge writes). */
function readPng(file) {
  const data = readFileSync(file);
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  while (at < data.length) {
    const length = data.readUInt32BE(at);
    const type = data.toString("ascii", at + 4, at + 8);
    const body = data.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[12] !== 0 || (body[9] !== 2 && body[9] !== 6)) throw new Error(`${file}: an unexpected PNG kind`);
      channels = body[9] === 6 ? 4 : 3;
    } else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[y * stride + x - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      let value = line[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[y * stride + x] = value & 0xff;
    }
  }
  return { width, height, channels, pixels };
}

/** A 24-bit BMP of those pixels (rows bottom up, BGR, each padded to 4 bytes). */
function writeBmp(file, { width, height, channels, pixels }) {
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * height);
  out.write("BM", 0, "ascii");
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(row * height, 34);
  out.writeInt32LE(2835, 38);
  out.writeInt32LE(2835, 42);
  for (let y = 0; y < height; y++) {
    const to = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * channels;
      out[to + x * 3] = pixels[from + 2];
      out[to + x * 3 + 1] = pixels[from + 1];
      out[to + x * 3 + 2] = pixels[from];
    }
  }
  writeFileSync(file, out);
}

const work = mkdtempSync(join(tmpdir(), "digitify-installer-art-"));
try {
  for (const [part, width, height, name] of [
    ["side", 164, 314, "sidebar.bmp"],
    ["head", 150, 57, "header.bmp"],
  ]) {
    const png = join(work, `${part}.png`);
    execFileSync(
      browser,
      ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--window-size=${width},${height}`, "--force-device-scale-factor=2", "--run-all-compositor-stages-before-draw", "--virtual-time-budget=4000", "--allow-file-access-from-files", `--user-data-dir=${join(work, "profile")}`, `--screenshot=${png}`, `${pathToFileURL(page).href}#${part}`],
      { stdio: "ignore" },
    );
    // Edge may hand the work to a process of its own and return first: the picture comes a moment later.
    for (let i = 0; i < 50 && !existsSync(png); i++) await new Promise((done) => setTimeout(done, 200));
    await new Promise((done) => setTimeout(done, 300));
    if (!existsSync(png)) throw new Error(`Edge didn't draw the ${part} picture. Close any headless Edge left running and try again.`);
    const image = readPng(png);
    writeBmp(join(folder, name), image);
    console.log(`${name}: ${image.width} × ${image.height}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
