import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DropdownMenu } from "radix-ui";
import { ArrowLeft, FolderOpen, Gamepad2, ListPlus, Pencil, Trash } from "lucide-react";
import { api, type Category } from "../../lib/api";
import { libraryChanged, useCategories, useCollections } from "../../lib/queries";
import { PickerDialog } from "../../components/PickerDialog";
import { QuickMenu } from "../../components/QuickMenu";
import { ConfirmDialog, NameDialog } from "./dialogs";

/**
 * A collection's Add media, Rename and Delete (D-185, D-187), for its bar and its ⋯ alike: what
 * opens each, and the windows they open.
 */
function useCollectionActions(category: Category | undefined, id: number, name: string, onDeleted?: () => void) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<"add" | "rename" | "delete" | null>(null);
  const close = (open: boolean) => !open && setDialog(null);
  const dialogs = category && (
    <>
      {dialog === "add" && <AddMediaDialog category={category} id={id} name={name} onClose={() => setDialog(null)} />}
      <NameDialog
        open={dialog === "rename"}
        onOpenChange={close}
        title="Rename collection"
        label="Name"
        initial={name}
        confirm="Save"
        onSubmit={async (next) => {
          await api.collectionRename(id, next);
          libraryChanged(queryClient);
        }}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={close}
        title={`Delete the collection “${name}”?`}
        description={`Only the collection goes: its items stay in ${category.name}.`}
        confirm="Delete collection"
        danger
        onConfirm={async () => {
          await api.collectionDelete(id);
          libraryChanged(queryClient);
          onDeleted?.();
        }}
      />
    </>
  );
  return { open: setDialog, dialogs };
}

/**
 * A collection's bar (D-185), over its items as a playlist's is over its songs: Back to all the
 * collections, its name, Add media, Rename, Delete, and how many items it holds.
 */
export function CollectionBar({ category, id }: { category: Category; id: number }) {
  const navigate = useNavigate();
  const level = useCollections(category.key, null);
  const info = level.data?.children.find((c) => c.id === id);
  const back = () => void navigate({ to: "/library/$scope", params: { scope: category.key }, search: { tab: "collections" } });
  const actions = useCollectionActions(info ? category : undefined, id, info?.name ?? "", back);
  const count = info?.itemCount ?? 0;
  return (
    <div className="track-actions collection-actions">
      <button type="button" className="btn btn-sm btn-ghost" onClick={back}>
        <ArrowLeft size={15} /> All collections
      </button>
      <strong className="track-lead">{info?.name ?? " "}</strong>
      {info?.game != null ? (
        // A game's own (D-274): Digitify keeps it; its clips and screenshots change from the game.
        <button type="button" className="btn btn-sm" title="Its clips and screenshots are kept from the game's details in Arcade" onClick={() => void navigate({ to: "/arcade", search: { game: info.game! } })}>
          <Gamepad2 size={15} /> Open in Arcade
        </button>
      ) : (
        <>
          <button type="button" className="btn btn-sm" disabled={!info} onClick={() => actions.open("add")}>
            <ListPlus size={15} /> Add media
          </button>
          <button type="button" className="btn btn-sm" disabled={!info} onClick={() => actions.open("rename")}>
            <Pencil size={14} /> Rename
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={!info} onClick={() => actions.open("delete")}>
            <Trash size={14} /> Delete
          </button>
        </>
      )}
      <span className="hint">{info ? `${count.toLocaleString()} ${count === 1 ? "item" : "items"}` : ""}</span>
      {actions.dialogs}
    </div>
  );
}

/**
 * A collection's ⋯ on its card (D-185), as a playlist's: open it, Add media, Rename and Delete.
 */
export function CollectionQuick({ category: key, id, name, selectId, game }: { category: string; id: number; name: string; selectId?: number; game?: number | null }) {
  const navigate = useNavigate();
  const category = useCategories().data?.find((c) => c.key === key);
  const actions = useCollectionActions(category, id, name);
  if (!category) return null;
  return (
    <QuickMenu label={name} dialogs={actions.dialogs} selectId={selectId}>
      <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/library/$scope", params: { scope: key }, search: { tab: "collections", collection: id } })}>
        <FolderOpen size={16} /> Open
      </DropdownMenu.Item>
      {game != null ? (
        // A game's own (D-274): Digitify keeps it as the game's clips and screenshots come and go.
        <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/arcade", search: { game } })}>
          <Gamepad2 size={16} /> Open in Arcade
        </DropdownMenu.Item>
      ) : (
        <>
      <DropdownMenu.Item className="menu-item" onSelect={() => actions.open("add")}>
        <ListPlus size={16} /> Add media…
      </DropdownMenu.Item>
      <DropdownMenu.Item className="menu-item" onSelect={() => actions.open("rename")}>
        <Pencil size={16} /> Rename…
      </DropdownMenu.Item>
      <DropdownMenu.Separator className="menu-separator" />
      <DropdownMenu.Item className="menu-item danger" onSelect={() => actions.open("delete")}>
        <Trash size={16} /> Delete…
      </DropdownMenu.Item>
        </>
      )}
    </QuickMenu>
  );
}

/**
 * Add media (D-185), laid out as a playlist's Add music (the same picker, D-187): the category's
 * items with their covers, found by words, those in the collection ticked (*In collection*). Tick
 * more to add them, untick one to take it out (it stays in the category and in its other
 * collections: an item can be in several). Online media goes in no collection, so it's never listed.
 */
function AddMediaDialog({ category, id, name, onClose }: { category: Category; id: number; name: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const items = useQuery({
    queryKey: ["collection-candidates", category.key, query],
    queryFn: () => api.query({ category: category.key, search: query || null, sort: "title", offset: 0, limit: 5000 }),
  });
  const ids = useQuery({ queryKey: ["collection-items", "ids", id], queryFn: () => api.queryIds({ category: category.key, collection: id }) });
  const inside = useMemo(() => new Set(ids.data ?? []), [ids.data]);
  const rows = useMemo(
    () =>
      (items.data?.items ?? [])
        // Online music goes in no collection; online videos and films do (D-244).
        .filter((item) => !(item.online && item.handler === "audio"))
        .map((item) => ({ id: item.id, cover: item, title: item.title, sub: [item.subtitle, item.year].filter(Boolean).join(" · ") })),
    [items.data],
  );
  return (
    <PickerDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Add media to “${name}”`}
      description={`Pick from ${category.name}; untick one to take it out. Each keeps its other collections.`}
      placeholder={`Search ${category.name.toLowerCase()}`}
      rows={rows}
      loading={items.isLoading}
      inside={inside}
      insideLabel="In collection"
      addLabel="Add to collection"
      empty={(q) => (q ? "Nothing matches." : `Nothing in ${category.name} yet.`)}
      onQuery={setQuery}
      onSave={async (picked, dropped) => {
        if (picked.length) await api.itemsBulk(picked, [{ op: "addToCollection", collection: id }]);
        if (dropped.length) await api.itemsBulk(dropped, [{ op: "removeFromCollection", collection: id }]);
        libraryChanged(queryClient);
      }}
    />
  );
}
