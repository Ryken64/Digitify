import { api, errorText } from "./api";
import { createStore, useStore } from "./store";

/**
 * Copy (D-221): an item's file on the clipboard, as File Explorer copies it, to paste in a chat, a
 * mail or a folder; a short note says it's there.
 */

type Note = { text: string; ok: boolean } | null;
const note = createStore<Note>(null);
let timer = 0;

function show(next: Note) {
  window.clearTimeout(timer);
  if (next) timer = window.setTimeout(() => show(null), 3500);
  note.set(next);
}

export const useCopyNote = () => useStore(note);

/** Which items have a file to copy: a picture, a video, a song or a book kept on this computer (books
 *  since D-375, when the readers got Copy). */
export const copyable = (item: { handler: string; online?: boolean; missing?: boolean }) => ["image", "video", "audio", "book", "comic"].includes(item.handler) && !item.online && !item.missing;

export async function copyFiles(ids: number[]) {
  await copying(() => api.itemsCopyFiles(ids));
}

/** Copy from the player (D-375): the film's or the episode's own file, the one playing. */
export async function copyPlaying(id: number, part: number | null) {
  await copying(() => api.watchCopyFile(id, part));
}

async function copying(copy: () => Promise<number>) {
  try {
    const n = await copy();
    show({ text: n === 1 ? "Copied: paste it in a chat or a folder" : `${n} files copied: paste them in a chat or a folder`, ok: true });
  } catch (reason) {
    show({ text: errorText(reason), ok: false });
  }
}
