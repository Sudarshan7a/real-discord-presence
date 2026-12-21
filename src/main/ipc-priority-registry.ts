import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import {
  PriorityRegistryConfigSchema,
  type PriorityRegistryConfig,
  type PriorityRegistryDiagnostics,
} from '../native-engine/priority-registry-types';

export const PRIORITY_REGISTRY_IPC_CHANNELS = {
  getConfig: 'priority-registry:get-config',
  updateConfig: 'priority-registry:update-config',
  getDiagnostics: 'priority-registry:get-diagnostics',
  diagnosticsUpdated: 'priority-registry:diagnostics-updated',
} as const;

export interface PriorityRegistryIpcDeps {
  getConfig: () => PriorityRegistryConfig;
  saveConfig: (next: PriorityRegistryConfig) => Promise<void> | void;
  getDiagnostics: () => PriorityRegistryDiagnostics;
  onConfigApplied: (next: PriorityRegistryConfig) => Promise<void> | void;
  getRendererWebContents: () => WebContents | null;
}

export interface PriorityRegistryIpcHandle {
  broadcastDiagnostics(snapshot: PriorityRegistryDiagnostics): void;
  dispose(): void;
}

/**
 * Registers strict, Zod-validated IPC handlers for Activity Priority &amp;
 * Registered Games settings and Live Signal Inspector telemetry.
 */
export function registerPriorityRegistryIpc(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  deps: PriorityRegistryIpcDeps,
): PriorityRegistryIpcHandle {
  const handleGetConfig = (): PriorityRegistryConfig => deps.getConfig();

  const handleUpdateConfig = async (
    _event: IpcMainInvokeEvent,
    rawPatch: unknown,
  ): Promise<PriorityRegistryConfig> => {
    const current = deps.getConfig();
    const mergedCandidate =
      rawPatch && typeof rawPatch === 'object' && !Array.isArray(rawPatch)
        ? { ...current, ...(rawPatch as Record<string, unknown>) }
        : rawPatch;

    const validated = PriorityRegistryConfigSchema.parse(mergedCandidate);
    await deps.saveConfig(validated);
    await deps.onConfigApplied(validated);
    return validated;
  };

  const handleGetDiagnostics = (): PriorityRegistryDiagnostics =>
    deps.getDiagnostics();

  ipcMain.handle(PRIORITY_REGISTRY_IPC_CHANNELS.getConfig, handleGetConfig);
  ipcMain.handle(PRIORITY_REGISTRY_IPC_CHANNELS.updateConfig, handleUpdateConfig);
  ipcMain.handle(
    PRIORITY_REGISTRY_IPC_CHANNELS.getDiagnostics,
    handleGetDiagnostics,
  );

  return {
    broadcastDiagnostics(snapshot) {
      const wc = deps.getRendererWebContents();
      if (!wc || wc.isDestroyed()) return;
      wc.send(PRIORITY_REGISTRY_IPC_CHANNELS.diagnosticsUpdated, snapshot);
    },

    dispose() {
      ipcMain.removeHandler(PRIORITY_REGISTRY_IPC_CHANNELS.getConfig);
      ipcMain.removeHandler(PRIORITY_REGISTRY_IPC_CHANNELS.updateConfig);
      ipcMain.removeHandler(PRIORITY_REGISTRY_IPC_CHANNELS.getDiagnostics);
    },
  };
}
