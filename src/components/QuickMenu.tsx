import type { ReactNode, SyntheticEvent } from "react";
import { DropdownMenu } from "radix-ui";
import { Ellipsis } from "lucide-react";

/**
 * The ⋯ on a cover (D-185, D-187), for items, playlists and collections alike: its small button, its
 * menu (`children`, the menu's items), and the windows it opens (`dialogs`). None of their clicks
 * reach the cover's link around it; only the button's own click is kept from following that link
 * (a dialog's form still submits).
 */
export function QuickMenu({ label, onOpenChange, dialogs, children }: { label: string; onOpenChange?: (open: boolean) => void; dialogs?: ReactNode; children: ReactNode }) {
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
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {dialogs}
    </span>
  );
}
