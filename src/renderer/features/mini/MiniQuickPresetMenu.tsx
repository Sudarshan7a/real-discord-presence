import { Coffee, Gamepad2, ListFilter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/menu';
import { resolveActivePack } from '@/features/library/resolveActivePack';
import { usePresenceStore } from '@/store/usePresenceStore';

export function MiniQuickPresetMenu() {
  const activeGameId = usePresenceStore((s) => s.activePresence.gameId);
  const packs = usePresenceStore((s) => s.packs);
  const games = usePresenceStore((s) => s.games);

  const { pack: activePack } = resolveActivePack({
    selectedGameId: null,
    activeGameId,
    packs,
    games,
  });
  const topActivities = activePack ? activePack.activities.slice(0, 6) : [];
  const recentGames = games.slice(0, 4);

  const handleApplyActivity = async (activityId: string) => {
    const snap = await window.presenceApi?.setManualActivity(activityId, {}, true);
    if (snap) usePresenceStore.getState().applyArbitratorSnapshot(snap);
  };

  const handleToggleAfk = async () => {
    const snap = await window.presenceApi?.toggleAfk();
    if (snap) usePresenceStore.getState().applySessionSnapshot(snap);
  };

  const handleSwitchGame = async (gameId: string) => {
    const snap = await window.presenceApi?.turnOn({ gameId });
    if (snap) usePresenceStore.getState().applySessionSnapshot(snap);
  };

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" />
        }
      >
        <ListFilter className="size-3" strokeWidth={1.75} />
        <span>Quick Switch</span>
      </MenuTrigger>

      <MenuPopup align="center" side="top" className="w-56">
        {activePack && topActivities.length > 0 ? (
          <MenuGroup>
            <MenuGroupLabel>{activePack.title} Activities</MenuGroupLabel>
            {topActivities.map((act) => (
              <MenuItem key={act.id} onClick={() => void handleApplyActivity(act.id)}>
                <Gamepad2 className="size-3.5" strokeWidth={1.75} />
                <span className="truncate">{act.label}</span>
              </MenuItem>
            ))}
          </MenuGroup>
        ) : null}

        <MenuSeparator />

        <MenuItem onClick={() => void handleToggleAfk()}>
          <Coffee className="size-3.5" strokeWidth={1.75} />
          <span>Quick-AFK</span>
        </MenuItem>

        {recentGames.length > 0 ? (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Recent Games</MenuGroupLabel>
              {recentGames.map((g) => (
                <MenuItem key={g.id} onClick={() => void handleSwitchGame(g.id)}>
                  <span className="truncate">{g.name}</span>
                </MenuItem>
              ))}
            </MenuGroup>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
