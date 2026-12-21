import { describe, expect, it, vi } from 'vitest';
import {
  PRIORITY_REGISTRY_IPC_CHANNELS,
  registerPriorityRegistryIpc,
} from '../ipc-priority-registry';
import {
  DEFAULT_PRIORITY_REGISTRY_CONFIG,
  type PriorityRegistryConfig,
  type PriorityRegistryDiagnostics,
} from '../../native-engine/priority-registry-types';

describe('ipc-priority-registry', () => {
  it('validates config patches via Zod, persists, notifies engines, and broadcasts diagnostics', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const fakeIpcMain = {
      handle: vi.fn((ch: string, fn: (...args: unknown[]) => unknown) => {
        handlers.set(ch, fn);
      }),
      removeHandler: vi.fn((ch: string) => {
        handlers.delete(ch);
      }),
    };

    let stored: PriorityRegistryConfig = { ...DEFAULT_PRIORITY_REGISTRY_CONFIG };
    const onConfigApplied = vi.fn();
    const send = vi.fn();

    const diagnostics: PriorityRegistryDiagnostics = {
      activePidSource: 'engine-b',
      activePid: 915001,
      storeHooks: null,
      lastRegisteredGamesSync: null,
    };

    const handle = registerPriorityRegistryIpc(fakeIpcMain, {
      getConfig: () => stored,
      saveConfig: (next) => {
        stored = next;
      },
      getDiagnostics: () => diagnostics,
      onConfigApplied,
      getRendererWebContents: () =>
        ({
          isDestroyed: () => false,
          send,
        }) as unknown as Electron.WebContents,
    });

    const updateHandler = handlers.get(PRIORITY_REGISTRY_IPC_CHANNELS.updateConfig)!;
    const updated = (await updateHandler(
      {},
      {
        priorityMode: 'top_priority',
        suppressedAppNames: ['Freebuff', 'freebuff', '  Cursor  '],
      },
    )) as PriorityRegistryConfig;

    expect(updated.priorityMode).toBe('top_priority');
    expect(updated.suppressedAppNames).toEqual(['Freebuff', 'Cursor']);
    expect(onConfigApplied).toHaveBeenCalledWith(updated);

    // Rejects invalid enum values from renderer
    await expect(
      updateHandler({}, { priorityMode: 'hacked_mode' }),
    ).rejects.toThrow();

    // Broadcasts live diagnostics to renderer
    handle.broadcastDiagnostics(diagnostics);
    expect(send).toHaveBeenCalledWith(
      PRIORITY_REGISTRY_IPC_CHANNELS.diagnosticsUpdated,
      diagnostics,
    );

    handle.dispose();
    expect(handlers.size).toBe(0);
  });
});
