// Builds Digitify's manual (D-149): docs/manual/manual.html into src-tauri/resources/manual/Digitify-Manual.pdf,
// which the installers carry and the app puts in Books. Icons come from the app's own set (lucide), the
// font is the app's (Nunito). Printed by Microsoft Edge or Chrome without a window (Chromium on Linux).
// Also makes its cover (docs/manual/cover.html → Digitify-Manual-cover.png).
// Run `npm run manual` after changing the manual, and raise VERSION in src-tauri/src/manual.rs.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const template = readFileSync(join(root, "docs/manual/manual.html"), "utf8");
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
const edition = /pub const VERSION: i64 = (\d+);/.exec(readFileSync(join(root, "src-tauri/src/manual.rs"), "utf8"))?.[1] ?? "1";

// <i data-icon="name"></i> → the icon itself.
const pattern = /<i data-icon="([a-z0-9-]+)"([^>]*)><\/i>/g;
const icons = {};
for (const name of new Set([...template.matchAll(pattern)].map((m) => m[1]))) {
  // Some names are other names of an icon: their file points to it.
  let file = join(root, "node_modules/lucide-react/dist/esm/icons", `${name}.mjs`);
  const alias = /export \{ default \} from '\.\/([a-z0-9-]+\.mjs)'/.exec(readFileSync(file, "utf8"));
  if (alias) file = join(dirname(file), alias[1]);
  const module = await import(pathToFileURL(file).href);
  icons[name] = module.__iconData.node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([key]) => key !== "key").map(([key, value]) => `${key}="${value}"`).join(" ")}/>`)
    .join("");
}
const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long" });
const html = template
  .replace(pattern, (_, name, rest) => `<svg class="icon"${rest} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`)
  .replaceAll("{{FONT}}", pathToFileURL(join(root, "node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2")).href)
  .replaceAll("{{VERSION}}", version)
  .replaceAll("{{EDITION}}", edition)
  .replaceAll("{{DATE}}", date);
// {{PAGE:id}} → the number of the page (its section) that holds id="id", for the contents (D-205).
const pages = html.split('<section class="page');
const pageOf = (id) => pages.findIndex((chunk, index) => index > 0 && chunk.includes(`id="${id}"`));
const book = html.replace(/\{\{PAGE:([a-z0-9-]+)\}\}/g, (_, id) => {
  const page = pageOf(id);
  if (page < 1) {
    console.error(`The contents point to "${id}", which no page has.`);
    process.exit(1);
  }
  return String(page);
});

const work = join(root, "target-manual");
mkdirSync(work, { recursive: true });
const page = join(work, "manual.html");
writeFileSync(page, book);

const browsers =
  process.platform === "win32"
    ? [
        join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
        join(process.env.ProgramFiles ?? "C:\\Program Files", "Microsoft\\Edge\\Application\\msedge.exe"),
        join(process.env.ProgramFiles ?? "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
      ]
    : ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/microsoft-edge"];
const installed = browsers.filter((path) => existsSync(path));
if (!installed.length) {
  console.error("No Edge, Chrome or Chromium found to print the manual with.");
  process.exit(1);
}
// Every page is a fixed A5 sheet (D-205): one too full would lose its end, so the build stops and says which.
const check = join(work, "check.html");
writeFileSync(
  check,
  book.replace(
    "</body>",
    `<script>document.fonts.ready.then(() => { const full = [...document.querySelectorAll("section.page")].map((page, index) => { const over = Math.max(page.scrollHeight - page.clientHeight, page.scrollWidth - page.clientWidth); return over > 1 ? "page " + (index + 1) + " by " + Math.ceil(over / 3.78) + " mm" : ""; }).filter(Boolean); document.body.setAttribute("data-full", full.join("; ") || "none"); });</script></body>`,
  ),
);
// The first browser that answers: some Edge versions (159) hand the page to another process and say nothing.
let browser = installed[0];
let full;
for (const [index, candidate] of installed.entries()) {
  const dom = execFileSync(candidate, ["--headless=new", "--disable-gpu", "--no-first-run", "--virtual-time-budget=4000", `--user-data-dir=${join(work, `profile-${index}`)}`, "--dump-dom", pathToFileURL(check).href], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  full = /data-full="([^"]*)"/.exec(dom)?.[1];
  if (full) {
    browser = candidate;
    break;
  }
}
if (full !== "none") {
  console.error(full ? `Too much on a page, which would be cut: ${full}.` : "Couldn't check the manual's pages.");
  process.exit(1);
}
const out = join(root, "src-tauri/resources/manual/Digitify-Manual.pdf");
mkdirSync(dirname(out), { recursive: true });
// On Windows Edge hands the work to a browser process and returns before the file is written, so
// each file is waited for (newer than this run, its size settled) before the next step, and above
// all before the page it prints is deleted. Without it the old manual could stay in place.
const started = Date.now() - 2000;
const written = async (file, what) => {
  let last = -1;
  for (let tries = 0; tries < 160; tries++) {
    const size = existsSync(file) && statSync(file).mtimeMs >= started ? statSync(file).size : -1;
    if (size > 0 && size === last) return;
    last = size;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  console.error(`Edge didn't write the manual's ${what} (${file}). Close any headless Edge left running and try again.`);
  process.exit(1);
};
execFileSync(browser, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--generate-pdf-document-outline", "--virtual-time-budget=4000", `--user-data-dir=${join(work, "profile")}`, `--print-to-pdf=${out}`, pathToFileURL(page).href], { stdio: "inherit" });
await written(out, "PDF");
// Its own cover (D-150): book-shaped, 1200 × 1800, so Books shows it whole.
const coverPage = join(work, "cover.html");
writeFileSync(
  coverPage,
  readFileSync(join(root, "docs/manual/cover.html"), "utf8")
    // The font inline, so it's there before the picture is taken.
    .replaceAll("{{FONT}}", `data:font/woff2;base64,${readFileSync(join(root, "node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2")).toString("base64")}`)
    .replaceAll("{{VERSION}}", version)
    .replaceAll("{{EDITION}}", edition),
);
const cover = join(dirname(out), "Digitify-Manual-cover.png");
execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=600,900", "--force-device-scale-factor=2", "--run-all-compositor-stages-before-draw", "--virtual-time-budget=8000", `--user-data-dir=${join(work, "profile")}`, `--screenshot=${cover}`, pathToFileURL(coverPage).href], { stdio: "inherit" });
await written(cover, "cover");
// Edge may still be closing its profile: a few tries.
rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
console.log(`Manual (edition ${edition}, Digitify ${version}) written to ${out}`);
