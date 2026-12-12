import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { api, errorText, type Category, type FilmsChoice, type ImportMode, type ImportProgress } from "./api";
import { useCategories } from "./queries";
import { PICTURES_DROPPED, droppedAddresses } from "../features/pictures/PastePictures";

/**
 * Files dragged over the window (D-228): they can go only into the Library category open, and only
 * what it holds. `nowhere`: no category is open; `checking`: being looked at; `refused`: some of
 * them it doesn't hold (`refused` names them); `ok`: all of them can go in.
 */
interface DropState {
  state: "nowhere" | "checking" | "ok" | "refused";
  category: Category | null;
  /** The collection open in it (D-326), which what's dropped goes into too; not a game's own. */
  collection: DropCollection | null;
  refused: string[];
}

/** A collection files are dropped into (D-326). */
export interface DropCollection {
  id: number;
  name: string;
}

interface ImporterContext {
  /** Paths waiting for confirmation in the import dialog. */
  pending: string[] | null;
  /** The category they go into (D-125): the one they were added from, or none yet (dropped files). */
  pendingCategory: Category | null;
  /** The collection they go into too (D-326): dropped inside one. */
  pendingCollection: DropCollection | null;
  jobs: ImportProgress[];
  /** Files being dragged over the window, and whether they can be dropped (D-228). */
  drop: DropState | null;
  /** Why the last drop wasn't taken, for a moment. */
  dropError: string | null;
  error: string | null;
  pickFiles: (category?: Category | null) => Promise<void>;
  pickFolder: (category?: Category | null) => Promise<void>;
  review: (paths: string[], category?: Category | null) => void;
  closeReview: () => void;
  start: (mode: ImportMode, category: string | null, films?: FilmsChoice | null) => Promise<void>;
  cancel: (jobId: number) => void;
  dismiss: (jobId: number) => void;
}

const Context = createContext<ImporterContext | null>(null);

