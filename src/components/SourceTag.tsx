import { BookOpen, BookOpenText, Clapperboard, Image, ImagePlay, Music, PanelsTopLeft, Tv, Video, Cloud } from "lucide-react";

/** The service an item was added from by link (D-029): its key, for its tag's color. */
export function sourceKey(service: string | null | undefined): "youtube" | "youtube-music" | "spotify" | "soundcloud" | undefined {
  switch (service) {
    case "YouTube":
      return "youtube";
    case "YouTube Music":
      return "youtube-music";
    case "Spotify":
      return "spotify";
    case "SoundCloud":
      return "soundcloud";
    default:
      return undefined;
  }
}

/**
 * A file's kind on its cover, top left: a picture's (D-178: GIF, JPG, PNG, WEBP…) and a video's in
 * Videos (D-179: MP4, MKV, WEBM, MOV…), from its file.
 */
export function FormatTag({ item }: { item: { handler?: string; category?: string | null; formats?: string[]; versions?: { format: string | null }[]; collection?: unknown } }) {
  const format = (item.formats?.[0] ?? item.versions?.find((v) => v.format)?.format ?? "").toLowerCase();
  // Music: a note and its format (MP3, FLAC…), as videos have theirs (D-183, D-184).
  if (item.handler === "audio" && !item.collection) {
    return (
      <span className="film-tag format-tag music-tag" data-kind="music" title="Music" aria-label={format ? `Music, ${format.toUpperCase()}` : "Music"}>
        <Music size={12} strokeWidth={2.8} aria-hidden />
        {format && format.toUpperCase()}
      </span>
    );
  }
  const picture = item.handler === "image";
  if ((!picture && item.category !== "videos") || item.collection) return null;
  if (!format) return null;
  const label = format === "jpeg" ? "JPG" : format === "tiff" ? "TIF" : format.toUpperCase();
  // One symbol per kind whatever the format, only the letters changing (D-184): a video's, a
  // picture's, and a GIF's own (it moves).
  const Icon = format === "gif" ? ImagePlay : picture ? Image : Video;
  return (
    <span className="film-tag format-tag" data-kind={format === "gif" ? "gif" : picture ? "picture" : "video"}>
      <Icon size={12} strokeWidth={2.6} aria-hidden />
      {label}
    </span>
  );
}

/**
 * Movie or Series on a cover in Movies & Series (D-174); Book, Comic or Manga in Books (D-183). A
 * Movies & Series link (D-241) says where it is too: "Movie · Netflix", "Series · dx-server".
 */
export function FilmTag({ item }: { item: { category?: string | null; kind?: string | null; collection?: unknown; metadata?: Record<string, unknown> | null; link?: string | null; source?: string | null } }) {
  if (item.category === "books" && !item.collection) {
    const kind = (item.kind ?? (item.metadata?.kind as string | undefined) ?? "book") as string;
    const label = kind === "comic" ? "Comic" : kind === "manga" ? "Manga" : "Book";
    // Each with its symbol (D-184), the same as in Books' filter row.
    const Icon = kind === "comic" ? PanelsTopLeft : kind === "manga" ? BookOpenText : BookOpen;
    return (
      <span className="film-tag" data-kind={kind === "comic" || kind === "manga" ? kind : "book"}>
        <Icon size={12} strokeWidth={2.6} aria-hidden />
        {label}
      </span>
    );
  }
  if (item.category !== "video" || item.collection) return null;
  const series = item.kind === "series";
  const where = item.link && item.source ? item.source : null;
  return (
    <span
      className="film-tag"
      data-kind={series ? "series" : "movie"}
      data-link={item.link ?? undefined}
      title={where ? (item.link === "streaming" ? `On ${where}: opens in your browser` : `A network copy on ${where}: plays here while it's on`) : undefined}
    >
      {series ? <Tv size={12} strokeWidth={2.6} aria-hidden /> : <Clapperboard size={12} strokeWidth={2.6} aria-hidden />}
      {series ? "Series" : "Movie"}
      {where && <span className="film-tag-where">· {where}</span>}
    </span>
  );
}

/** The service's name on a cover, in its color. */
export function SourceTag({ service, online = false, link = null }: { service: string | null | undefined; online?: boolean; link?: string | null }) {
  // A Movies & Series link (D-241) says where it is in its Movie or Series tag.
  if (link) return null;
  const key = sourceKey(service);
  if (!key && !online) return null;
  // Online (D-185): the cloud inside the tag that says where it's from, at the top left where the
  // other kind tags are (it was a cloud of its own at the top right, the service at the bottom).
  return (
    <span className="source-tag" data-source={key ?? "web"} title={online ? `Online: plays in ${service ?? "its site"}'s player and needs a connection` : undefined}>
      {online && <Cloud size={12} strokeWidth={2.8} aria-label="Online" />}
      {service ?? "Online"}
    </span>
  );
}
