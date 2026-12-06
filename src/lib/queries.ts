import { usePreferences } from "./preferences";
import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { api, type ItemCard, type QueryParams } from "./api";

export const keys = {
  status: ["status"] as const,
  categories: ["categories"] as const,
  dashboard: ["dashboard"] as const,
  item: (id: number) => ["item", id] as const,
  collections: (category: string, parent: number | null) => ["collections", category, parent] as const,
  collectionTree: (category: string) => ["collection-tree", category] as const,
};

export const useAppStatus = () => useQuery({ queryKey: keys.status, queryFn: api.appStatus, staleTime: Infinity });
export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: api.categories });
export const useDashboard = () => useQuery({ queryKey: keys.dashboard, queryFn: api.dashboard });
export const useItem = (id: number, enabled = true) => useQuery({ queryKey: keys.item(id), queryFn: () => api.item(id), enabled });
export const useCollections = (category: string, parent: number | null, enabled = true) =>
  useQuery({ queryKey: keys.collections(category, parent), queryFn: () => api.collections(category, parent), enabled });
export const useCollectionTree = (category: string | null) =>
  useQuery({ queryKey: keys.collectionTree(category ?? ""), queryFn: () => api.collectionTree(category!), enabled: !!category });

// Library version: bumps whenever the library changes, so paged views reload their pages.
let libraryVersion = 0;
const versionListeners = new Set<() => void>();
const subscribeVersion = (listener: () => void) => {
  versionListeners.add(listener);
  return () => versionListeners.delete(listener);
};

export function useLibraryVersion(): number {
  return useSyncExternalStore(subscribeVersion, () => libraryVersion);
}

/** Call after any change to the library (own edits or `library-changed` events from the core). */
export function libraryChanged(queryClient: QueryClient) {
  libraryVersion++;
  versionListeners.forEach((listener) => listener());
  for (const queryKey of [keys.categories, keys.dashboard, ["item"], ["collections"], ["collection-tree"], ["collection-items"], ["online-count"], ["tracks"], ["artists"], ["playlists"], ["episodes"], ["series"], ["chapters"], ["stats"], ["blurb"], ["shapes"], ["aspects"]]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * Call after any change to a playlist (D-185): its card, its songs, and which playlists each song is
 * in all refresh at once, wherever they show (before, each change refreshed some of them only).
 */
export function playlistsChanged(queryClient: QueryClient) {
  for (const queryKey of [["playlists"], ["tracks"], ["track-playlists"], ["artists"]]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** Listens for changes made in the background (imports, missing-file checks). */
export function useLibraryEvents() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const unlisten = listen("library-changed", () => libraryChanged(queryClient));
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, [queryClient]);
}

const PAGE_SIZE = 200;

/** Loads result pages on demand as rows scroll into view (random access for virtualized views). */
export class PageCache {
  private pages = new Map<number, ItemCard[]>();
  private pending = new Set<number>();
  private readonly params: Omit<QueryParams, "offset" | "limit">;
  private readonly onChange: () => void;
  /** The same view's pages from before the library changed, shown until this one has its own
   *  (D-185): emptied at once, the covers blinked out and back after every change, a favorite too. */
  private stale: Map<number, ItemCard[]> | null;

  constructor(params: Omit<QueryParams, "offset" | "limit">, onChange: () => void, previous?: PageCache) {
    this.params = params;
    this.onChange = onChange;
    this.stale = previous ? new Map([...(previous.stale ?? []), ...previous.pages]) : null;
  }

  get(index: number): ItemCard | undefined {
    const page = Math.floor(index / PAGE_SIZE);
    return (this.pages.get(page) ?? this.stale?.get(page))?.[index % PAGE_SIZE];
  }

  ensure(first: number, last: number): void {
    for (let page = Math.floor(first / PAGE_SIZE); page <= Math.floor(last / PAGE_SIZE); page++) {
      if (!this.pages.has(page) && !this.pending.has(page)) {
        this.load(page).catch((error) => console.error("page load failed", error));
      }
    }
  }

  /** Loads one page; resolves with the total number of matching items. */
  async load(page: number): Promise<number> {
    this.pending.add(page);
    try {
      const result = await api.query({ ...this.params, offset: page * PAGE_SIZE, limit: PAGE_SIZE });
      this.pages.set(page, result.items);
      this.stale?.delete(page);
      this.onChange();
      return result.total;
    } finally {
      this.pending.delete(page);
    }
  }
}

export function usePagedItems(params: Omit<QueryParams, "offset" | "limit">) {
  const version = useLibraryVersion();
  const signature = JSON.stringify(params);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A new cache per query and per library version; `signature` stands in for `params`.
  // After a change to the library the same view keeps its pages on screen until the new ones are in.
  const last = useRef<{ signature: string; cache: PageCache } | null>(null);
  const cache = useMemo(
    () => new PageCache(JSON.parse(signature), rerender, last.current?.signature === signature ? last.current.cache : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature, version],
  );
  last.current = { signature, cache };

  useEffect(() => {
    let alive = true;
    setError(null);
    cache.load(0).then(
      (count) => alive && setTotal(count),
      (reason) => alive && setError(String(reason)),
    );
    return () => {
      alive = false;
    };
  }, [cache]);

  return { cache, total, error };
}

/**
 * The Library section the Library buttons open (D-075): the one opened last, as Arcade does, or the
 * first category when that one is gone (or is Everything with Everything turned off, D-074).
 */
export function useLibraryScope(): string {
  const categories = useCategories();
  const { preferences } = usePreferences();
  const visible = categories.data?.filter((c) => !c.isHidden).map((c) => c.key) ?? [];
  const last = preferences.libraryScope;
  const valid = !!last && (visible.includes(last) || (last === "all" && preferences.showEverything));
  // Everything, when shown, comes first (D-189), so Library starts there; else the first category.
  return valid ? last! : preferences.showEverything ? "all" : (visible[0] ?? "pictures");
}