/** The kinds of file each kind of category takes (D-125), for the file picker. */
const KINDS: Record<string, string[]> = {
  book: ["epub", "pdf", "mobi", "azw3", "azw", "fb2"],
  comic: ["cbz", "cbr", "cb7", "cbt", "pdf", "zip", "rar", "7z"],
  image: ["jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "avif"],
  video: ["mp4", "m4v", "mkv", "mov", "avi", "webm", "wmv", "mpg", "mpeg", "ts", "m2ts"],
  audio: ["mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "wma", "aiff", "ape", "wv"],
};

function fileFilter(category: Category | null | undefined) {
  // Music takes videos too: their sound becomes an MP3 (D-132).
  // Books holds comics and manga too (D-183).
  const kinds =
    category?.handler === "audio" ? [...KINDS.audio, ...KINDS.video] : category?.handler === "book" ? [...KINDS.book, ...KINDS.comic] : category ? KINDS[category.handler] : undefined;
  const extensions = kinds ?? [...new Set(Object.values(KINDS).flat())];
  return { name: category ? category.name : "Media", extensions };
}

/** The names refused, as a sentence: "a.pdf", "a.pdf and b.txt", "a.pdf, b.txt and 3 more". */
function listed(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/** Why a drop isn't taken, said where the drop would go. */
export function refusal(drop: DropState): string {
  if (drop.state === "nowhere") return "Open a category in the Library to add files there by dropping them.";
  const name = drop.category?.name ?? "This category";
  return `${name} doesn't hold ${listed(drop.refused)}. Nothing was added.`;
}

export function ImporterProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const [pending, setPendingPaths] = useState<string[] | null>(null);
  const [pendingCategory, setPendingCategory] = useState<Category | null>(null);
  const [pendingCollection, setPendingCollection] = useState<DropCollection | null>(null);
  const setPending = useCallback((paths: string[] | null, category: Category | null = null, collection: DropCollection | null = null) => {
    setPendingPaths(paths);
    setPendingCategory(category);
    setPendingCollection(collection);
  }, []);
  const [jobs, setJobs] = useState<ImportProgress[]>([]);
  const [drop, setDrop] = useState<DropState | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The category open in the Library, read when files are dragged in (D-228): /library/<its key>,
  // not Everything or Favorites, which hold every kind.
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const openCollection = useRouterState({ select: (state) => Number((state.location.search as { collection?: unknown }).collection) || null });
  const categories = useCategories();
  const here = useRef<Category | null>(null);
  const scope = pathname.startsWith("/library/") ? decodeURIComponent(pathname.slice("/library/".length).split("/")[0]) : null;
  here.current = (scope && categories.data?.find((c) => c.key === scope)) || null;
  // Inside one of its collections (D-326): ?collection=<id> on the category's page.
  const inside = useRef<number | null>(null);
  inside.current = here.current ? openCollection : null;
  useEffect(() => {
    if (!dropError) return;
    const timer = window.setTimeout(() => setDropError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [dropError]);

  useEffect(() => {
    const unlisten = listen<ImportProgress>("import-progress", ({ payload }) => {
      setJobs((current) => {
        const others = current.filter((job) => job.jobId !== payload.jobId);
        return [...others, payload].sort((a, b) => a.jobId - b.jobId);
      });
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  // Files and folders dropped on a Library category go into it, as Add files and Add a folder add
  // them (D-228); anywhere else, or something the category doesn't hold, isn't taken.
  useEffect(() => {
    if (!enabled) return;
    // The look at what's being dragged, kept for the drop.
    let check: Promise<DropState> | null = null;
    // The collection open, by its name; a game's own isn't among them (Game media keeps it), so
    // what's dropped there goes into the category only.
    const collectionOf = (category: Category, id: number | null): Promise<DropCollection | null> =>
      id == null
        ? Promise.resolve(null)
        : api.collectionTree(category.key).then(
            (tree) => tree.find((node) => node.id === id) ?? null,
            () => null,
          ).then((node) => (node ? { id: node.id, name: node.name } : null));
    const look = (paths: string[]): Promise<DropState> => {
      const category = here.current;
      if (!category) return Promise.resolve({ state: "nowhere", category: null, collection: null, refused: [] });
      return Promise.all([api.importDropCheck(paths, category.key), collectionOf(category, inside.current)]).then(
        ([refused, collection]): DropState => ({ state: refused.length ? "refused" : "ok", category, collection, refused }),
        (): DropState => ({ state: "refused", category, collection: null, refused: paths.map((p) => p.split(/[\\/]/).filter(Boolean).pop() ?? p) }),
      );
    };
    // A picture dragged from a browser comes as its web address on Linux (D-264): Pictures takes it.
    const web = (paths: string[]) => paths.length > 0 && paths.every((path) => /^https?:\/\//i.test(path));
    let fromBrowser = false;
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      const { type } = event.payload;
      if (type === "enter" && web(event.payload.paths)) {
        fromBrowser = true;
        return;
      }
      if (fromBrowser) {
        if (type === "drop" && here.current?.handler === "image") {
          window.dispatchEvent(new CustomEvent(PICTURES_DROPPED, { detail: droppedAddresses(event.payload.paths) }));
        } else if (type === "drop") {
          setDropError("Pictures from a web page can be dropped on Pictures.");
        }
        if (type === "drop" || type === "leave") fromBrowser = false;
        return;
      }
      if (type === "enter") {
        setDropError(null);
        const paths = event.payload.paths;
        setDrop({ state: here.current ? "checking" : "nowhere", category: here.current, collection: null, refused: [] });
        const mine = (check = look(paths));
        void mine.then((result) => {
          if (check === mine) setDrop((current) => (current ? result : current));
        });
      } else if (type === "leave") {
        check = null;
        setDrop(null);
      } else if (type === "drop") {
        const paths = event.payload.paths;
        const pending = check ?? look(paths);
        check = null;
        setDrop(null);
        void pending.then((result) => {
          if (result.state === "ok" && result.category && paths.length > 0) setPending(paths, result.category, result.collection);
          else setDropError(refusal(result));
        });
      }
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, [enabled, setPending]);

  const pickFiles = useCallback(async (category?: Category | null) => {
    const selected = await open({ multiple: true, directory: false, filters: [fileFilter(category)], title: category ? `Add to ${category.name}` : "Import files" });
    const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
    if (paths.length) setPending(paths, category ?? null);
  }, [setPending]);

  const pickFolder = useCallback(async (category?: Category | null) => {
    const selected = await open({ multiple: true, directory: true, title: category ? `Add a folder to ${category.name}` : "Import folders" });
    const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
    if (paths.length) setPending(paths, category ?? null);
  }, [setPending]);

  const start = useCallback(
    async (mode: ImportMode, category: string | null, films: FilmsChoice | null = null) => {
      if (!pending) return;
      setError(null);
      try {
        // Into the collection it was dropped in too, while it's still that collection's category.
        const into = pendingCollection && category === pendingCategory?.key ? pendingCollection.id : null;
        await api.importStart(pending, mode, category, films, into);
        setPending(null);
      } catch (reason) {
        setError(errorText(reason));
      }
    },
    [pending, pendingCategory, pendingCollection, setPending],
  );

  const value = useMemo<ImporterContext>(
    () => ({
      pending,
      pendingCategory,
      pendingCollection,
      jobs,
      drop,
      dropError,
      error,
      pickFiles,
      pickFolder,
      review: (paths: string[], category?: Category | null) => setPending(paths, category ?? null),
      closeReview: () => {
        setPending(null);
        setError(null);
      },
      start,
      cancel: (jobId) => void api.importCancel(jobId),
      dismiss: (jobId) => setJobs((current) => current.filter((job) => job.jobId !== jobId)),
    }),
    [pending, pendingCategory, pendingCollection, jobs, drop, dropError, error, pickFiles, pickFolder, start, setPending],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useImporter(): ImporterContext {
  const context = useContext(Context);
  if (!context) throw new Error("useImporter must be used inside ImporterProvider");
  return context;
}
