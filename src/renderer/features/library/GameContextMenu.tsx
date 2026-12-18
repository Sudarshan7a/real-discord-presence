import type { ReactNode } from 'react';
import { Copy, MoreHorizontal, Pin, Play, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/menu';
import { anchoredToastManager } from '@/components/ui/toast';
import { openGameInStage, togglePinGame } from '@/features/library/gameActions';
import type { GameCatalogItem } from '@/features/library/types';

interface GameContextMenuProps {
  item: GameCatalogItem;
  trigger?: ReactNode;
}

export function GameContextMenu({ item, trigger }: GameContextMenuProps) {
  const handleCopyId = (anchorEl: HTMLElement | null) => {
    if (!item.clientId) return;
    void navigator.clipboard.writeText(item.clientId);
    if (anchorEl) {
      anchoredToastManager.add({
        id: 'copied-app-id',
        title: 'Copied App ID',
        data: { tooltipStyle: true },
        positionerProps: { anchor: anchorEl, sideOffset: 6 },
      });
    }
  };

  return (
    <Menu>
      <MenuTrigger
        render={
          trigger ? (
            <>{trigger}</>
          ) : (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${item.title}`}
              className="size-6 text-muted-foreground hover:text-foreground"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="size-3.5" strokeWidth={1.75} />
            </Button>
          )
        }
      />
      <MenuPopup align="end">
        <MenuItem onClick={() => void openGameInStage(item, false)}>
          <SlidersHorizontal className="size-3.5" strokeWidth={1.75} />
          Open in Stage Composer
        </MenuItem>
        <MenuItem onClick={() => void openGameInStage(item, true)}>
          <Play className="size-3.5" strokeWidth={1.75} />
          Apply Default Presence Now
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={() => void togglePinGame(item)}>
          <Pin className="size-3.5" strokeWidth={1.75} />
          {item.isPinned ? 'Unpin Game' : 'Pin Game'}
        </MenuItem>
        <MenuItem
          disabled={!item.clientId}
          onClick={(e) => handleCopyId(e.currentTarget)}
        >
          <Copy className="size-3.5" strokeWidth={1.75} />
          Copy Discord App ID
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
