import { createContext, useContext, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DropdownMenu } from "radix-ui";
import { BadgeCheck, Check, ChevronRight, Ellipsis, Heart, ImagePlus, Info, Layers, ListChecks, Play, Plus, RotateCcw, Shapes } from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useNavigate } from "@tanstack/react-router";
import { api, onLinux, type ArcadeGame } from "../../lib/api";
import { useGameCover } from "./GameCoverMenu";
import { CollectionEditor, COLLECTIONS_KEY, useArcadeCollections } from "./Collections";

/**
 * A game's cover in Arcade and Home (D-185): a Play bar along its bottom and a small ⋯ button at
 * its top left, both shown on hover, the ⋯ opening a quick menu — favorite, completed, your
 * collections (and a new one), its cover (as its panel's Cover, D-190) and, past a line, Details
 * (its panel, as Library's ⋯ ends with an item's page).
 */
export function GameQuick({ game, running, onPlay, games, onDetails }: { game: ArcadeGame; running: boolean; onPlay: () => void; games: ArcadeGame[] | undefined; onDetails?: () => void }) {
  return (
    <>
      <button type="button" className="arcade-play-bar btn-primary" disabled={running} aria-label={`Play ${game.title}`} onClick={onPlay} data-no-drag>
        <Play size={15} fill="currentColor" /> {running ? "Playing" : "Play"}
      </button>
      <GameMenu game={game} games={games} onDetails={onDetails} onPlay={onPlay} playing={running} />
    </>
  );
}

/**
 * A game's icon in Arcade's list (D-199), from its ⋯ or its details (D-203): a picture of one's own
 * (on Windows a program's or an .ico's icon too). Whether one was chosen.
 */
export async function chooseGameIcon(game: ArcadeGame): Promise<boolean> {
  const path = await openDialog({ multiple: false, title: `An icon for ${game.title}`, filters: [{ name: "Pictures and icons", extensions: onLinux ? ["png", "jpg", "jpeg", "webp", "bmp", "gif"] : ["png", "jpg", "jpeg", "webp", "bmp", "gif", "ico", "exe"] }] });
  if (typeof path !== "string") return false;
  await api.arcadeSetIcon(game.id, path);
  return true;
}

/** In Arcade, a game's ⋯ has Select (D-209): selecting starts, with that game ticked. */
export const ArcadeSelect = createContext<((id: number) => void) | null>(null);

/**
 * A game's ⋯ and its menu (D-185), on its box and on its row in Arcade's list (D-199): favorite,
 * completed, its collections, its cover, its icon in the list, and its details.
 */
export function GameMenu({
  game,
  games,
  onDetails,
  onPlay,
  playing = false,
  className = "arcade-quick-button",
}: {
  game: ArcadeGame;
  games: ArcadeGame[] | undefined;
  onDetails?: () => void;
  /** Play heads the menu (D-243): in Arcade's list in place of a Play button on the row, and on a box beside its Play bar. */
  onPlay?: () => void;
  playing?: boolean;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const cover = useGameCover(game);
  const select = useContext(ArcadeSelect);
  // In Arcade its panel opens over the list; elsewhere (Home) Arcade opens on it.
  const details = onDetails ?? (() => void navigate({ to: "/arcade", search: { game: game.id } }));
  const collections = useArcadeCollections();
  const [creating, setCreating] = useState(false);
  const mine = (collections.data ?? []).filter((c) => !c.dynamic);
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["arcade-games"] });
    await queryClient.invalidateQueries({ queryKey: COLLECTIONS_KEY });
  };
  const chooseIcon = async () => {
    if (await chooseGameIcon(game)) await refresh();
  };
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button type="button" className={className} aria-label={`More for ${game.title}`} title="More" data-no-drag data-quick-more>
            <Ellipsis size={16} strokeWidth={2.6} />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu arcade-quick-menu" align="start" sideOffset={6}>
            {onPlay && (
              <>
                <DropdownMenu.Item className="menu-item" disabled={playing} onSelect={onPlay}>
                  <Play size={16} fill="currentColor" /> {playing ? "Playing" : "Play"}
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="menu-separator" />
              </>
            )}
            <DropdownMenu.CheckboxItem className="menu-item" checked={game.isFavorite} onSelect={(e) => e.preventDefault()} onCheckedChange={(on) => void api.arcadeSetFavorite(game.id, on).then(refresh)}>
              <Heart size={16} fill={game.isFavorite ? "currentColor" : "none"} /> {game.isFavorite ? "Favorite" : "Add to favorites"}
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem className="menu-item" checked={!!game.completedAt} onSelect={(e) => e.preventDefault()} onCheckedChange={(on) => void api.arcadeSetCompleted([game.id], on).then(refresh)}>
              <BadgeCheck size={16} /> {game.completedAt ? "Completed" : "Mark as completed"}
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger className="menu-item">
                <Layers size={16} /> Add to a collection <ChevronRight size={14} className="menu-sub-arrow" />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent className="menu collection-menu" sideOffset={6}>
                  {mine.map((collection) => {
                    const inIt = collection.games.includes(game.id);
                    return (
                      <DropdownMenu.CheckboxItem
                        key={collection.id}
                        className="menu-item"
                        checked={inIt}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(on) => void (on ? api.arcadeCollectionAdd(collection.id, [game.id]) : api.arcadeCollectionRemove(collection.id, [game.id])).then(refresh)}
                      >
                        <span className="menu-check">{inIt && <Check size={15} strokeWidth={3} aria-label="In this collection" />}</span>
                        {collection.name}
                      </DropdownMenu.CheckboxItem>
                    );
                  })}
                  {mine.length > 0 && <DropdownMenu.Separator className="menu-separator" />}
                  <DropdownMenu.Item className="menu-item" onSelect={() => setCreating(true)}>
                    <Plus size={16} /> New collection…
                  </DropdownMenu.Item>
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger className="menu-item">
                <ImagePlus size={16} /> Cover <ChevronRight size={14} className="menu-sub-arrow" />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent className="menu" sideOffset={6}>
                  {cover.items}
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger className="menu-item">
                <Shapes size={16} /> Icon <ChevronRight size={14} className="menu-sub-arrow" />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent className="menu" sideOffset={6}>
                  <DropdownMenu.Item className="menu-item" onSelect={() => void chooseIcon()}>
                    <ImagePlus size={17} /> Choose an icon…
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="menu-item" disabled={!game.hasIcon} onSelect={() => void api.arcadeSetIcon(game.id, null).then(refresh)}>
                    <RotateCcw size={17} /> Use default icon
                  </DropdownMenu.Item>
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item className="menu-item" onSelect={details}>
              <Info size={16} /> Details
            </DropdownMenu.Item>
            {/* Select past its own line (D-219), as in Library's ⋯. */}
            {select && (
              <>
                <DropdownMenu.Separator className="menu-separator" />
                <DropdownMenu.Item className="menu-item" onSelect={() => select(game.id)}>
                  <ListChecks size={16} /> Select
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {creating && <CollectionEditor editing={{ dynamic: false, games: [game.id] }} games={games} onClose={() => setCreating(false)} onSaved={() => setCreating(false)} />}
      {cover.dialogs}
    </>
  );
}
