import { useState } from "react";
import { DropdownMenu } from "radix-ui";
import { useQueryClient } from "@tanstack/react-query";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ImageDown, ImagePlus, Move, RotateCcw } from "lucide-react";
import { api, errorText, type ArcadeGame } from "../../lib/api";
import { usePreferences } from "../../lib/preferences";
import { CoverAdjustDialog } from "../../components/CoverAdjust";
import { coverViewOf } from "../../components/common";
import { CoverPicker } from "./CoverPicker";
import { gameAspect } from "./shared";

/**
 * A game's cover choices (D-121, D-190), for its panel's Cover menu and its ⋯ alike: covers found to
 * choose from, a picture of one's own, framed as one likes (D-184), or its own back. `items` go in
 * a menu; `dialogs` beside it; `error` says what went wrong.
 */
export function useGameCover(game: ArcadeGame) {
  const queryClient = useQueryClient();
  const { preferences } = usePreferences();
  const [picking, setPicking] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      void queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const choose = async () => {
    const path = await openDialog({ multiple: false, title: "Choose a cover", filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "webp", "gif", "bmp"] }] });
    if (typeof path === "string") await run(() => api.arcadeSetCover(game.id, path));
  };
  // In this order, named so (D-234): one's own picture, covers found, the default back, framing.
  const items = (
    <>
      <DropdownMenu.Item className="menu-item" onSelect={() => void choose()}>
        <ImagePlus size={17} /> Choose an image…
      </DropdownMenu.Item>
      <DropdownMenu.Item className="menu-item" onSelect={() => setPicking(true)}>
        <ImageDown size={17} /> Browse covers…
      </DropdownMenu.Item>
      <DropdownMenu.Item className="menu-item" onSelect={() => void run(() => api.arcadeFindCovers([game.id], preferences.arcade.downloadCovers, true))}>
        <RotateCcw size={17} /> {game.platform === "pc" ? "Use its launcher's cover" : "Use default cover"}
      </DropdownMenu.Item>
      {game.coverKey && (
        <DropdownMenu.Item className="menu-item" onSelect={() => setAdjusting(true)}>
          <Move size={17} /> Adjust cover
        </DropdownMenu.Item>
      )}
    </>
  );
  const dialogs = (
    <>
      {adjusting && game.coverKey && (
        <CoverAdjustDialog
          title={`${game.title}: its cover`}
          coverKey={game.coverKey}
          aspect={gameAspect(game)}
          view={coverViewOf(game)}
          onSave={(view) => run(() => api.arcadeSetCoverView(game.id, view))}
          onClose={() => setAdjusting(false)}
        />
      )}
      {picking && <CoverPicker games={[game]} onClose={() => setPicking(false)} />}
    </>
  );
  return { items, dialogs, error };
}
