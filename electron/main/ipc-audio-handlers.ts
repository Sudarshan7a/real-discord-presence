import { z } from 'zod';
import type { ConsoleBridgeServer } from '../../src/core/console-bridge-server';
import type { AudioAutomationCoordinator } from '../../src/v4/audio/audio-automation-coordinator';
import {
  FocusModeConfigSchema,
  FocusSignalSchema,
  SpatialVoiceConfigSchema,
  VoiceParticipantSchema,
} from '../../src/v4/audio/schemas';
import {
  buildVoiceApplyBatchMessage,
  buildVoiceRestoreAllMessage,
  parseVoiceChannelSnapshot,
} from './bridge/voice-bridge-protocol';
import { handleIpc } from './ipc-handlers';
import { sendToRenderer } from './window';

export interface AudioIpcDeps {
  coordinator: AudioAutomationCoordinator;
  bridgeServer: ConsoleBridgeServer;
}

export function createVoiceBridgePort(bridgeServer: ConsoleBridgeServer) {
  return {
    isConnected: () => bridgeServer.isConnected(),
    isVoiceCapable: () => bridgeServer.isVoiceCapable(),
    sendVoiceBatch: (commands: Parameters<typeof buildVoiceApplyBatchMessage>[0]) => {
      bridgeServer.sendRawJson(buildVoiceApplyBatchMessage(commands));
    },
    sendVoiceRestoreAll: () => {
      bridgeServer.sendRawJson(buildVoiceRestoreAllMessage());
    },
  };
}

export function registerAudioIpcHandlers(deps: AudioIpcDeps): () => void {
  const { coordinator, bridgeServer } = deps;

  const onBridgeMessage = (raw: string) => {
    const snap = parseVoiceChannelSnapshot(raw);
    if (snap && snap.participants.length > 0 && coordinator.getSnapshot().participants.length === 0) {
      coordinator.setParticipants(snap.participants);
    }
  };
  const onAudioState = (snapshot: ReturnType<AudioAutomationCoordinator['getSnapshot']>) => {
    sendToRenderer('audio:stateChanged', snapshot);
  };

  bridgeServer.on('clientMessage', onBridgeMessage);
  coordinator.on('stateChanged', onAudioState);

  handleIpc('audio:getSnapshot', () => coordinator.getSnapshot());
  handleIpc('audio:updateFocusConfig', (_e, rawPatch) => {
    const patch = FocusModeConfigSchema.partial().parse(rawPatch ?? {});
    return coordinator.updateFocusConfig(patch);
  });
  handleIpc('audio:updateSpatialConfig', async (_e, rawPatch) => {
    const patch = SpatialVoiceConfigSchema.partial().parse(rawPatch ?? {});
    return coordinator.updateSpatialConfig(patch);
  });
  handleIpc('audio:setParticipants', (_e, rawList) => {
    const list = z.array(VoiceParticipantSchema).max(24).parse(rawList ?? []);
    return coordinator.setParticipants(list);
  });
  handleIpc('audio:triggerTestFocus', (_e, rawSig) => {
    const signal = FocusSignalSchema.parse(rawSig);
    return coordinator.ingestFocusSignal(signal);
  });
  handleIpc('audio:restoreAll', () => coordinator.restoreAll());
  handleIpc('audio:getNowPlaying', () => coordinator.queryNowPlaying());

  return () => {
    bridgeServer.off('clientMessage', onBridgeMessage);
    coordinator.off('stateChanged', onAudioState);
  };
}
