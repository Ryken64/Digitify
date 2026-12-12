import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useRouterState } from "@tanstack/react-router";
import { ClipboardPaste, Globe, LoaderCircle, X } from "lucide-react";
import { api, errorText, type Category } from "../../lib/api";
import { useCollectionTree } from "../../lib/queries";
import { Dialog } from "../../components/common";

/** A picture pasted, waiting to be added (D-264). */
interface Pasted {
  key: string;
  /** The clipboard's own copy: a browser's still picture, or a file copied in a file manager. */
  file: File | null;
  /** The picture's web address, when it was copied from a page: its original is fetched from it. */
  url: string | null;
  /** What's shown for it here. */
  preview: string | null;
  gif: boolean;
}

/** No pictures yet: one array, so an open window isn't reset at each render. */
const NONE: Pasted[] = [];
const PICTURE = /\.(jpe?g|png|gif|webp|bmp|tiff?)$/i;
let counter = 0;

function webAddress(text: string): string | null {
  return /^https?:\/\//i.test(text) ? text : null;
}

/**
 * What a paste holds, as pictures (D-264). A browser's Copy image gives a still copy and, in its
 * HTML, the picture's address: one picture, fetched from that address. A file manager's copy gives
 * the files. A copied address of a picture gives that address. Text and the rest are left out.
 */
