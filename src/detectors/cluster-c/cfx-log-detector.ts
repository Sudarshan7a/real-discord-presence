import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';
import { LogTailEngine } from '../cluster-b/log-tail-engine';
import { expandWindowsPathVars, resolveNewestMatchingFile } from '../cluster-b/log-rule-profiles';
import { sanitizeWindowText } from './window-title-detector';

const IPV4_REGEX = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g;
const IPV6_BRACKET_REGEX = /\[[0-9a-fA-F:]+\](?::\d{1,5})?/g;

export function maskRawIpAddresses(text: string): string {
  return text.replace(IPV4_REGEX, '[Protected Server]').replace(IPV6_BRACKET_REGEX, '[Protected Server]');
}

export const CFX_GAME_LOG_PATTERNS: Record<'gta-v-fivem' | 'rdr2-redm', string[]> = {
  'gta-v-fivem': ['%LocalAppData%\\FiveM\\FiveM.app\\logs\\CitizenFX*.log'],
  'rdr2-redm': ['%LocalAppData%\\RedM\\RedM.app\\logs\\CitizenFX*.log'],
};

export interface CfxLogDetectorOptions {
  logPathsByGame?: Partial<Record<'gta-v-fivem' | 'rdr2-redm', string[]>>;
  onNativeRpcStateChange?: (gameId: string, active: boolean) => void;
  now?: () => number;
}

export class CfxLogDetector implements DetectorPlugin {
  public readonly id = 'cluster-c-cfx-log';
  public readonly cluster = 'C_WINDOW_MOD' as const;
  public readonly gameIds = ['gta-v-fivem', 'rdr2-redm'];

  private readonly tailer = new LogTailEngine();
  private readonly logPathsByGame: Record<'gta-v-fivem' | 'rdr2-redm', string[]>;
  private readonly onNativeRpcStateChange?: (gameId: string, active: boolean) => void;
  private readonly nowFn: () => number;
  private readonly latestState = new Map<string, DetectedGameState>();
  private readonly nativeRpcActive = new Map<string, boolean>();

  constructor(options: CfxLogDetectorOptions = {}) {
    this.logPathsByGame = {
      'gta-v-fivem': options.logPathsByGame?.['gta-v-fivem'] ?? CFX_GAME_LOG_PATTERNS['gta-v-fivem'],
      'rdr2-redm': options.logPathsByGame?.['rdr2-redm'] ?? CFX_GAME_LOG_PATTERNS['rdr2-redm'],
    };
    this.onNativeRpcStateChange = options.onNativeRpcStateChange;
    this.nowFn = options.now ?? (() => Date.now());
  }

  public isNativeRpcActive(gameId: string): boolean {
    return this.nativeRpcActive.get(gameId) === true;
  }

  public parseLine(gameId: 'gta-v-fivem' | 'rdr2-redm', rawLine: string, pack?: GameActivityPack): DetectedGameState | null {
    const clean = sanitizeWindowText(maskRawIpAddresses(rawLine), 220);
    if (!clean) return null;

    const activityId = gameId === 'gta-v-fivem' ? 'los-santos' : 'frontier-rp';
    const slots: Record<string, string> = {
      mode: gameId === 'gta-v-fivem' ? 'FiveM RP' : 'RedM RP',
    };

    if (/SetDiscordAppId|DiscordSetRichPresence|discord-rpc|NativeRPC active/i.test(clean)) {
      const prev = this.nativeRpcActive.get(gameId) === true;
      this.nativeRpcActive.set(gameId, true);
      if (!prev) this.onNativeRpcStateChange?.(gameId, true);

      const yieldNative = pack?.nativeRpcPolicy.defaultYieldToNative ?? true;
      const state: DetectedGameState = {
        gameId,
        cluster: 'C_WINDOW_MOD',
        priority: yieldNative ? 'NATIVE_YIELD' : 'DETECTOR_TIER_C',
        activityId,
        slots: { ...slots, ...(gameId === 'gta-v-fivem' ? { activity: 'Native Server RPC' } : { region: 'Native Server RPC' }) },
        confidence: 0.95,
        detectedAt: this.nowFn(),
        sourceLabel: 'CitizenFX Native RPC',
      };
      this.latestState.set(gameId, state);
      return state;
    }

    if (/Connecting to ([^,;]+)/i.test(clean) || /Server:\s*([^,;]+)/i.test(clean)) {
      const match = clean.match(/(?:Connecting to|Server:)\s*([^,;]+)/i);
      const serverName = sanitizeWindowText(match?.[1] ?? '[Protected Server]', 64);
      if (gameId === 'gta-v-fivem') slots.activity = serverName;
      else slots.region = serverName;

      const yieldNative = (pack?.nativeRpcPolicy.defaultYieldToNative ?? false) && this.isNativeRpcActive(gameId);
      const state: DetectedGameState = {
        gameId,
        cluster: 'C_WINDOW_MOD',
        priority: yieldNative ? 'NATIVE_YIELD' : 'DETECTOR_TIER_C',
        activityId,
        slots,
        confidence: 0.85,
        detectedAt: this.nowFn(),
        sourceLabel: 'CitizenFX.log',
      };
      this.latestState.set(gameId, state);
      return state;
    }

    if (/Disconnect|ShutdownSession/i.test(clean)) {
      if (this.nativeRpcActive.get(gameId)) {
        this.nativeRpcActive.set(gameId, false);
        this.onNativeRpcStateChange?.(gameId, false);
      }
      const state: DetectedGameState = {
        gameId,
        cluster: 'C_WINDOW_MOD',
        priority: 'DETECTOR_TIER_C',
        activityId,
        slots: { ...slots, ...(gameId === 'gta-v-fivem' ? { activity: 'Main Menu' } : { region: 'Camp' }) },
        confidence: 0.8,
        detectedAt: this.nowFn(),
        sourceLabel: 'CitizenFX.log',
      };
      this.latestState.set(gameId, state);
      return state;
    }

    return null;
  }

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    if (pack.gameId !== 'gta-v-fivem' && pack.gameId !== 'rdr2-redm') {
      return null;
    }
    const patterns = this.logPathsByGame[pack.gameId].map((p) => expandWindowsPathVars(p));
    const logFile = resolveNewestMatchingFile(patterns);
    if (!logFile) return this.latestState.get(pack.gameId) ?? null;

    const lines = await this.tailer.readNewLines(logFile);
    for (const line of lines) {
      this.parseLine(pack.gameId, line, pack);
    }
    return this.latestState.get(pack.gameId) ?? null;
  }
}
