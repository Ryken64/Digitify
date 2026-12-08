import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import { motionAllowed } from "../reader/chrome";
import { Popover } from "radix-ui";
import { BookOpen, BookOpenText, Clapperboard, PanelsTopLeft, Tv, Cloud, Server, Dices, HardDrive, Layers, GalleryHorizontalEnd, GripVertical, LayoutGrid, LayoutList, LibraryBig, List, ListChecks, Paintbrush, Play, Plus, RefreshCw, Search, Shuffle } from "lucide-react";
import { api, errorText, type ItemCard, type Ownership, type QueryParams, type SortKey } from "../../lib/api";
import { plural } from "../../lib/format";
import { photoContext } from "../../lib/routes";
import { GridDragProvider, moved } from "../../lib/gridDrag";
import { coverShapeOf, usePreferences, type Layout, cardSizeOf, cardSizeChange, sizeKeyOf } from "../../lib/preferences";
import { usePlayAndShow } from "../music/playAndShow";
import { shuffled } from "../music/Tracks";
import { libraryChanged, useCollections, usePagedItems, type PageCache } from "../../lib/queries";
import { actionFor } from "../../lib/shortcuts";
import { SelectionProvider, useSelection, useSelectionState } from "../../lib/selection";
import { AddMenu } from "../../components/AddMenu";
import { CategoryStrip } from "../../components/CategoryStrip";
import { useArrival } from "../../lib/arrival";
import { useGlide } from "../../lib/glide";
import { CardSizeSlider } from "../../components/common";
import { collectionCard } from "../../components/CollectionCard";
import { SHELF_LOOKS, ShelfLookPicker } from "../../components/ShelfLookPicker";
import { BulkBar } from "./BulkBar";
import { ArrangeDialog } from "./ArrangeDialog";
import { type CardSource, type ViewSection } from "./views/shared";
import { GridView } from "./views/GridView";
import { ListView } from "./views/ListView";
import { ShelfView } from "./views/ShelfView";
import { DetailedView } from "./views/DetailedView";
import { CarouselView } from "./views/CarouselView";

/** A view's collections (D-030) first, then the query's items. */
/**
 * A view's cards: its collections, each at its place (first by default; anywhere among the items in
 * a custom order, D-036), and its items filling the other places in order.
 */
class LedSource implements CardSource {
  private readonly at: Map<number, ItemCard>;
  /** The collections' places, in order. */
  readonly slots: number[];
  constructor(
    lead: ItemCard[],
    places: Map<number, number> | null,
    private readonly items: PageCache | null,
  ) {
    const placed = lead.map((card, i) => [places?.get(card.id) ?? i, card] as const).sort((a, b) => a[0] - b[0]);
    // Places must be distinct and in reach; anything odd falls back to the next free place.
    const at = new Map<number, ItemCard>();
    for (const [place, card] of placed) {
      let p = Math.max(0, place);
      while (at.has(p)) p++;
      at.set(p, card);
    }
    this.at = at;
    this.slots = [...at.keys()].sort((a, b) => a - b);
  }
  /** How many collections stand before `index`. */
  private before(index: number): number {
    let lo = 0;
    let hi = this.slots.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.slots[mid] < index) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  get(index: number): ItemCard | undefined {
    return this.at.get(index) ?? this.items?.get(index - this.before(index));
  }
  ensure(first: number, last: number): void {
    if (!this.items) return;
    const from = Math.max(0, first - this.before(first));
    const to = last - this.before(last + 1);
    if (to >= from) this.items.ensure(from, to);
  }
}

/**
 * Names the covers that are in view (and only those: ones scrolled out of sight would fly in over
 * the toolbar). Called before and after a layout change; the names are cleared once it's done.
 */
function nameCovers() {
  const area = document.querySelector<HTMLElement>(".library-view .view-scroll, .library-view .carousel-stage")?.getBoundingClientRect();
  document.querySelectorAll<HTMLElement>("[data-vt]").forEach((element) => {
    const r = element.getBoundingClientRect();
    const inView = !!area && r.width > 0 && r.bottom > area.top && r.top < area.bottom && r.right > area.left && r.left < area.right;
    element.style.viewTransitionName = inView ? `cover-${element.dataset.vt}` : "";
  });
}
function clearCoverNames() {
  document.querySelectorAll<HTMLElement>("[data-vt]").forEach((element) => (element.style.viewTransitionName = ""));
  document.querySelectorAll<HTMLElement>(".library-view .view-scroll, .library-view .carousel").forEach((element) => (element.style.viewTransitionName = ""));
}

