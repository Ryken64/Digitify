import type { ReactNode, SyntheticEvent } from "react";
import { DropdownMenu } from "radix-ui";
import { Ellipsis, ListChecks } from "lucide-react";
import { useSelection } from "../lib/selection";

/**
 * The ⋯ on a cover (D-185, D-187), for items, playlists and collections alike: its small button, its
 * menu (`children`, the menu's items), and the windows it opens (`dialogs`). None of their clicks
 * reach the cover's link around it; only the button's own click is kept from following that link
 * (a dialog's form still submits). In a library view, `selectId` adds Select at its end (D-209; an item's only, D-279):
 * selecting starts, with this one ticked. `footer` comes last, below a line of its own: an item's
 * Remove (D-250), away from the rest so it isn't pressed by mistake.
 */
export function QuickMenu({ label, onOpenChange, dialogs, selectId, footer, children }: { label: string; onOpenChange?: (open: boolean) => void; dialogs?: ReactNode; selectId?: number; footer?: ReactNode; children: ReactNode }) {
  const selection = useSelection();
  const stop = (event: SyntheticEvent) => {
    event.stopPropagation();
    if (event.currentTarget.contains(event.target as Node)) event.preventDefault();
  };
  return (
    <span className="item-quick" onClick={stop} onPointerDown={(event) => event.stopPropagation()} data-no-drag>
      <DropdownMenu.Root onOpenChange={onOpenChange}>
        <DropdownMenu.Trigger asChild>
          <button type="button" className="item-quick-button" aria-label={`More for ${label}`} title="More">
            <Ellipsis size={16} strokeWidth={2.6} />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu item-quick-menu" align="end" sideOffset={6} onClick={(event) => event.stopPropagation()}>
            {children}
            {selection && selectId != null && selectId > 0 && (
              <>
                <DropdownMenu.Separator className="menu-separator" />
                <DropdownMenu.Item
                  className="menu-item"
                  onSelect={() => {
                    selection.set([...(selection.active ? selection.selected : []), selectId]);
                    selection.start();
                  }}
                >
                  <ListChecks size={16} /> Select
                </DropdownMenu.Item>
              </>
            )}
            {footer && (
              <>
                <DropdownMenu.Separator className="menu-separator" />
                {footer}
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {dialogs}
    </span>
  );
}
