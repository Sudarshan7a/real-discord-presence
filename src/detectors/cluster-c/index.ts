import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';
import { CfxLogDetector, type CfxLogDetectorOptions, maskRawIpAddresses } from './cfx-log-detector';
import { ModBridgeWatcher, type ModBridgeWatcherOptions } from './mod-bridge-watcher';
import { parseWindowTitle, WindowTitleDetector } from './window-title-detector';

export {
  CfxLogDetector,
  maskRawIpAddresses,
  ModBridgeWatcher,
  parseWindowTitle,
  WindowTitleDetector,
};

export const CLUSTER_C_GAME_IDS = [
  'minecraft',
  'hytale',
  'world-of-warcraft',
  'geometry-dash',
  'stardew-valley',
  'the-sims-4',
  'cyberpunk-2077',
  'gta-v-fivem',
  'rdr2-redm',
  'rocket-league',
] as const;

export interface ClusterCRegistry {
  plugins: DetectorPlugin[];
  windowTitle: WindowTitleDetector;
  modBridge: ModBridgeWatcher;
  cfxLog: CfxLogDetector;
  pollGame(pack: GameActivityPack, context?: { windowTitle?: string }): Promise<DetectedGameState | null>;
}

export function createClusterCDetectors(options?: {
  modBridge?: ModBridgeWatcherOptions;
  cfxLog?: CfxLogDetectorOptions;
  getWindowTitle?: (pack: GameActivityPack) => Promise<string | null> | string | null;
}): ClusterCRegistry {
  const modBridge = new ModBridgeWatcher(options?.modBridge);
  const cfxLog = new CfxLogDetector(options?.cfxLog);
  const windowTitle = new WindowTitleDetector({ getWindowTitle: options?.getWindowTitle });

  const plugins: DetectorPlugin[] = [modBridge, cfxLog, windowTitle];

  return {
    plugins,
    windowTitle,
    modBridge,
    cfxLog,
    async pollGame(pack: GameActivityPack, context?: { windowTitle?: string }) {
      const fromBridge = await modBridge.poll(pack);
      if (fromBridge) return fromBridge;

      if (pack.gameId === 'gta-v-fivem' || pack.gameId === 'rdr2-redm') {
        const fromCfx = await cfxLog.poll(pack);
        if (fromCfx) return fromCfx;
      }

      return windowTitle.poll(pack, context);
    },
  };
}
