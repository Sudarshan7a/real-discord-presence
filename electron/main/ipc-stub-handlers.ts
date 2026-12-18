import { z } from 'zod';
import type { StubCoordinator } from '../../src/core/stub-coordinator';
import { sanitizeExecutableRelativePath } from '../../src/games/executable-resolver';
import { handleIpc } from './ipc-handlers';

const SetEnabledInputSchema = z.object({
  enabled: z.boolean(),
});

const SetOverrideInputSchema = z.object({
  appId: z.string().min(1).max(64),
  executableName: z.string().max(260).nullable(),
});

export interface StubIpcDependencies {
  getStubCoordinator: () => StubCoordinator | null;
}

export function registerStubIpcHandlers(deps: StubIpcDependencies): void {
  const requireCoord = (): StubCoordinator => {
    const coord = deps.getStubCoordinator();
    if (!coord) throw new Error('StubCoordinator is not initialized');
    return coord;
  };

  handleIpc('stub:getState', async (_e, appId) => {
    const coord = requireCoord();
    if (appId) {
      coord.inspectForApp(appId);
      await coord.refreshPipeCount(appId);
    }
    return coord.getState();
  });

  handleIpc('stub:setEnabled', (_e, rawInput) => {
    const input = SetEnabledInputSchema.parse(rawInput);
    return requireCoord().setEnabled(input.enabled);
  });

  handleIpc('stub:setExecutableOverride', (_e, rawInput) => {
    const input = SetOverrideInputSchema.parse(rawInput);
    if (input.executableName !== null) {
      const safe = sanitizeExecutableRelativePath(input.executableName);
      if (!safe) {
        throw new Error(`Unsafe executable override rejected: ${input.executableName}`);
      }
      return requireCoord().setExecutableOverride(input.appId, safe);
    }
    return requireCoord().setExecutableOverride(input.appId, null);
  });

  handleIpc('stub:clearCache', async () => {
    return requireCoord().clearCache();
  });
}