/**
 * Into or out of the carousel the covers don't fly to their places (D-185): its big middle cover
 * and slanted sides stretched them across the window. The view as a whole changes instead: the old
 * one fades back, the new one rises a little into place (`library-body`, in the styles).
 */
function nameBody() {
  document.querySelectorAll<HTMLElement>(".library-view .view-scroll, .library-view .carousel").forEach((element) => (element.style.viewTransitionName = "library-body"));
}

const CUSTOM_SORT = { value: "custom" as SortKey, label: "Custom order" };

const SORTS: { value: SortKey; label: string }[] = [
  { value: "title", label: "Title" },
  { value: "added", label: "Recently added" },
  { value: "year", label: "Year" },
  { value: "creator", label: "Creator" },
  { value: "rating", label: "Your rating" },
];

/** For photos (D-033): by the date they were taken. */
const TAKEN_SORTS: { value: SortKey; label: string }[] = [
  { value: "takenDesc", label: "Date taken: Newest First" },
  { value: "takenAsc", label: "Date taken: Oldest First" },
];

/** For views that can hold music and video; items without a known length come last. */
const DURATION_SORTS: { value: SortKey; label: string }[] = [
  { value: "durationAsc", label: "Duration: Shortest First" },
  { value: "durationDesc", label: "Duration: Longest First" },
];

/** Play and Shuffle for a music view's tracks, in the view's order. */
/** The last count shown, so a new category's tools don't flicker while its own arrives (D-183). */
let lastToolTotal: number | null = null;
/** Whether the last view had something for Surprise me, kept while the next one's count arrives. */
let lastSurprise = false;

function PlayAll({ params }: { params: Omit<QueryParams, "offset" | "limit"> }) {
  const playAndShow = usePlayAndShow();
  const [error, setError] = useState<string | null>(null);
  const start = async (mix: boolean) => {
    setError(null);
    try {
      const items = await api.queryIds(params);
      const tracks = (await api.musicTracks({ items })).map((track) => track.id);
      if (tracks.length) await playAndShow(mix ? shuffled(tracks) : tracks, 0);
    } catch (reason) {
      setError(String(reason));
    }
  };
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => void start(false)}>
        <Play size={16} fill="currentColor" /> Play
      </button>
      <button type="button" className="btn" onClick={() => void start(true)}>
        <Shuffle size={16} /> Shuffle
      </button>
      {error && <span className="hint">{error}</span>}
    </>
  );
}

/** All, what has files in the library, and (in Music and Videos) what was added from a link and plays online (D-029). */
type Filter = Ownership | "";
/** The filter's choices, each with its symbol (D-122): everything, what's on this computer, what plays online. */
const OWNERSHIP: { value: Filter; label: string; icon: typeof Layers }[] = [
  { value: "", label: "All", icon: Layers },
  { value: "digital", label: "Digital", icon: HardDrive },
  { value: "online", label: "Online", icon: Cloud },
];

/**
 * Surprise me (D-163): something from what this view shows, at random, opened on its page; what you
 * haven't finished (not started or under way) first, and not the one it just picked.
 */
