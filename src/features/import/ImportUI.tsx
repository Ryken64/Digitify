import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Download, TriangleAlert } from "lucide-react";
import { api, type FilmsChoice, type ImportMode } from "../../lib/api";
import { plural } from "../../lib/format";
import { refusal, useImporter } from "../../lib/importer";
import { usePreferences } from "../../lib/preferences";
import { useCategories } from "../../lib/queries";
import { Dialog, Field } from "../../components/common";

/** Confirms what to import and how: reference files in place, or copy them into the library. */
export function ImportReviewDialog() {
  const importer = useImporter();
  const { preferences, update } = usePreferences();
  const categories = useCategories();
  const [mode, setMode] = useState<ImportMode>("reference");
  const [category, setCategory] = useState("");
  // Files dropped while a category is open go into it (D-125).
  const location = useRouterState({ select: (state) => state.location.pathname });
  const openCategory = location.startsWith("/library/") ? decodeURIComponent(location.slice("/library/".length).split("/")[0]) : null;
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const paths = importer.pending ?? [];
  // Movies & Series asks what the videos are (D-229), as From Videos does: each one a movie, or a
  // series' episodes (a new series, or one already there).
  const films = category === "video";
  const guess = useQuery({ queryKey: ["films-guess", paths], queryFn: () => api.filmsGuess(paths), enabled: films && paths.length > 0, staleTime: Infinity });
  const allSeries = useQuery({ queryKey: ["films-series"], queryFn: api.filmsSeries, enabled: films });
  const [asSeries, setAsSeries] = useState(false);
  const [target, setTarget] = useState<"new" | number>("new");
  const [seriesName, setSeriesName] = useState("");
  const [season, setSeason] = useState(1);
  useEffect(() => {
    setAsSeries(false);
    setTarget("new");
    setSeriesName("");
    setSeason(1);
  }, [importer.pending]);
  // Files named as episodes (Show S01E02) start as that series' episodes: the one already there, or a new one by that name.
  useEffect(() => {
    const found = guess.data;
    if (!found?.episodes) return;
    setAsSeries(true);
    const existing = found.series ? allSeries.data?.find((s) => s.title.toLowerCase() === found.series!.toLowerCase()) : undefined;
    setTarget(existing ? existing.id : "new");
    setSeriesName(found.series ?? "");
  }, [guess.data, allSeries.data]);
  const existing = typeof target === "number" ? allSeries.data?.find((s) => s.id === target) : undefined;
  useEffect(() => {
    if (!guess.data?.episodes) setSeason(existing ? existing.lastSeason : 1);
  }, [existing, guess.data]);
  const seriesReady = !films || !asSeries || target !== "new" || seriesName.trim().length > 0;
  const choice: FilmsChoice | null = films
    ? { series: asSeries ? { existing: target === "new" ? null : target, name: target === "new" ? seriesName.trim() : null, season } : null }
    : null;

  useEffect(() => {
    if (importer.pending) {
      setMode(preferences.importMode === "copy" ? "copy" : "reference");
      setRemember(preferences.importMode !== "ask");
      setCategory(importer.pendingCategory?.key ?? (categories.data?.some((c) => c.key === openCategory) ? openCategory! : ""));
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importer.pending, preferences.importMode]);

  const names = paths.map((path) => path.split(/[\\/]/).filter(Boolean).pop() ?? path);
  const submit = async () => {
    setBusy(true);
    update({ importMode: remember ? mode : "ask" });
    if (!category) return;
    await importer.start(mode, category, choice);
    setBusy(false);
  };

  return (
    <Dialog
      open={importer.pending !== null}
      onOpenChange={(open) => !open && importer.closeReview()}
      title={importer.pendingCategory ? `Add to ${importer.pendingCollection ? importer.pendingCollection.name : importer.pendingCategory.name}` : "Import into your library"}
      description={`${paths.length === 1 ? "1 item" : `${paths.length} items`} selected: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}. Only what the category holds is added; anything else is left out.${importer.pendingCategory?.handler === "audio" || categories.data?.find((c) => c.key === category)?.handler === "audio" ? " Videos keep their sound, as MP3s in the library folder; the videos stay as they are." : ""}`}
      footer={
        <>
          <button type="button" className="btn" onClick={importer.closeReview}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !category || !seriesReady} onClick={() => void submit()}>
            <Download size={16} /> Import
          </button>
        </>
      }
    >
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        <legend className="eyebrow" style={{ marginBottom: 10 }}>
          Where the files live
        </legend>
        <label className="choice">
          <input type="radio" name="mode" checked={mode === "reference"} onChange={() => setMode("reference")} />
          <span>
            <strong>Keep files where they are</strong>
            <span className="hint">Digitify remembers their location. Nothing is copied or moved.</span>
          </span>
        </label>
        <label className="choice">
          <input type="radio" name="mode" checked={mode === "copy"} onChange={() => setMode("copy")} />
          <span>
            <strong>Copy into the library folder</strong>
            <span className="hint">A copy goes into your library's media folder. The originals stay untouched.</span>
          </span>
        </label>
      </fieldset>
      {/* Each category takes its own kind of media (D-125): the one it was added from, or one picked here. */}
      {importer.pendingCategory ? (
        <p className="import-into">
          Into <strong>{importer.pendingCategory.name}</strong>
          {importer.pendingCollection && (
            <>
              , in its collection <strong>{importer.pendingCollection.name}</strong> (what's there already goes into it too, not added twice)
            </>
          )}
        </p>
      ) : (
        <Field label="Category" hint="What the files are added to. Only what it holds is added (pictures to Pictures, videos to Videos or Movies & Series…).">
          <select className="select" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="" disabled>
              Choose a category
            </option>
            {categories.data
              ?.filter((c) => !c.isHidden)
              .map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
      )}
      {films && (
        <>
          <Field label="They become">
            <div className="segmented" role="group" aria-label="They become">
              <button type="button" aria-pressed={!asSeries} onClick={() => setAsSeries(false)}>
                Each one a movie
              </button>
              <button type="button" aria-pressed={asSeries} onClick={() => setAsSeries(true)}>
                A series' episodes
              </button>
            </div>
          </Field>
          {asSeries && (
            <>
              <Field label="Series">
                <select className="input" value={target === "new" ? "new" : String(target)} onChange={(event) => setTarget(event.target.value === "new" ? "new" : Number(event.target.value))}>
                  <option value="new">A new series</option>
                  {allSeries.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({plural(s.episodes, "episode")})
                    </option>
                  ))}
                </select>
              </Field>
              {target === "new" && (
                <Field label="Name">
                  <input className="input" value={seriesName} maxLength={200} placeholder="The series' name" onChange={(event) => setSeriesName(event.target.value)} />
                </Field>
              )}
              {guess.data?.episodes ? (
                <p className="hint">Their names say their seasons and episodes (S01E02…): each goes to its season, in that order.</p>
              ) : (
                <Field label="Season" hint={existing ? "Its episodes are numbered on from the last one in that season, in the files' order." : "Its episodes are numbered from 1, in the files' order."}>
                  <input className="input from-videos-season" type="number" min={0} max={999} value={season} onChange={(event) => setSeason(Math.max(0, Math.min(999, Number(event.target.value) || 0)))} />
                </Field>
              )}
            </>
          )}
        </>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
        Use this choice by default next time
      </label>
      {importer.error && <div className="dialog-error">{importer.error}</div>}
    </Dialog>
  );
}

/**
 * Files dragged over the window (D-228): where they'd go and whether they can. Only a Library
 * category takes them, and only what it holds; a drop it won't take says why, for a moment.
 */
export function DropOverlay() {
  const { drop, dropError } = useImporter();
  return (
    <>
      {drop && (
        <div className={`drop-overlay ${drop.state}`}>
          <div>
            {drop.state === "ok" || drop.state === "checking" ? <Download size={32} aria-hidden /> : <Ban size={32} aria-hidden />}
            {drop.state === "ok" ? (
              <span>Drop to add to {drop.collection ? `${drop.collection.name}, in ${drop.category?.name}` : drop.category?.name}</span>
            ) : drop.state === "checking" ? (
              <span>Looking at what's for {drop.category?.name}…</span>
            ) : (
              <span>{refusal(drop).replace(" Nothing was added.", "")}</span>
            )}
          </div>
        </div>
      )}
      {dropError && (
        <div className="busy-indicator copy-note failed" role="alert">
          <TriangleAlert size={16} aria-hidden /> {dropError}
        </div>
      )}
    </>
  );
}
