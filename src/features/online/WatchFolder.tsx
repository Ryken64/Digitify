import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { open } from "@tauri-apps/plugin-dialog";
import { Eye, FolderPlus } from "lucide-react";
import { api, errorText, type Category } from "../../lib/api";
import { useImporter } from "../../lib/importer";
import { Dialog } from "../../components/common";

/** Picks a folder and watches it for a category (D-285); gives its path, or null if none was picked. */
export async function watchFolder(category: string, title: string): Promise<string | null> {
  const path = await open({ directory: true, multiple: false, title });
  if (typeof path !== "string") return null;
  await api.watchedAdd(path, category);
  return path;
}

/**
 * Add a folder (D-285): a regular folder, whose files come in now, or a watched one, whose files come
 * in now and whose new files keep coming in by themselves, managed in Downloads & Imports.
 */
export function FolderKindDialog({ category, onClose }: { category: Category; onClose: () => void }) {
  const importer = useImporter();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [watching, setWatching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const regular = () => {
    onClose();
    void importer.pickFolder(category);
  };
  const watch = async () => {
    setError(null);
    try {
      const path = await watchFolder(category.key, `Choose a folder to watch for ${category.name}`);
      if (!path) return;
      setWatching(path);
      void queryClient.invalidateQueries({ queryKey: ["watched"] });
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const footer = watching && (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          onClose();
          void navigate({ to: "/downloads" });
        }}
      >
        Open Downloads &amp; Imports
      </button>
      <button type="button" className="btn btn-primary" onClick={onClose}>
        Done
      </button>
    </>
  );
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={`Add a folder to ${category.name}`} description="Once, or watched for what comes later too." footer={footer || undefined}>
      {watching ? (
        <p className="folder-kind-done">
          Watching <b title={watching}>{watching}</b>: what it holds that fits {category.name} is coming in, left where it is, and so will each new file put in it.
        </p>
      ) : (
        <div className="folder-kind">
          <button type="button" className="folder-kind-option" onClick={regular}>
            <FolderPlus size={22} aria-hidden />
            <span>
              <b>Regular folder</b>
              <small>What it holds now comes in. Files put in it later don't, unless you add them.</small>
            </span>
          </button>
          <button type="button" className="folder-kind-option" onClick={() => void watch()}>
            <Eye size={22} aria-hidden />
            <span>
              <b>Watch folder</b>
              <small>What it holds now comes in, left where it is, and so does every new file put in it, by itself. Managed in Downloads &amp; Imports › Library watched folders.</small>
            </span>
          </button>
          {error && <p className="dialog-error">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}
