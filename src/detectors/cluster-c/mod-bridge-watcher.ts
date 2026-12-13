import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';
import { sanitizeWindowText, WINDOW_TITLE_GAME_IDS } from './window-title-detector';

export const MAX_BRIDGE_FILE_BYTES = 64 * 1024;

export const ModBridgePayloadSchema = z.object({
  gameId: z.string().min(1).max(64).optional(),
  activityId: z.string().min(1).max(64),
  slots: z.record(z.string().min(1).max(64), z.string().max(128)).default({}),
  confidence: z.number().min(0).max(1).optional(),
  updatedAt: z.number().int().nonnegative().optional(),
  inGameTimestampStart: z.number().int().nonnegative().optional(),
  inGameTimestampEnd: z.number().int().nonnegative().optional(),
});

export type ModBridgePayload = z.infer<typeof ModBridgePayloadSchema>;

export const CLUSTER_C_BRIDGE_GAMES = [
  ...WINDOW_TITLE_GAME_IDS,
  'gta-v-fivem',
  'rdr2-redm',
] as const;

export interface ModBridgeWatcherOptions {
  bridgesDir?: string;
  maxAgeMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  now?: () => number;
  onWarning?: (message: string) => void;
}

export function resolveDefaultBridgesDir(): string {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'game-presence-emulator', 'bridges');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ModBridgeWatcher implements DetectorPlugin {
  public readonly id = 'cluster-c-mod-bridge';
  public readonly cluster = 'C_WINDOW_MOD' as const;
  public readonly gameIds = [...CLUSTER_C_BRIDGE_GAMES];

  private readonly bridgesDir: string;
  private readonly maxAgeMs: number | null;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly nowFn: () => number;
  private readonly onWarning?: (message: string) => void;

  constructor(options: ModBridgeWatcherOptions = {}) {
    this.bridgesDir = options.bridgesDir ?? resolveDefaultBridgesDir();
    this.maxAgeMs = options.maxAgeMs ?? null;
    this.maxRetries = Math.max(1, options.maxRetries ?? 3);
    this.retryDelayMs = Math.max(0, options.retryDelayMs ?? 25);
    this.nowFn = options.now ?? (() => Date.now());
    this.onWarning = options.onWarning;
  }

  public getBridgesDir(): string {
    return this.bridgesDir;
  }

  public getBridgeFilePath(gameId: string): string {
    const safeGameId = path.basename(gameId).replace(/[^a-zA-Z0-9._-]/g, '');
    return path.join(this.bridgesDir, `${safeGameId}.json`);
  }

  public async readBridge(gameId: string): Promise<DetectedGameState | null> {
    const filePath = this.getBridgeFilePath(gameId);
    for (let attempt = 0; attempt < this.maxRetries; attempt += 1) {
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(filePath);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') return null;
        if ((code === 'EBUSY' || code === 'EACCES') && attempt + 1 < this.maxRetries) {
          await delay(this.retryDelayMs * (attempt + 1));
          continue;
        }
        return null;
      }

      if (!stat.isFile()) return null;
      if (stat.size > MAX_BRIDGE_FILE_BYTES) {
        this.onWarning?.(`Rejected oversized mod bridge JSON (${stat.size} bytes) for ${gameId}`);
        return null;
      }
      if (stat.size === 0) {
        if (attempt + 1 < this.maxRetries) {
          await delay(this.retryDelayMs * (attempt + 1));
          continue;
        }
        return null;
      }

      try {
        const raw = await fs.promises.readFile(filePath, 'utf8');
        const parsedJson: unknown = JSON.parse(raw);
        const validated = ModBridgePayloadSchema.safeParse(parsedJson);
        if (!validated.success) {
          this.onWarning?.(`Invalid mod bridge JSON schema for ${gameId}`);
          return null;
        }

        const data = validated.data;
        if (data.gameId && data.gameId !== gameId) {
          this.onWarning?.(`Mismatched bridge gameId (${data.gameId}) in ${gameId}.json`);
          return null;
        }

        const now = this.nowFn();
        if (this.maxAgeMs !== null && data.updatedAt !== undefined && now - data.updatedAt > this.maxAgeMs) {
          return null;
        }

        const sanitizedSlots: Record<string, string> = {};
        for (const [k, v] of Object.entries(data.slots)) {
          const cleanKey = sanitizeWindowText(k, 48);
          const cleanVal = sanitizeWindowText(v, 96);
          if (cleanKey && cleanVal) {
            sanitizedSlots[cleanKey] = cleanVal;
          }
        }

        return {
          gameId,
          cluster: 'C_WINDOW_MOD',
          priority: 'DETECTOR_TIER_C',
          activityId: sanitizeWindowText(data.activityId, 64),
          slots: sanitizedSlots,
          confidence: data.confidence ?? 0.95,
          detectedAt: data.updatedAt ?? now,
          sourceLabel: 'Authorized Mod Bridge',
          inGameTimestampStart: data.inGameTimestampStart,
          inGameTimestampEnd: data.inGameTimestampEnd,
        };
      } catch {
        if (attempt + 1 < this.maxRetries) {
          await delay(this.retryDelayMs * (attempt + 1));
          continue;
        }
        this.onWarning?.(`Malformed mod bridge JSON for ${gameId}`);
        return null;
      }
    }
    return null;
  }

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    return this.readBridge(pack.gameId);
  }
}