async function readPaste(data: DataTransfer): Promise<Pasted[]> {
  const files = [...data.files].filter((file) => file.type.startsWith("image/") || PICTURE.test(file.name));
  const html = data.getData("text/html");
  const sources = html ? [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("img")].map((img) => img.getAttribute("src") ?? "").filter(Boolean) : [];
  const web = sources.map(webAddress).filter((url): url is string => !!url);
  const text = data.getData("text/plain").trim();
  const make = (file: File | null, url: string | null): Pasted => ({
    key: `p${++counter}`,
    file,
    url,
    preview: url ?? (file ? URL.createObjectURL(file) : null),
    gif: file?.type === "image/gif" || /\.gif$/i.test(file?.name ?? "") || /\.gif(\?|#|$)/i.test(url ?? ""),
  });
  // A browser's copy: the still picture and the one address it came from.
  if (files.length === 1 && web.length === 1) return [make(files[0], web[0])];
  if (files.length > 0) return files.map((file) => make(file, null));
  if (web.length > 0) return web.map((url) => make(null, url));
  // Pictures in the HTML itself (data: addresses), with no file beside them.
  const inline = sources.filter((src) => /^data:image\//i.test(src));
  if (inline.length > 0) {
    const blobs = await Promise.all(inline.map((src) => fetch(src).then((r) => r.blob()).catch(() => null)));
    return blobs.filter((b): b is Blob => !!b).map((blob) => make(new File([blob], `image.${blob.type.split("/")[1] ?? "png"}`, { type: blob.type }), null));
  }
  const address = webAddress(text);
  if (address && !/\s/.test(address) && PICTURE.test(new URL(address).pathname)) return [make(null, address)];
  return [];
}

/**
 * Ctrl+V in a pictures category (D-264): what was copied opens in Paste pictures, without going
 * through Add. A paste into a field, or while a window is open, is left alone.
 */
export function PasteShortcut({ category }: { category: Category }) {
  const [initial, setInitial] = useState<Pasted[] | null>(null);
  // A picture dragged from a browser is taken here, and opens Paste pictures with it (D-264).
  useEffect(() => {
    void api.picturesDropReady(true).catch(() => {});
    const unlisten = listen<DroppedPicture>("pictures-dropped", ({ payload }) => {
      window.dispatchEvent(new CustomEvent<Pasted[]>(PICTURES_DROPPED, { detail: [fromCore(payload)] }));
    });
    const onDropped = (event: Event) => {
      // An open Paste pictures takes it into its list.
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      setInitial((event as CustomEvent<Pasted[]>).detail);
    };
    window.addEventListener(PICTURES_DROPPED, onDropped);
    return () => {
      void api.picturesDropReady(false).catch(() => {});
      void unlisten.then((stop) => stop());
      window.removeEventListener(PICTURES_DROPPED, onDropped);
    };
  }, []);
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (!event.clipboardData || !pasteIsForPage(event)) return;
      const data = event.clipboardData;
      event.preventDefault();
      void readPaste(data).then((found) => {
        if (found.length) setInitial(found);
      });
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);
  return <PastePicturesDialog open={initial != null} onOpenChange={(open) => !open && setInitial(null)} category={category} initial={initial ?? NONE} />;
}

/** Pictures dropped from a browser (D-264), as the page gets them: from the core on Windows. */
interface DroppedPicture {
  url: string | null;
  name: string | null;
  data: number[] | null;
}

/** Pictures dragged from a browser and dropped, for whichever window takes them (D-264). */
export const PICTURES_DROPPED = "digitify:pictures-dropped";

/** Web addresses dropped (Linux gives a dragged picture as its address), as pictures. */
export function droppedAddresses(urls: string[]): Pasted[] {
  return urls.map((url) => ({ key: `p${++counter}`, file: null, url, preview: url, gif: /\.gif(\?|#|$)/i.test(url) }));
}

function fromCore(found: DroppedPicture): Pasted {
  const file = found.data ? new File([new Uint8Array(found.data)], found.name ?? "image.png") : null;
  return {
    key: `p${++counter}`,
    file,
    url: found.url,
    preview: found.url ?? (file ? URL.createObjectURL(file) : null),
    gif: /\.gif$/i.test(found.name ?? "") || /\.gif(\?|#|$)/i.test(found.url ?? ""),
  };
}

/** A paste aimed at the page, not at a field being typed in. */
function pasteIsForPage(event: ClipboardEvent): boolean {
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) return false;
  return !document.querySelector("[role=dialog], [role=alertdialog]");
}

function stamp(): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `Pasted picture ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`;
}

/**
 * Pictures › Add › Paste pictures (D-264): Ctrl+V here as many times as you like, each picture or GIF
 * copied in a browser or a file manager joins the list; Add copies them into the category, as Add
 * files does. One copied from a page is fetched from its address, so a GIF stays animated.
 */
export function PastePicturesDialog({
  open,
  onOpenChange,
  category,
  initial = NONE,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: Category;
  initial?: Pasted[];
}) {
  const [items, setItems] = useState<Pasted[]>([]);
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nothing, setNothing] = useState(false);
  const seeded = useRef<Pasted[] | null>(null);
  // Pasted or dropped inside one of Pictures' collections (D-326, D-330): they go into it too. A
  // game's own isn't among them (Game media keeps it), so there they go into the category only.
  const opened = useRouterState({
    select: (state) => (state.location.pathname === `/library/${category.key}` ? Number((state.location.search as { collection?: unknown }).collection) || null : null),
  });
  const tree = useCollectionTree(open && opened != null ? category.key : null);
  const into = (opened != null && tree.data?.find((node) => node.id === opened)) || null;
  const collection = into?.id ?? null;

  useEffect(() => {
    if (open) {
      if (seeded.current !== initial) {
        seeded.current = initial;
        setItems(initial);
      }
      return;
    }
    seeded.current = null;
    setItems((current) => {
      if (current.length === 0) return current;
      for (const item of current) if (item.preview?.startsWith("blob:")) URL.revokeObjectURL(item.preview);
      return [];
    });
    setBusy(null);
    setError(null);
    setNothing(false);
  }, [open, initial]);

  // While open, every paste adds to the list.
  useEffect(() => {
    if (!open) return;
    const onPaste = (event: ClipboardEvent) => {
      if (!event.clipboardData || busy) return;
      event.preventDefault();
      void readPaste(event.clipboardData).then((found) => {
        setNothing(found.length === 0);
        if (found.length) setItems((current) => [...current, ...found]);
      });
    };
    document.addEventListener("paste", onPaste);
    // Pictures dropped from a browser join the list too.
    const onDropped = (event: Event) => {
      if (busy) return;
      setNothing(false);
      setItems((current) => [...current, ...(event as CustomEvent<Pasted[]>).detail]);
    };
    window.addEventListener(PICTURES_DROPPED, onDropped);
    return () => {
      document.removeEventListener("paste", onPaste);
      window.removeEventListener(PICTURES_DROPPED, onDropped);
    };
  }, [open, busy]);

  const add = async () => {
    setError(null);
    const paths: string[] = [];
    const failed: string[] = [];
    const fallback = stamp();
    setBusy({ done: 0, of: items.length });
    for (const [index, item] of items.entries()) {
      try {
        const copied = item.file ? new Uint8Array(await item.file.arrayBuffer()) : new Uint8Array();
        const name = item.file && !item.url ? item.file.name : null;
        paths.push(await api.picturesPaste(copied, item.url, name, items.length > 1 ? `${fallback} (${index + 1})` : fallback));
      } catch (reason) {
        failed.push(errorText(reason));
      }
      setBusy({ done: index + 1, of: items.length });
    }
    if (paths.length > 0) {
      try {
        await api.importStart(paths, "copy", category.key, null, collection);
      } catch (reason) {
        failed.push(errorText(reason));
      }
    }
    if (failed.length === 0) {
      onOpenChange(false);
      return;
    }
    // Keep what didn't come in, to try again; say why.
    setBusy(null);
    setError(failed.length === 1 ? failed[0] : `${failed.length} pictures couldn't be added: ${failed[0]}`);
    if (paths.length > 0) setItems([]);
  };

  const count = items.length;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      wide
      title={into ? `Paste pictures into ${into.name}, in ${category.name}` : `Paste pictures into ${category.name}`}
      description="Copy a picture or a GIF (in your browser, right-click it and choose Copy image), then press Ctrl+V here, or drag it here from the browser. As many as you like."
      footer={
        <>
          <button type="button" className="btn" disabled={!!busy} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={count === 0 || !!busy} onClick={() => void add()}>
            {busy ? (
              <>
                <LoaderCircle size={15} className="spin" /> Adding {busy.done} of {busy.of}…
              </>
            ) : count === 0 ? (
              "Add"
            ) : count === 1 ? (
              "Add 1 picture"
            ) : (
              `Add ${count} pictures`
            )}
          </button>
        </>
      }
    >
      <div className={`paste-zone${count ? " filled" : ""}`} aria-live="polite">
        {count === 0 ? (
          <div className="paste-hint">
            <ClipboardPaste size={34} strokeWidth={1.6} aria-hidden />
            <p>
              Press <kbd>Ctrl</kbd> + <kbd>V</kbd> to paste
            </p>
            <span className="muted">Pictures and GIFs copied from a web page come in as the original file, so a GIF stays animated.</span>
          </div>
        ) : (
          <ul className="paste-list">
            {items.map((item) => (
              <li key={item.key}>
                {item.preview ? (
                  <img
                    src={item.preview}
                    alt=""
                    draggable={false}
                    onError={(event) => {
                      // An address that won't show here: the clipboard's copy, if there is one.
                      const img = event.currentTarget;
                      if (item.file && !img.src.startsWith("blob:")) img.src = URL.createObjectURL(item.file);
                    }}
                  />
                ) : (
                  <Globe size={28} aria-hidden />
                )}
                {item.gif && <span className="paste-tag">GIF</span>}
                {item.url && (
                  <span className="paste-from" title={item.url}>
                    <Globe size={12} aria-hidden /> {new URL(item.url).hostname.replace(/^www\./, "")}
                  </span>
                )}
                <button type="button" className="icon-btn paste-remove" aria-label="Remove" title="Remove" disabled={!!busy} onClick={() => setItems((current) => current.filter((other) => other !== item))}>
                  <X size={15} />
                </button>
              </li>
            ))}
            <li className="paste-more" aria-hidden>
              <ClipboardPaste size={22} strokeWidth={1.6} />
              <span>Ctrl + V for more</span>
            </li>
          </ul>
        )}
      </div>
      {nothing && <p className="hint">That wasn't a picture. Copy a picture or a GIF, then paste it here.</p>}
      {error && <p className="dialog-error">{error}</p>}
    </Dialog>
  );
}
