import { ClipboardCheck, LoaderCircle, TriangleAlert } from "lucide-react";
import { useBusy } from "../lib/busy";
import { useCopyNote } from "../lib/copyFiles";

/** "Working…" while something you asked for takes a moment (D-143), in the app and Big Picture. */
export function BusyIndicator() {
  const busy = useBusy();
  if (!busy) return null;
  return (
    <div className="busy-indicator" role="status" aria-live="polite">
      <LoaderCircle size={16} className="spin" aria-hidden /> {busy}
    </div>
  );
}

/** Copy's note (D-221): the file is on the clipboard, or why it isn't. */
export function CopyNote() {
  const note = useCopyNote();
  if (!note) return null;
  return (
    <div className={`busy-indicator copy-note${note.ok ? "" : " failed"}`} role="status" aria-live="polite">
      {note.ok ? <ClipboardCheck size={16} aria-hidden /> : <TriangleAlert size={16} aria-hidden />} {note.text}
    </div>
  );
}
