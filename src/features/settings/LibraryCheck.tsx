import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BackButton } from "../../components/BackButton";
import { Copy, FileWarning, FolderSearch, RefreshCw } from "lucide-react";
import { api, errorText, type CheckedFile, type DuplicateGroup } from "../../lib/api";
import { bytes, duration } from "../../lib/format";
import { plural } from "../../lib/format";
import { libraryChanged } from "../../lib/queries";
import { Cover } from "../../components/common";
import { useRelink } from "./LibraryTools";

function FileRow({ file }: { file: CheckedFile }) {
  return (
    <li className="check-file">
      <Link to="/item/$id" params={{ id: String(file.itemId) }} className="check-title" data-blip>
        {file.title}
      </Link>
      <span className="muted">
        {file.category}
        {file.size ? ` · ${bytes(file.size)}` : ""}
      </span>
      <span className="path" title={file.path}>
        {file.path}
      </span>
    </li>
  );
}

const KINDS: Record<DuplicateGroup["kind"], string> = { identical: "Same file", picture: "Same picture", song: "Same song" };

/** One group of the same thing (D-268): choose the one to keep, the others leave Digitify. */
function DuplicateSet({ group, onDone }: { group: DuplicateGroup; onDone: () => void }) {
  const [keep, setKeep] = useState(group.keep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = group.items.filter((_, index) => index !== keep);
  const name = `dupe-${group.items.map((d) => d.itemId).join("-")}`;
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const report = await api.itemRemove(
        others.map((d) => d.itemId),
        true,
      );
      if (report.errors.length) setError(`Removed, but some copies couldn't go to the Recycle Bin: ${report.errors.join("; ")}`);
      onDone();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="check-group dupe-group" role="radiogroup" aria-label={`${KINDS[group.kind]}: ${group.items[0].title}`}>
      <div className="dupe-head">
        <span className="dupe-kind">{KINDS[group.kind]}</span>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void remove()}>
          Keep the one chosen, remove {plural(others.length, "other")}
        </button>
      </div>
      <ul className="check-list">
        {group.items.map((dupe, index) => {
          const details = [
            dupe.category,
            dupe.width && dupe.height ? `${dupe.width} × ${dupe.height}` : null,
            dupe.durationMs ? duration(dupe.durationMs) : null,
            dupe.artist,
            dupe.size ? bytes(dupe.size) : null,
            dupe.managed ? "copy in the library" : null,
            dupe.missing ? "missing" : null,
          ].filter(Boolean);
          return (
            <li key={dupe.itemId} className="dupe-row" data-keep={index === keep || undefined}>
              <input type="radio" name={name} checked={index === keep} aria-label={`Keep ${dupe.title}`} onChange={() => setKeep(index)} />
              <div className="dupe-cover">
                <Cover item={{ title: dupe.title, coverKey: dupe.coverKey, handler: dupe.handler }} iconOnly />
              </div>
              <div className="dupe-text">
                <Link to="/item/$id" params={{ id: String(dupe.itemId) }} className="check-title" data-blip>
                  {dupe.title}
                </Link>
                <span className="muted">{details.join(" · ")}</span>
                <span className="path" title={dupe.path}>
                  {dupe.path}
                </span>
              </div>
              <span className={index === keep ? "dupe-tag keep" : "dupe-tag"}>{index === keep ? "Keep" : "Remove"}</span>
            </li>
          );
        })}
      </ul>
      {error && <p className="hint">{error}</p>}
    </div>
  );
}

/** Settings › Library check (D-057): files that can't be found, and the same thing more than once (D-268). */
export function LibraryCheckPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const check = useQuery({ queryKey: ["library-check"], queryFn: api.libraryCheck });
  const dupes = useQuery({ queryKey: ["library-duplicates"], queryFn: api.libraryDuplicates });
  const groups = dupes.data;
  const relink = useRelink();
  const data = check.data;
  return (
    <div className="page settings-page check-page">
      <BackButton fallback={() => void navigate({ to: "/settings", search: { tab: "library" } })} />
      <div className="page-header">
        <div className="title-row">
          <div>
            <h1 className="display">Library check</h1>
            <div className="count">Files that can't be found, and the same thing in the library more than once</div>
          </div>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" disabled={check.isFetching || dupes.isFetching} onClick={() => void Promise.all([check.refetch(), dupes.refetch()])}>
            <RefreshCw size={16} /> Check again
          </button>
        </div>
      </div>

      {/* On one screen, as Downloads & imports (D-276): each part's list scrolls on its own. */}
      <div className="check-board">
      <section className="panel">
        <div className="panel-head">
          <h2>
            <FileWarning size={18} /> Missing files {data && <span className="muted">({data.missing.length})</span>}
          </h2>
          {data && data.missing.length > 0 && (
            <button type="button" className="btn btn-sm" disabled={relink.busy} onClick={() => void relink.run()}>
              <FolderSearch size={15} /> Find moved files…
            </button>
          )}
        </div>
        {relink.message && <p className="hint">{relink.message}</p>}
        {!data ? (
          <p className="hint">Checking…</p>
        ) : data.missing.length === 0 ? (
          <p className="hint">Every file is where it was saved.</p>
        ) : (
          <>
            <p className="hint">
              These files aren't at their saved place: a drive may be unplugged, or they were moved, renamed or deleted. If they were moved, “Find moved files” looks for them by their
              content in a folder you choose. To take an item off the library, open it and choose Remove.
            </p>
            <ul className="check-list check-scroll">
              {data.missing.map((file) => (
                <FileRow key={`${file.itemId}:${file.path}`} file={file} />
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>
            <Copy size={18} /> Duplicates {groups && <span className="muted">({plural(groups.length, "group")})</span>}
          </h2>
        </div>
        {!groups ? (
          <p className="hint">{dupes.isError ? errorText(dupes.error) : "Looking for duplicates…"}</p>
        ) : groups.length === 0 ? (
          <p className="hint">Nothing is in the library more than once.</p>
        ) : (
          <>
            <p className="hint">
              Each group is the same thing more than once: the same file, the same picture at another size or in another format, or the same song in two files. Choose the one to keep;
              the others leave Digitify and their files stay where they are. A copy Digitify made in its own folder goes to the Recycle Bin.
            </p>
            <div className="check-scroll">
              {groups.map((group) => (
                <DuplicateSet
                  key={group.items.map((d) => d.itemId).join("-")}
                  group={group}
                  onDone={() => {
                    libraryChanged(queryClient);
                    void dupes.refetch();
                  }}
                />
              ))}
            </div>
          </>
        )}
      </section>
      </div>
    </div>
  );
}
