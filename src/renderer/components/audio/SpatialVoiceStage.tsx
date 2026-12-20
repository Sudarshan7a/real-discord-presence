import { useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import type {
  AudioAutomationSnapshot,
  VoiceParticipant,
  VoiceRole,
} from '../../../v4/audio/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';

interface SpatialVoiceStageProps {
  snapshot: AudioAutomationSnapshot;
  onSnapshotChange: (next: AudioAutomationSnapshot) => void;
}

const ROLES: VoiceRole[] = ['default', 'igl', 'duo', 'vip'];

export function SpatialVoiceStage({ snapshot, onSnapshotChange }: SpatialVoiceStageProps) {
  const [draftName, setDraftName] = useState('');
  const [draftId, setDraftId] = useState('');

  const api = window.presenceApi;
  const spatial = snapshot.spatialConfig;
  const participants = snapshot.participants;

  const updateSpatial = (patch: Partial<typeof spatial>) => {
    void api?.updateAudioSpatialConfig(patch).then(onSnapshotChange);
  };

  const commitParticipants = (next: VoiceParticipant[]) => {
    void api?.setAudioParticipants(next).then(onSnapshotChange);
  };

  const handleAddParticipant = () => {
    const cleanName = draftName.trim();
    const cleanId = draftId.trim() || String(Date.now()).slice(-10);
    if (!cleanName) return;
    commitParticipants([
      ...participants,
      {
        userId: cleanId,
        displayName: cleanName.slice(0, 64),
        position: 0,
        role: 'default',
        baseVolume: 1,
      },
    ]);
    setDraftName('');
    setDraftId('');
  };

  return (
    <Card className="flex flex-col gap-3 border-border bg-card/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="size-4 text-emerald-400" strokeWidth={1.75} />
          <div>
            <Label className="text-xs font-medium">3D Stereo Voice Separation</Label>
            <p className="text-[11px] text-muted-foreground">
              Equal-power anti-fatigue panning (default 65% spread, 35% cross-ear bleed).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" size="sm" className="text-[10px]">
            {snapshot.bridgeVoiceCapable
              ? 'Tier 1 Bridge'
              : snapshot.rpcConnected
                ? 'Tier 2 RPC'
                : 'Tier 3 Fallback'}
          </Badge>
          <Switch
            checked={spatial.enabled}
            onCheckedChange={(checked) => updateSpatial({ enabled: Boolean(checked) })}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground">Max Stereo Spread</span>
          <span className="font-mono tabular-nums">{Math.round(spatial.maxSpread * 100)}%</span>
        </div>
        <Slider
          min={0}
          max={100}
          step={5}
          value={[Math.round(spatial.maxSpread * 100)]}
          onValueChange={(val) => {
            const v = Array.isArray(val) ? val[0] : val;
            if (typeof v === 'number') updateSpatial({ maxSpread: v / 100 });
          }}
        />
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Input
          placeholder="Teammate name"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          className="h-7 text-xs"
        />
        <Input
          placeholder="Discord User ID (optional)"
          value={draftId}
          onChange={(e) => setDraftId(e.target.value)}
          className="h-7 font-mono text-xs"
        />
        <Button size="xs" variant="secondary" onClick={handleAddParticipant}>
          <Plus className="size-3" strokeWidth={1.75} />
          <span>Add</span>
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {participants.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-5 text-center text-[11px] text-muted-foreground">
            No voice participants configured yet. Connect Tier 1 Bridge or add teammates above.
          </div>
        ) : (
          participants.map((p, idx) => (
            <div
              key={p.userId}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs"
            >
              <div className="min-w-[110px] flex-1">
                <div className="truncate font-medium">{p.displayName}</div>
                <div className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {p.position < 0
                    ? `L ${Math.round(Math.abs(p.position) * 100)}%`
                    : p.position > 0
                      ? `R ${Math.round(p.position * 100)}%`
                      : 'Center'}
                </div>
              </div>

              <div className="w-32">
                <Slider
                  min={-100}
                  max={100}
                  step={5}
                  value={[Math.round(p.position * 100)]}
                  onValueChange={(val) => {
                    const v = Array.isArray(val) ? val[0] : val;
                    if (typeof v !== 'number') return;
                    const next = participants.slice();
                    next[idx] = { ...p, position: v / 100 };
                    commitParticipants(next);
                  }}
                />
              </div>

              <div className="flex items-center gap-1">
                {ROLES.map((r) => (
                  <Button
                    key={r}
                    size="xs"
                    variant={p.role === r ? 'secondary' : 'ghost'}
                    className="h-6 px-1.5 text-[10px] uppercase"
                    onClick={() => {
                      const next = participants.slice();
                      next[idx] = { ...p, role: r };
                      commitParticipants(next);
                    }}
                  >
                    {r}
                  </Button>
                ))}
              </div>

              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove ${p.displayName}`}
                onClick={() => commitParticipants(participants.filter((x) => x.userId !== p.userId))}
              >
                <Trash2 className="size-3.5" strokeWidth={1.75} />
              </Button>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
