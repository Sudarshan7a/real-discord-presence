import type { VoiceApplyCommand, VoiceParticipant } from '../../../src/v4/audio/schemas';

export const BRIDGE_VOICE_ID = 'game-presence-emulator';

export interface VoiceChannelSnapshotMessage {
  bridgeId: typeof BRIDGE_VOICE_ID;
  type: 'voice:channelSnapshot';
  capable: boolean;
  participants: Array<{
    userId: string;
    displayName: string;
  }>;
}

export interface VoiceApplyBatchMessage {
  bridgeId: typeof BRIDGE_VOICE_ID;
  type: 'voice:applyBatch';
  commands: Array<{
    op: 'AUDIO_SET_LOCAL_PAN' | 'AUDIO_SET_LOCAL_VOLUME';
    userId: string;
    pan?: { left: number; right: number };
    volume?: number;
  }>;
}

export interface VoiceRestoreAllMessage {
  bridgeId: typeof BRIDGE_VOICE_ID;
  type: 'voice:restoreAll';
}

export function buildVoiceApplyBatchMessage(
  commands: readonly VoiceApplyCommand[]
): VoiceApplyBatchMessage {
  const wireCmds: VoiceApplyBatchMessage['commands'] = [];
  for (const c of commands) {
    wireCmds.push({
      op: 'AUDIO_SET_LOCAL_PAN',
      userId: c.userId,
      pan: { left: c.pan.left, right: c.pan.right },
    });
    wireCmds.push({
      op: 'AUDIO_SET_LOCAL_VOLUME',
      userId: c.userId,
      volume: Math.round(c.volume * 100),
    });
  }
  return {
    bridgeId: BRIDGE_VOICE_ID,
    type: 'voice:applyBatch',
    commands: wireCmds,
  };
}

export function buildVoiceRestoreAllMessage(): VoiceRestoreAllMessage {
  return {
    bridgeId: BRIDGE_VOICE_ID,
    type: 'voice:restoreAll',
  };
}

export function parseVoiceChannelSnapshot(raw: string): {
  capable: boolean;
  participants: VoiceParticipant[];
} | null {
  try {
    const parsed = JSON.parse(raw) as Partial<VoiceChannelSnapshotMessage>;
    if (parsed.type !== 'voice:channelSnapshot' || typeof parsed.capable !== 'boolean') {
      return null;
    }
    const list = Array.isArray(parsed.participants) ? parsed.participants : [];
    const participants: VoiceParticipant[] = list
      .filter((p) => p && typeof p.userId === 'string' && typeof p.displayName === 'string')
      .slice(0, 24)
      .map((p) => ({
        userId: p.userId.slice(0, 32),
        displayName: p.displayName.slice(0, 64),
        position: 0,
        role: 'default' as const,
        baseVolume: 1,
      }));
    return { capable: parsed.capable, participants };
  } catch {
    return null;
  }
}