function SurpriseButton({ base }: { base: Omit<QueryParams, "offset" | "limit"> }) {
  const navigate = useNavigate();
  const last = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const surprise = async () => {
    setBusy(true);
    try {
      const unfinished = (await Promise.all([api.queryIds({ ...base, progress: "unstarted" }), api.queryIds({ ...base, progress: "inProgress" })])).flat();
      let pool = unfinished.length > 0 ? unfinished : await api.queryIds(base);
      if (pool.length > 1) pool = pool.filter((id) => id !== last.current);
      if (pool.length === 0) return;
      const id = pool[Math.floor(Math.random() * pool.length)];
      last.current = id;
      void navigate({ to: "/item/$id", params: { id: String(id) } });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="btn btn-sm surprise-btn" disabled={busy} title="Surprise me: something from here you haven't finished, at random" onClick={() => void surprise()}>
      <Dices size={15} /> Surprise me
    </button>
  );
}

/** Whether each of Library's header buttons was shown in the view before (a tab rebuilds the view). */
const slotShown = new Map<string, boolean>();

/**
 * A button of Library's header that stays in its place when it has nothing to do there, faded out
 * (D-227). A new tab or category draws a new header: one that was shown in the view before and isn't
 * now fades out (and the other way in) instead of being simply gone.
 */
function HeadSlot({ name, shown, children }: { name: string; shown: boolean; children: ReactNode }) {
  const [entry] = useState(() => {
    const was = slotShown.get(name);
    return was === undefined || was === shown ? "" : shown ? " slot-in" : " slot-out";
  });
  const [first] = useState(shown);
  useEffect(() => {
    slotShown.set(name, shown);
  }, [name, shown]);
  return (
    <div className={`head-slot${shown ? "" : " off"}${shown === first ? entry : ""}`} aria-hidden={!shown || undefined}>
      {children}
    </div>
  );
}

/** The "Select" toggle; Ctrl+A selects everything and Esc stops selecting. */
function SelectToggle({ base, collections, itemsShown }: { base: Omit<QueryParams, "offset" | "limit">; collections: number[]; itemsShown: boolean }) {
  const selection = useSelection();
  useEffect(() => {
    if (!selection?.active) return;
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [role=dialog]");
      if (typing) return;
      const action = actionFor(event, "library");
      if (action === "library.stopSelecting") selection.stop();
      if (action === "library.selectAll") {
        event.preventDefault();
        // Everything shown: the collections (negative ids) and the items.
        void (itemsShown ? api.queryIds(base) : Promise.resolve([] as number[])).then((ids) => selection.set([...collections, ...ids]), () => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection, base, collections, itemsShown]);
  if (!selection) return null;
  return (
    <button type="button" className="btn btn-sm" aria-pressed={selection.active} onClick={selection.active ? selection.stop : selection.start}>
      <ListChecks size={15} /> {selection.active ? "Selecting" : "Select"}
    </button>
  );
}

/**
 * Library's Refresh (D-216): the category (or the whole library) looked at as it is on disk now:
 * new files in its watched folders, files gone or back, and files changed where they are read again.
 * What it found shows under the button for a while.
 */
function RefreshButton({ category }: { category: string | null }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 9000);
    return () => window.clearTimeout(timer);
  }, [note]);
  const run = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await api.libraryRefresh(category);
      const parts = [
        r.newFiles ? `${plural(r.newFiles, "new file")} coming in` : null,
        r.updated ? `${plural(r.updated, "item")} updated` : null,
        r.found ? `${plural(r.found, "file")} back` : null,
        r.missing ? `${plural(r.missing, "file")} missing` : null,
        r.failed ? `${plural(r.failed, "file")} couldn't be read` : null,
      ].filter(Boolean);
      setNote(parts.length ? parts.join(" · ") : "Everything is up to date");
    } catch (reason) {
      setNote(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="refresh-wrap">
      <button type="button" className="btn" disabled={busy} title="Look again for new, changed and missing files" onClick={() => void run()}>
        <RefreshCw size={16} className={busy ? "spin" : undefined} /> Refresh
      </button>
      {note && (
        <span className="refresh-note" role="status">
          {note}
        </span>
      )}
    </span>
  );
}

/** The kinds a category's filter row offers (D-183, D-184), each with its symbol as the ownership filter has. */
const BOOK_KINDS: [string, string, typeof Layers][] = [
  ["", "All", Layers],
  ["book", "Books", BookOpen],
  ["comic", "Comics", PanelsTopLeft],
  ["manga", "Manga", BookOpenText],
];
/** Movies & Series in one row: what it is, then where it plays (D-242). */
const FILM_KINDS: [string, string, typeof Layers][] = [
  ["", "All", Layers],
  ["movie", "Movies", Clapperboard],
  ["series", "Series", Tv],
  ["digital", "Digital", HardDrive],
  ["streaming", "Online", Cloud],
  ["network", "Server", Server],
];
const FILM_PLACES = ["digital", "streaming", "network"];

