import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { DropdownMenu } from "radix-ui";
import { ListMusic, ListPlus, Pencil, Play, Trash } from "lucide-react";
import { api } from "../../lib/api";
import { playlistsChanged } from "../../lib/queries";
import { usePlayAndShow } from "./playAndShow";
import { usePlaylists } from "./Tracks";
import { AddMusicDialog } from "./AddMusic";
import { ConfirmDialog, NameDialog } from "../organize/dialogs";
import { QuickMenu } from "../../components/QuickMenu";

/**
 * A playlist's ⋯ on its card (D-185), wherever the library shows it (every view of Playlists): the
 * same button as a song's, with Play, Add music, its songs, Rename and Delete.
 */
export function PlaylistQuick({ id, selectId }: { id: number; selectId?: number }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const playAndShow = usePlayAndShow();
  const playlist = usePlaylists().data?.find((list) => list.id === id);
  const [dialog, setDialog] = useState<"add" | "rename" | "delete" | null>(null);
  if (!playlist) return null;
  const play = async () => {
    const tracks = await api.musicTracks({ playlist: id });
    if (tracks.length) await playAndShow(tracks.map((t) => t.id), 0);
  };
  const dialogs = (
    <>
      {dialog === "add" && <AddMusicDialog playlist={playlist} open onOpenChange={(open) => !open && setDialog(null)} />}
      <NameDialog
        open={dialog === "rename"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`Rename “${playlist.name}”`}
        label="Name"
        initial={playlist.name}
        confirm="Rename"
        onSubmit={(name) => api.playlistRename(id, name).then(() => playlistsChanged(queryClient))}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`Delete “${playlist.name}”?`}
        description="The playlist goes; its songs stay in your library."
        confirm="Delete"
        danger
        onConfirm={() => api.playlistDelete(id).then(() => playlistsChanged(queryClient))}
      />
    </>
  );
  return (
    <QuickMenu label={playlist.name} dialogs={dialogs} selectId={selectId}>
            <DropdownMenu.Item className="menu-item" disabled={!playlist.tracks} onSelect={() => void play()}>
              <Play size={16} /> Play
            </DropdownMenu.Item>
            <DropdownMenu.Item className="menu-item" onSelect={() => setDialog("add")}>
              <ListPlus size={16} /> Add music…
            </DropdownMenu.Item>
            <DropdownMenu.Item className="menu-item" onSelect={() => void navigate({ to: "/library/$scope", params: { scope: "music" }, search: { tab: "playlists", playlist: id } })}>
              <ListMusic size={16} /> Edit tracks
            </DropdownMenu.Item>
            <DropdownMenu.Item className="menu-item" onSelect={() => setDialog("rename")}>
              <Pencil size={16} /> Rename…
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item className="menu-item danger" onSelect={() => setDialog("delete")}>
              <Trash size={16} /> Delete…
            </DropdownMenu.Item>
    </QuickMenu>
  );
}
