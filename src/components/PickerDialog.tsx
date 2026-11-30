import { useEffect, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Check, Search } from "lucide-react";
import { errorText } from "../lib/api";
import { Cover, Dialog, type CoverSource } from "./common";

const ROW = 56;

/** One row of a picker: what it is, its cover, its two lines, and anything at its end (a duration). */
export interface PickRow {
  id: number;
  cover: CoverSource;
  title: string;
  sub: string;
  end?: ReactNode;
}

/**
 * Picks things into a list (D-185, D-187), as a playlist's Add music and a collection's Add media
 * both do: found by words (after a pause in typing), with their covers, those already in it ticked
 * (*In …*). Ticking adds, unticking takes one out (*Taking out*), *Pick all* takes in what isn't in
 * it yet, and Save does both. Each use says where its rows come from and how to save.
 */
export function PickerDialog({
  open,
  onOpenChange,
  title,
  description,
  placeholder,
  rows,
  loading,
  inside,
  insideLabel,
  addLabel,
  empty,
  onQuery,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  placeholder: string;
  rows: PickRow[];
  loading: boolean;
  /** What's in the list already, ticked. */
  inside: Set<number>;
  /** "In playlist", "In collection". */
  insideLabel: string;
  /** The save button when nothing comes out: "Add to playlist". */
  addLabel: string;
  /** What shows with no rows, for what was typed. */
  empty: (query: string) => string;
  /** The words to find, once typing pauses. */
  onQuery: (query: string) => void;
  onSave: (picked: number[], dropped: number[]) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [dropped, setDropped] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const list = open ? rows : [];
  // The list sits in a dialog that's still opening on the first render, so it starts from a size
  // instead of waiting to be measured (it used to stay blank until something was typed).
  const virtual = useVirtualizer({ count: list.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 10, initialRect: { width: 640, height: 480 } });
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => virtual.measure());
    return () => cancelAnimationFrame(frame);
  }, [open, list.length, virtual]);
  useEffect(() => {
    if (!open) return;
    setSearch("");
    setQuery("");
    setPicked([]);
    setDropped([]);
    setError(null);
  }, [open]);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => onQuery(query), [query, onQuery]);

  const flip = (setList: typeof setPicked, id: number) => setList((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  // One already in unticks (to come out); any other ticks (to go in). None goes in twice.
  const toggle = (id: number) => (inside.has(id) ? flip(setDropped, id) : flip(setPicked, id));
  const shown = list.map((row) => row.id).filter((id) => !inside.has(id));
  const allShown = shown.length > 0 && shown.every((id) => picked.includes(id));
  const save = async () => {
    setBusy(true);
    try {
      await onSave(picked, dropped);
      onOpenChange(false);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const status = [picked.length ? `${picked.length} to add` : "", dropped.length ? `${dropped.length} to take out` : ""].filter(Boolean).join(" · ");

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      wide
      footer={
        <>
          <span className="add-music-count" role="status">
            {status || " "}
          </span>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={(!picked.length && !dropped.length) || busy} onClick={() => void save()}>
            {dropped.length ? "Save" : addLabel}
          </button>
        </>
      }
    >
      <div className="add-music-head">
        <label className="search-pill add-music-search">
          <Search size={16} aria-hidden />
          <input type="search" autoFocus placeholder={placeholder} value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!shown.length}
          onClick={() => setPicked((current) => (allShown ? current.filter((id) => !shown.includes(id)) : [...current, ...shown.filter((id) => !current.includes(id))]))}
        >
          {allShown ? "Unpick these" : `Pick all ${shown.length}`}
        </button>
      </div>
      <div ref={scroller} className="add-music-list">
        {!loading && list.length === 0 && <p className="hint">{empty(query)}</p>}
        <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
          {virtual.getVirtualItems().map((slot) => {
            const row = list[slot.index];
            const isIn = inside.has(row.id);
            const on = isIn ? !dropped.includes(row.id) : picked.includes(row.id);
            return (
              <button
                key={row.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                className={`add-music-row${on ? " on" : ""}${isIn ? " inside" : ""}`}
                style={{ position: "absolute", top: slot.start, left: 0, right: 0, height: ROW - 4 }}
                onClick={() => toggle(row.id)}
              >
                <span className="add-music-check">{on && <Check size={14} strokeWidth={3} />}</span>
                {/* Its cover, to tell them apart at a glance (D-185). */}
                <span className="track-cover add-music-cover" aria-hidden>
                  <Cover item={row.cover} iconOnly />
                </span>
                <span className="track-title">
                  <strong>{row.title}</strong>
                  <span>{row.sub}</span>
                </span>
                {isIn && <span className="chip">{on ? insideLabel : "Taking out"}</span>}
                {row.end}
              </button>
            );
          })}
        </div>
      </div>
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}