/** A browsable, virtualized view of library items with layout, sort and ownership filters. */
export function LibraryView({
  viewKey,
  base,
  title,
  eyebrow,
  icon,
  description,
  actions,
  prelude,
  titleExtra,
  tabs,
  mode = "items",
  beforeItems,
  square,
  handler,
  collections,
  empty,
  back,
  sets,
  sizeApart,
}: {
  /** Whether its Size is its own, apart from its media's (D-245): the Collections tab's, and Music's Playlists'. */
  sizeApart?: boolean;
  /**
   * Music's playlists or artists (D-185), shown as the collections are, in every view: the cards,
   * whether they're still coming, what to call them, and their own sorts (by name, by songs…).
   */
  sets?: { cards: ItemCard[]; loading: boolean; noun: [string, string]; sorts: { value: string; label: string }[]; sort: string; onSort: (sort: string) => void };
  /** A Back above everything, for views opened from another (D-138). */
  back?: ReactNode;
  viewKey: string;
  base: Omit<QueryParams, "offset" | "limit">;
  title: string;
  eyebrow?: ReactNode;
  icon?: ReactNode;
  description?: string | null;
  /** Extra buttons next to "Add" (tag or collection actions). */
  actions?: ReactNode;
  /** Shown between the header and the toolbar. */
  prelude?: ReactNode;
  /** Shown beside the title. */
  titleExtra?: ReactNode;
  /** The view's tabs (D-094): a category's Media · Collections · Favorites, or Music's tabs. */
  tabs?: ReactNode;
  /** Items, or the category's collections alone (its Collections tab, D-094). */
  mode?: "items" | "collections";
  /** Shown under the toolbar, above the items (a category's collections). */
  beforeItems?: ReactNode;
  square?: boolean;
  /** The kind of media of a category's view, for its usual cover shape. */
  handler?: string;
  /** A category (or collection) whose collections lead its items, and can be shown alone. */
  collections?: { category: string; parent: number | null };
  empty: ReactNode;
}) {
  const { preferences, update } = usePreferences();
  // The title slides in when it changes, not when the same title is redrawn (Music's tabs, D-045).
  const titleArriving = useArrival(`title:${title}`);
  // The filter and the layout buttons slide to their place in a new category instead of jumping (D-096).
  const ownershipRef = useGlide<HTMLDivElement>("library-filter");
  const kindRef = useGlide<HTMLDivElement>("library-filter");
  const layoutRef = useGlide<HTMLDivElement>("library-layout");
  // "Find in this view" (D-041, like Arcade's search): narrows the view by words; the search page
  // has its own.
  const [find, setFind] = useState("");
  const [finding, setFinding] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setFinding(find.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [find]);
  useEffect(() => setFind(""), [viewKey]);
  // Layout and the filter are shared by every view unless Settings says otherwise.
  const shared = preferences.syncViews ? "*" : viewKey;
  const other = preferences.syncViews ? viewKey : "*";
  const layout: Layout = preferences.layouts[shared] ?? preferences.layouts[other] ?? "grid";
  // "Online" is offered where links are imported to: Music and Videos.
  const withOnline = handler === "audio" || base.category === "videos";
  // Everything mixes them all, online media among them: it comes last there too, below a line (D-189).
  // Favorites too, now that online videos and films can be favorites (D-247).
  const everything = !base.category && base.collection == null && !base.search;
  // Photos are all on this computer, and collections have no copies: no filter there (D-094).
  // The filter is for where links are imported to (Music and Videos): elsewhere everything is on this
  // computer, so there's nothing to tell apart (D-098).
  // Videos' Favorites and collections have it too (D-249), now that online videos go in both; Music's
  // Favorites none (online music is never a favorite), nor its playlists (they aren't this view).
  const filters = !withOnline || mode === "collections" || ((base.favorites || base.collection != null) && handler === "audio") ? [] : OWNERSHIP;
  // Inside a collection the filter starts at "All" every time and isn't remembered (D-043).
  const inCollection = base.collection != null;
  const [collectionFilter, setCollectionFilter] = useState<Filter>("");
  useEffect(() => setCollectionFilter(""), [viewKey]);
  const remembered: Filter = inCollection ? collectionFilter : (preferences.ownership[shared] ?? preferences.ownership[other] ?? "");
  const filter: Filter = filters.some((option) => option.value === remembered) ? remembered : "";
  const ownership: Ownership | "" = filter;
  // The sort is remembered per view; a custom order belongs to its view too.
  const orderKey = base.search
    ? null
    : base.collection != null
      ? `collection:${base.collection}`
      : base.favorites
        ? "favorites"
        : (base.category ?? "all");
  // A view of books or comics alone has nothing to time.
  const timed =
    handler === "image"
      ? [...TAKEN_SORTS, ...SORTS.filter((s) => s.value !== "creator")]
      : handler !== "book" && handler !== "comic"
        ? [...SORTS, ...DURATION_SORTS, ...(base.category ? [] : TAKEN_SORTS)]
        : SORTS;
  const sorts = base.search ? timed : [...timed, CUSTOM_SORT];
  const [searchSort, setSearchSort] = useState<SortKey | "">("");
  const saved = orderKey ? preferences.sorts[orderKey] : undefined;
  const sort: SortKey | "" = base.search ? searchSort : saved && sorts.some((s) => s.value === saved) ? saved : handler === "image" ? "takenDesc" : "title";
  const setSort = (next: SortKey | "") => {
    if (!orderKey) setSearchSort(next);
    else if (next) update((current) => ({ sorts: { ...current.sorts, [orderKey]: next } }));
  };
  // Books: every kind, or books, comics or manga only (D-183).
  // Books' and Movies & Series' kinds (D-183, D-184).
  const kinds = mode === "collections" ? null : base.category === "books" ? BOOK_KINDS : base.category === "video" ? FILM_KINDS : null;
  const kindFilter = !kinds ? "" : base.category === "books" ? preferences.booksKind : preferences.filmsKind;
  const setKind = (value: string) =>
    base.category === "books" ? update({ booksKind: value as typeof preferences.booksKind }) : update({ filmsKind: value as typeof preferences.filmsKind });
  // Movies & Series' row holds both what an item is and where it plays (D-242).
  const films = kinds === FILM_KINDS;
  const filmPlace = films && FILM_PLACES.includes(kindFilter) ? (kindFilter as Ownership) : "";
  const kind = filmPlace ? "" : kindFilter;
  const params = { ...base, ...(finding && !base.search ? { search: finding } : {}), sort: sort || null, ownership: filmPlace || ownership || null, custom: sort === "custom" ? orderKey : null, kind: kind || null, ...(everything ? { onlineLast: true } : {}) };
  // The image viewer steps through what this view shows (D-033).
  photoContext.params = params;
  const { cache, total: itemTotal, error } = usePagedItems(params);
  // Collections show in their own tab, never mixed with the items (D-094).
  const onlyCollections = (mode === "collections" && !!collections) || !!sets;
  // The Collections tab (Music's Playlists) has a size of its own; a collection opened is sized as
  // its media (D-245).
  const sizeKey = sizeKeyOf(base, sizeApart ?? onlyCollections);
  const level = useCollections(collections?.category ?? "", collections?.parent ?? null, onlyCollections && !sets);
  const leadCards = useMemo(
    () =>
      sets
        ? sets.cards.filter((card) => !finding || card.title.toLowerCase().includes(finding.toLowerCase()))
        : onlyCollections && collections
          ? (level.data?.children ?? []).map((c) => collectionCard(c, collections.category))
          : [],
    [collections, filter, level.data, sets, finding],
  );
  // In a custom order, collections stand where they were put among the items (D-036).
  const slotsQuery = useQuery({
    queryKey: ["custom-slots", params, leadCards.map((c) => c.id)],
    queryFn: () => api.customOrderSlots(params, leadCards.map((c) => c.id)),
    enabled: sort === "custom" && !!orderKey && leadCards.length > 0 && !onlyCollections,
  });
  const places = useMemo(() => (sort === "custom" && !onlyCollections && slotsQuery.data ? new Map(slotsQuery.data) : null), [sort, onlyCollections, slotsQuery.data]);
  const source = useMemo(() => new LedSource(leadCards, places, onlyCollections ? null : cache), [leadCards, places, onlyCollections, cache]);
  const waiting = sets ? sets.loading : itemTotal == null || (onlyCollections && !level.data);
  const total = waiting ? null : leadCards.length + (onlyCollections ? 0 : (itemTotal ?? 0));
  // Music and Videos under All: the online items come last, below a line (D-183).
  const onlineLast = (withOnline || everything) && filter === "" && sort !== "custom" && !base.search && !finding && !onlyCollections;
  // Movies & Series under All, Movies or Series: the copies on your network, then the streaming
  // services', each below a line (D-242).
  const filmsLast = films && !filmPlace && sort !== "custom" && !base.search && !finding && !onlyCollections;
  // How many go below each line, in one count for both (D-252).
  const counts = useQuery({
    queryKey: ["section-counts", params],
    queryFn: () => api.sectionCounts(params),
    enabled: onlineLast || filmsLast,
  });
  const sections = useMemo((): ViewSection[] | null => {
    if (itemTotal == null) return null;
    if (onlineLast && counts.data?.online) {
      const from = itemTotal - counts.data.online;
      // What's on this computer has its line too, above it (D-247); the online media's says just
      // Online, in Music and Videos as everywhere (D-248).
      return from > 0 ? [{ from: 0, label: "Digital", icon: "digital" }, { from, label: "Online", icon: "online" }] : null;
    }
    if (filmsLast && counts.data) {
      const { network, streaming } = counts.data;
      const every: (ViewSection & { count: number })[] = [
        { from: 0, count: itemTotal - streaming - network, label: "Digital", icon: "digital" },
        { from: itemTotal - streaming - network, count: network, label: "Server", icon: "server" },
        { from: itemTotal - streaming, count: streaming, label: "Online", icon: "online" },
      ];
      const parts = every.filter((part) => part.count > 0);
      // Lines only where the view holds more than one part (D-247: the files' own too).
      return parts.length > 1 ? parts.map(({ from, label, icon }) => ({ from, label, icon })) : null;
    }
    return null;
  }, [itemTotal, onlineLast, filmsLast, counts.data]);
  // The tools beside the categories (Surprise me, Select, Play all) stay while the next category's
  // count arrives, instead of vanishing and coming back (D-183).
  if (total != null) lastToolTotal = total;
  const toolTotal = total ?? lastToolTotal;
  // Surprise me only where there's something to pick; while a view's count is on its way it stays as
  // it was, rather than taking the last view's count (a collections count in Favorites, D-227).
  const surprising = onlyCollections ? false : total == null ? lastSurprise : total > 0;
  if (total != null || onlyCollections) lastSurprise = surprising;
  const lead = leadCards.length;
  const selection = useSelectionState(source);
  // Entrance animations play for a moment after the view, filter or sort changes, not while scrolling.
  // A layout change has its own transition (each cover flies to its new place), so the covers don't
  // also pop in then (D-096).
  const stageKey = `${viewKey}:${filter}:${kindFilter}:${sort}:${finding}`;
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    setEntering(true);
    const timer = window.setTimeout(() => setEntering(false), 1100);
    return () => window.clearTimeout(timer);
  }, [stageKey]);
  const shape = coverShapeOf({ handler: handler ?? "book", category: base.category }, preferences.coverShapes);
  const arrangeable = !!orderKey && sort === "custom" && !finding;
  // In a custom order, covers can be dragged straight to a new place (not in the carousel, which
  // drags to turn, nor while selecting).
  const queryClient = useQueryClient();
  const cardDrag = useMemo(
    () =>
      arrangeable && !selection.active && layout !== "carousel"
        ? {
            onDrop: (dragged: number, target: number, after: boolean) => {
              void (async () => {
                // Items and collections in one order (D-036): the collections at their places.
                const items = await api.queryIds(params);
                const combined: number[] = [];
                const places = new Map(source.slots.map((slot) => [slot, source.get(slot)!.id] as const));
                let next = 0;
                for (let i = 0; i < items.length + places.size; i++) combined.push(places.get(i) ?? items[next++]);
                await api.customOrderSet(orderKey!, moved(combined.filter((id) => id !== undefined), dragged, target, after));
                libraryChanged(queryClient);
                void queryClient.invalidateQueries({ queryKey: ["custom-slots"] });
              })();
            },
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arrangeable, selection.active, layout, orderKey, JSON.stringify(params), queryClient, source],
  );
  const [arranging, setArranging] = useState(false);

  // Switching layouts moves each cover from its old place to its new one (a view transition).
  const setLayout = (next: Layout) => {
    const apply = () => update((current) => ({ layouts: { ...current.layouts, [shared]: next } }));
    if (next === layout || !document.startViewTransition || !motionAllowed()) return apply();
    const name = next === "carousel" || layout === "carousel" ? nameBody : nameCovers;
    name();
    const transition = document.startViewTransition(() => {
      flushSync(apply);
      name();
    });
    void transition.finished.finally(clearCoverNames);
  };
  const setOwnership = (next: Filter) => (inCollection ? setCollectionFilter(next) : update((current) => ({ ownership: { ...current.ownership, [shared]: next } })));
  const [materials, setMaterials] = useState(false);

  return (
    <SelectionProvider value={selection}>
      <GridDragProvider value={cardDrag}>
      <div className={`library-view${selection.active ? " selecting" : ""}${cardDrag ? " arranging-in-place" : ""}`}>
        <div style={{ padding: "16px 40px 0" }}>
          {back}
          {/* Surprise me, Select and Refresh at the Library header's right, where Arcade has
              Refresh, Collections and Configuration (D-225); Select is there even in an empty view. */}
          <CategoryStrip
            actions={
              <>
                {/* Each keeps its place where it has nothing to do, faded out, so the others don't move
                    as the view changes (D-227). */}
                <HeadSlot name="surprise" shown={surprising}>
                  <SurpriseButton base={params} />
                </HeadSlot>
                <HeadSlot name="select" shown={!sets}>
                  <SelectToggle base={params} collections={leadCards.map((c) => c.id)} itemsShown={!onlyCollections} />
                </HeadSlot>
                <HeadSlot name="refresh" shown={!base.search && !sets}>
                  <RefreshButton category={base.category ?? null} />
                </HeadSlot>
              </>
            }
            tools={
              <>
              {!base.search && (
                <label className="arcade-search view-find">
                  <Search size={15} aria-hidden />
                  <input type="search" placeholder="Find in this view" value={find} onChange={(event) => setFind(event.target.value)} aria-label="Find in this view" />
                </label>
              )}
              {layout !== "list" && layout !== "carousel" && (
                <label className="arcade-size">
                  <span>Size</span>
                  <CardSizeSlider value={cardSizeOf(preferences, sizeKey)} onChange={(size) => update((current) => cardSizeChange(current, sizeKey, size))} />
                </label>
              )}
              <label className="arcade-sort">
                <span>Sort</span>
                <select value={sets ? sets.sort : sort} onChange={(event) => (sets ? sets.onSort(event.target.value) : setSort(event.target.value as SortKey | ""))}>
                  {base.search && <option value="">Best match</option>}
                  {(sets ? sets.sorts : sorts).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              </>
            }
          />
          <div className="page-header">
            <div className={`title-row${titleArriving ? " arriving" : ""}`}>
              {icon && <span className="title-badge">{icon}</span>}
              <div>
                {eyebrow && <div className="eyebrow">{eyebrow}</div>}
                {/* Music's tabs go on the title's line, so the count under it can't push them (D-046). */}
                <div className="title-line">
                  <h1 className="display">{title}</h1>
                  {titleExtra}
                </div>
                <div className="count">
                  {sets
                    ? sets.loading
                      ? " "
                      : `${lead.toLocaleString()} ${lead === 1 ? sets.noun[0] : sets.noun[1]}`
                    : itemTotal == null
                      ? " "
                      : onlyCollections
                        ? `${lead.toLocaleString()} ${lead === 1 ? "collection" : "collections"}`
                        : `${itemTotal.toLocaleString()} ${itemTotal === 1 ? "item" : "items"}`}
                  {!onlyCollections && lead > 0 && ` · ${lead.toLocaleString()} ${lead === 1 ? "collection" : "collections"}`}
                  {description && <span className="view-description"> · {description}</span>}
                </div>
              </div>
            </div>
            <div className="header-actions">
              {handler === "audio" && toolTotal != null && toolTotal > 0 && !sets && <PlayAll params={params} />}
              {actions}
              <AddMenu align="end" category={base.category ?? null}>
                <button type="button" className="btn btn-primary">
                  <Plus size={17} strokeWidth={2.6} /> Add
                </button>
              </AddMenu>
            </div>
          </div>
          {prelude}
          <div className="toolbar arcade-toolbar">
            {tabs}
            {kinds && (
              <div ref={kindRef} className="segmented" role="group" aria-label="Kind">
                {kinds.map(([value, label, Icon]) => (
                  <button key={value} type="button" aria-pressed={kindFilter === value} onClick={() => setKind(value)}>
                    <Icon size={15} aria-hidden /> {label}
                  </button>
                ))}
              </div>
            )}
            {filters.length > 0 && (
            <div ref={ownershipRef} className="segmented" role="group" aria-label="Ownership">
              {filters.map((option) => (
                <button key={option.value} type="button" aria-pressed={filter === option.value} onClick={() => setOwnership(option.value)}>
                  <option.icon size={15} aria-hidden /> {option.label}
                </button>
              ))}
            </div>
            )}
            <div ref={layoutRef} className="segmented layout-switch" role="group" aria-label="Layout">
              {(
                [
                  ["grid", "Grid", LayoutGrid],
                  ["shelf", "Shelf", LibraryBig],
                  ["list", "List", List],
                  ["detailed", "Detailed", LayoutList],
                  ["carousel", "Carousel", GalleryHorizontalEnd],
                ] as const
              ).map(([value, label, Icon]) => (
                <button key={value} type="button" aria-pressed={layout === value} aria-label={label} title={label} onClick={() => setLayout(value)}>
                  <Icon size={16} aria-hidden />
                  {layout === value && <span className="layout-name">{label}</span>}
                </button>
              ))}
            </div>
            {layout === "shelf" && (
              <>
                <div className="segmented" role="group" aria-label="Shelf style">
                  {(["covers", "spines"] as const).map((style) => (
                    <button key={style} type="button" aria-pressed={preferences.shelfStyle === style} onClick={() => update({ shelfStyle: style })}>
                      {style === "covers" ? "Covers" : "Spines"}
                    </button>
                  ))}
                </div>
                <Popover.Root open={materials} onOpenChange={setMaterials}>
                  <Popover.Trigger asChild>
                    <button type="button" className="btn btn-sm" aria-label="Shelf material" title="Shelf material">
                      <Paintbrush size={15} /> {SHELF_LOOKS.find((look) => look.value === preferences.shelfLook)?.name}
                    </button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content className="menu shelf-look-menu" align="end" sideOffset={8} collisionPadding={16}>
                      <ShelfLookPicker onPick={() => setMaterials(false)} />
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              </>
            )}
            {arrangeable && total != null && total > 1 && (
              <button type="button" className="btn btn-sm" onClick={() => setArranging(true)}>
                <GripVertical size={15} /> Arrange…
              </button>
            )}
          </div>
        </div>
        {beforeItems && <div className="before-items">{beforeItems}</div>}
        {error && <div className="notice danger" style={{ margin: "0 40px" }}>{error}</div>}
        {/* A new view, filter or sort comes in with its items rising into place (D-030). */}
        <div className={`view-stage${entering ? " entering" : ""}`} key={stageKey}>
        {total === 0 ? (
          <div style={{ padding: "8px 40px" }}>{empty}</div>
        ) : total != null && layout === "list" ? (
          <ListView cache={source} total={total} lead={lead} slots={source.slots} square={!!square} shape={shape} params={params} sizeKey={sizeKey} sections={sections} leadAspect={sets ? 1 : undefined} />
        ) : total != null && layout === "shelf" ? (
          <ShelfView cache={source} total={total} lead={lead} slots={source.slots} square={!!square} shape={shape} params={params} sizeKey={sizeKey} sections={sections} leadAspect={sets ? 1 : undefined} />
        ) : total != null && layout === "detailed" ? (
          <DetailedView cache={source} total={total} lead={lead} slots={source.slots} square={!!square} shape={shape} params={params} sizeKey={sizeKey} sections={sections} leadAspect={sets ? 1 : undefined} />
        ) : total != null && layout === "carousel" ? (
          <CarouselView cache={source} total={total} lead={lead} slots={source.slots} square={!!square} shape={shape} params={params} sizeKey={sizeKey} sections={sections} leadAspect={sets ? 1 : undefined} />
        ) : total != null ? (
          <GridView cache={source} total={total} lead={lead} slots={source.slots} square={!!square} shape={shape} params={params} sizeKey={sizeKey} sections={sections} leadAspect={sets ? 1 : undefined} />
        ) : null}
        </div>
        {arranging && orderKey && (
          <ArrangeDialog
            base={{ ...base, ownership: null }}
            view={orderKey}
            title={title}
            onClose={() => setArranging(false)}
          />
        )}
        {itemTotal != null && <BulkBar base={params} total={onlyCollections ? lead : itemTotal + lead} collections={leadCards.map((c) => c.id)} itemsShown={!onlyCollections} />}
      </div>
      </GridDragProvider>
    </SelectionProvider>
  );
}
