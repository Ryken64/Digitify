import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Clapperboard, ExternalLink, Link2, LoaderCircle, Search, Server, Tv } from "lucide-react";
import { api, errorText, type FilmLink } from "../../lib/api";
import { libraryChanged } from "../../lib/queries";
import { Dialog, Field } from "../../components/common";

const SERVICES = ["Netflix", "Disney+", "Max", "Prime Video", "Apple TV+", "Crunchyroll", "Paramount+", "Hulu"];

function seasonsOf(link: FilmLink): number[] {
  return [...new Set(link.episodes.map((e) => e.season))].sort((a, b) => a - b);
}

/**
 * Movies & Series › Add › From a link (D-241): a streaming service's movie or series (a card that
 * opens it in the browser), or a movie or a series on a server on the local network (a network
 * copy, played here). Digitify reads the page once to fill in its details.
 */
export function FilmLinkDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<FilmLink | null>(null);
  const [title, setTitle] = useState("");
  const [series, setSeries] = useState(false);

  useEffect(() => {
    if (open) return;
    setUrl("");
    setLink(null);
    setError(null);
    setBusy(false);
  }, [open]);

  const look = async (text = url) => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    setLink(null);
    try {
      const found = await api.filmLinkInspect(text);
      setLink(found);
      setTitle(found.title);
      setSeries(found.series);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const fresh = link ? link.episodes.filter((e) => !e.existing).length : 0;
  const growing = !!link && link.existing != null && link.kind === "network" && link.series;
  const nothingNew = !!link && link.existing != null && (!growing || fresh === 0);

  const add = async () => {
    if (!link) return;
    setBusy(true);
    setError(null);
    try {
      const id = await api.filmLinkAdd({ ...link, title, series });
      libraryChanged(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["episodes", id] });
      void queryClient.invalidateQueries({ queryKey: ["item", id] });
      onOpenChange(false);
      void navigate({ to: "/item/$id", params: { id: String(id) } });
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };

  const seasons = link ? seasonsOf(link) : [];
  const addLabel = growing ? (fresh === 1 ? "Add 1 new episode" : `Add ${fresh} new episodes`) : "Add";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title="Add a movie or a series from a link"
      description="Digitify goes online only to read the link's page, once."
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          {link && nothingNew ? (
            <button type="button" className="btn btn-primary" onClick={() => {
              onOpenChange(false);
              void navigate({ to: "/item/$id", params: { id: String(link.existing) } });
            }}>
              Open it
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={!link || busy || !title.trim()} onClick={() => void add()}>
              {busy && link ? <LoaderCircle size={15} className="spin" /> : null} {addLabel}
            </button>
          )}
        </>
      }
    >
      {!link && (
        <div className="url-sites" aria-label="What this takes">
          <p>
            <strong>A streaming service's movie or series:</strong> it becomes a card in Movies & Series, and Play opens it in your browser, where you're signed in.
          </p>
          <div className="url-site-list">
            {SERVICES.map((site) => (
              <span key={site} className="chip">
                {site}
              </span>
            ))}
            <span className="muted">and more</span>
          </div>
          <p>
            <strong>A movie or a series on a server on your network</strong> (a NAS, a home media server): it plays here, in Digitify's player, while the server is on. A movie's page, a series' page with its episodes, or a link to a video file.
          </p>
        </div>
      )}
      <form
        className="url-row"
        onSubmit={(event) => {
          event.preventDefault();
          void look();
        }}
      >
        <label className="search-pill url-field">
          <Link2 size={16} aria-hidden />
          <input
            type="url"
            autoFocus
            placeholder="Paste a link to a movie or a series"
            aria-label="Link"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text").trim();
              if (pasted) {
                event.preventDefault();
                setUrl(pasted);
                void look(pasted);
              }
            }}
          />
        </label>
        <button type="submit" className="btn" disabled={busy || !url.trim()}>
          {busy && !link ? <LoaderCircle size={15} className="spin" /> : <Search size={15} />} Look up
        </button>
      </form>
      {error && <div className="dialog-error">{error}</div>}

      {link && (
        <>
          <div className="url-preview film-link-preview">
            {link.posterData ? <img src={link.posterData} alt="" className="url-thumb" /> : <span className="url-thumb" />}
            <div className="url-preview-text">
              <span className="eyebrow">
                {link.kind === "streaming" ? <ExternalLink size={13} aria-hidden /> : <Server size={13} aria-hidden />} {link.service} ·{" "}
                {link.kind === "streaming" ? "Opens in your browser" : "On your network"}
                {link.series && link.episodes.length > 0 && ` · ${seasons.length > 1 ? `${seasons.length} seasons · ` : ""}${link.episodes.length} episodes`}
              </span>
              <strong>{link.title || "Untitled"}</strong>
              {link.genre && <span className="muted">{link.genre}</span>}
              {link.description && <span className="hint film-link-about">{link.description}</span>}
            </div>
          </div>
          {link.existing != null && (
            <p className="hint url-note">
              {growing
                ? fresh > 0
                  ? `This series is already in Movies & Series: ${fresh === 1 ? "1 episode is" : `${fresh} episodes are`} new.`
                  : "This series is already in Movies & Series, with every episode."
                : "It's already in Movies & Series."}
            </p>
          )}
          {!nothingNew && !growing && (
            <div className="url-options">
              <Field label="Title" hint={!link.title && link.kind === "streaming" ? `${link.service} didn't share its title: write it here. Its picture can be set afterwards in Edit details.` : undefined}>
                <input className="input" value={title} maxLength={300} placeholder="The movie's or series' title" onChange={(event) => setTitle(event.target.value)} />
              </Field>
              {link.kind === "streaming" && (
                <Field label="It's" hint={link.sure ? undefined : `The link doesn't say; pick one.`}>
                  <div className="segmented" role="group" aria-label="It's">
                    <button type="button" aria-pressed={!series} onClick={() => setSeries(false)}>
                      <Clapperboard size={15} /> A movie
                    </button>
                    <button type="button" aria-pressed={series} onClick={() => setSeries(true)}>
                      <Tv size={15} /> A series
                    </button>
                  </div>
                </Field>
              )}
            </div>
          )}
          {link.kind === "network" && link.series && link.episodes.length > 0 && (
            <ul className="url-entries film-link-episodes">
              {link.episodes.map((episode) => (
                <li key={episode.url} className={episode.existing ? "off" : ""}>
                  <label>
                    <span className="url-entry-number" aria-hidden>
                      {seasons.length > 1 || episode.season !== 1 ? `S${episode.season} · ` : ""}E{episode.number}
                    </span>
                    <span className="url-entry-text">
                      <strong>{episode.title || `Episode ${episode.number}`}</strong>
                    </span>
                    {episode.existing && <span className="chip">In your library</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <p className="hint url-note">
            {link.kind === "streaming"
              ? `Digitify doesn't play ${link.service} itself: Play opens it in your browser. Mark it watched from its page or its ⋯.`
              : `It stays on ${link.service}: nothing is copied or changed there. It plays while ${link.service} is on and this computer is on its network.`}
          </p>
        </>
      )}
    </Dialog>
  );
}
