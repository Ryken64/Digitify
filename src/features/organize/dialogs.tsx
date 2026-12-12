import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FolderPlus } from "lucide-react";
import { api, errorText, type CollectionNode } from "../../lib/api";
import { libraryChanged, useCategories, useCollectionTree } from "../../lib/queries";
import { Dialog, Field } from "../../components/common";

/** Runs an action for a dialog, keeping it open with the error if the action fails. */
function useAction(onOpenChange: (open: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onOpenChange(false);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

/** One text field: a new collection's name, renaming a tag, and so on. */
export function NameDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  initial = "",
  confirm,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  label: string;
  initial?: string;
  confirm: string;
  onSubmit: (name: string) => Promise<unknown>;
}) {
  const [name, setName] = useState(initial);
  const { busy, error, setError, run } = useAction(onOpenChange);
  useEffect(() => {
    if (open) {
      setName(initial);
      setError(null);
    }
  }, [open, initial, setError]);
  const submit = () => name.trim() && void run(() => onSubmit(name.trim()));
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={submit}>
            {confirm}
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={label}>
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} autoFocus />
        </Field>
      </form>
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

/** A yes/no question before something that can't be undone. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirm,
  danger,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirm: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown>;
  children?: ReactNode;
}) {
  const { busy, error, setError, run } = useAction(onOpenChange);
  useEffect(() => {
    if (open) setError(null);
  }, [open, setError]);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className={danger ? "btn btn-danger solid" : "btn btn-primary"} disabled={busy} onClick={() => void run(onConfirm)}>
            {confirm}
          </button>
        </>
      }
    >
      {children}
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}

function CollectionOptions({ nodes, exclude }: { nodes: CollectionNode[]; exclude?: Set<number> }) {
  return nodes
    .filter((node) => !exclude?.has(node.id))
    .map((node) => (
      <option key={node.id} value={node.id}>
        {" ".repeat(node.depth)}
        {node.name}
      </option>
    ));
}

/**
 * Items into one more collection of their category (D-185; they keep the others), or out of every
 * one; with collections among what's picked, those go to the top of their category.
 */
export function AddToCollectionDialog({
  open,
  onOpenChange,
  ids,
  collections = [],
  title,
  initialCategory,
  initialCollection,
  onMoved,
  addOnly = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ids: number[];
  /** Collections to move too (D-036): inside another collection of their category, or to its top. */
  collections?: number[];
  title: string;
  initialCategory: string;
  initialCollection: number | null;
  onMoved?: () => void;
  /** Only into a collection, never out of every one: games' clips and screenshots (D-295). */
  addOnly?: boolean;
}) {
  const queryClient = useQueryClient();
  const categories = useCategories();
  // Items and collections stay in their category (D-126); only the collection is chosen.
  const category = initialCategory;
  const [collection, setCollection] = useState<number | null>(initialCollection);
  const [newName, setNewName] = useState("");
  const tree = useCollectionTree(open ? category : null);
  const { busy, error, setError, run } = useAction(onOpenChange);

  useEffect(() => {
    if (open) {
      setCollection(initialCollection);
      setNewName("");
      setError(null);
    }
  }, [open, initialCategory, initialCollection, setError]);

  const createCollection = async () => {
    setError(null);
    try {
      // Collections are one level (D-090, D-185): a new one is always made at the category's top,
      // never inside the selected one.
      const id = await api.collectionCreate(category, null, newName.trim());
      setNewName("");
      await queryClient.invalidateQueries({ queryKey: ["collection-tree"] });
      setCollection(id);
      libraryChanged(queryClient);
    } catch (reason) {
      setError(errorText(reason));
    }
  };

  const categoryName = categories.data?.find((c) => c.key === category)?.name ?? "";
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={
        collections.length
          ? "Collections go to the top of their category. Items stay in their category: each category keeps its own kind of media."
          : addOnly
            ? "Into one more collection of this category; they keep the others. Items stay in their category."
            : "Into one more collection of this category (it keeps the others), or out of every collection. Items stay in their category."
      }
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || (addOnly && collection == null)}
            onClick={() =>
              void run(async () => {
                // With collections among what's moved, everything goes to the top (D-185).
                const target = collections.length ? null : collection;
                for (const id of collections) await api.collectionMove(id, target);
                if (ids.length) await api.itemsBulk(ids, [{ op: "move", category, collection: target }]);
                libraryChanged(queryClient);
                void queryClient.invalidateQueries({ queryKey: ["collections"] });
                void queryClient.invalidateQueries({ queryKey: ["collection-tree"] });
                onMoved?.();
              })
            }
          >
            {collections.length ? "Move" : collection == null && !addOnly ? "Take out of all" : "Add to collection"}
          </button>
        </>
      }
    >
      <div className="field-row">
        <Field label="Category">
          <p className="field-static">{categoryName}</p>
        </Field>
        <Field label="Collection">
          {/* Collections can only be taken out of another one, never put inside one (D-185). */}
          <select
            className="select"
            value={collections.length ? "" : (collection ?? "")}
            disabled={collections.length > 0}
            title={collections.length ? "Collections can't go inside another collection" : undefined}
            onChange={(event) => setCollection(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="" disabled={addOnly}>{collections.length ? "Not in a collection" : addOnly ? "Choose a collection" : "Out of every collection"}</option>
            {collections.length === 0 && <CollectionOptions nodes={tree.data ?? []} />}
          </select>
        </Field>
      </div>
      <form
        className="inline-create"
        onSubmit={(event) => {
          event.preventDefault();
          if (newName.trim()) void createCollection();
        }}
      >
        <input
          className="input"
          placeholder={`New collection in ${categoryName}`}
          aria-label="New collection name"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <button type="submit" className="btn btn-sm" disabled={!newName.trim()}>
          <FolderPlus size={15} /> Create
        </button>
      </form>
      {error && <div className="dialog-error">{error}</div>}
    </Dialog>
  );
}
