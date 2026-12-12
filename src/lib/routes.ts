import { api } from "./api";
import type { Handler, QueryParams } from "./api";

/** What says where an item opens: its kind, and for a video whether it has a file here to play. */
interface Opened {
  handler: Handler | string;
  category?: string;
  hasDigital?: boolean;
  online?: boolean;
  missing?: boolean;
}

/** Pictures, Videos and Music opening on their page first (D-324), from Settings › Library. */
export interface DetailsFirst {
  pictures: boolean;
  videos: boolean;
  music: boolean;
}
let detailsFirst: DetailsFirst = { pictures: false, videos: false, music: false };
/** Set by the preferences as they change, so every link to an item follows Settings. */
export function setDetailsFirst(value: DetailsFirst) {
  detailsFirst = value;
}

/**
 * Where an item opens: photos straight in the image viewer (D-033), a video of Videos with its file
 * here straight in the player (D-312), and a song with its file here straight playing, on Now playing
 * (D-323), each with Details for its page; everything else, Movies & Series included, on its page. A
 * video or song online only or missing opens its page, and so does each of the three when Settings
 * says its page comes first (D-324).
 */
export function itemPath(item: Opened): "/view/$id" | "/watch/$id" | "/play/$id" | "/item/$id" {
  const here = item.hasDigital !== false && !item.online && !item.missing;
  if (item.handler === "image" && !detailsFirst.pictures) return "/view/$id";
  if (item.handler === "video" && item.category === "videos" && item.hasDigital && here && !detailsFirst.videos) return "/watch/$id";
  if (item.handler === "audio" && here && !detailsFirst.music) return "/play/$id";
  return "/item/$id";
}

/**
 * The library view something was opened from (its category, collection, filter and sort), so
 * previous and next follow what was on screen: photos in the viewer (D-033), videos in the player
 * and the songs queued after one played from its page (D-091). Set by every library view as it shows.
 */
export const photoContext: { params: Omit<QueryParams, "offset" | "limit"> | null } = { params: null };

/**
 * The items of `handler` in the view something was opened from, in its order, when `id` is among
 * them (D-091); otherwise null. `withFiles` leaves out online items, which no player here plays
 * (D-140). `category`, the item's own, keeps a view of everything to that category (D-185): from
 * Everything, a video's next is the next video, never a movie or a series.
 */
export async function viewList(id: number, handler: Handler, withFiles = false, category?: string | null): Promise<number[] | null> {
  if (!photoContext.params) return null;
  const ids = await api.queryIds({
    ...photoContext.params,
    ...(category && !photoContext.params.category ? { category } : {}),
    handler,
    ...(withFiles ? { ownership: "digital" as const } : {}),
  });
  return ids.includes(id) ? ids : null;
}
