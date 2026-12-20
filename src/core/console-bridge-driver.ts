import { sanitizeActivity } from '../discord/payload-sanitizer';
import { resolveBridgeAssetRef } from '../shared/discord-assets';
import type { DriverStatus, GameLaunchDescriptor, RpcActivityFrame } from '../shared/native-driver-schema';
import type { ConsoleBridgeServer, BridgeGamePayload } from './console-bridge-server';
import type { NativeDetectionDriver } from './native-detection-driver';

export const DEFAULT_BRIDGE_VIRTUAL_PID = 14820;

export interface ConsoleBridgeDriverOptions {
  virtualPid?: number;
  now?: () => number;
}

function buildBridgeGamePayload(game: GameLaunchDescriptor): BridgeGamePayload {
  const safeFolder = game.name.replace(/[^a-zA-Z0-9 _.-]/g, '').trim() || game.packId;
  const exeName = (game.exeName ?? `${game.packId}.exe`).replace(/^>+/, '');
  const rel = (game.relativePath ?? exeName).replace(/^>+/, '').replace(/\\/g, '/').toLowerCase();
  return {
    applicationId: game.applicationId,
    name: game.name,
    exeName,
    exePath: `c:/program files/${safeFolder.toLowerCase()}/${rel}`,
    steamAppId: game.steamAppId ?? null,
  };
}

function buildBridgeActivityPayload(
  game: GameLaunchDescriptor,
  rpc: RpcActivityFrame | null
): Record<string, unknown> | null {
  if (!rpc) return null;
  const sanitized = sanitizeActivity({
    name: rpc.name ?? game.name,
    type: rpc.type,
    statusDisplayType: rpc.statusDisplayType,
    details: rpc.details,
    detailsUrl: rpc.detailsUrl,
    state: rpc.state,
    stateUrl: rpc.stateUrl,
    startTimestamp: rpc.startTimestamp ?? undefined,
    endTimestamp: rpc.endTimestamp ?? undefined,
    largeImage: resolveBridgeAssetRef(rpc.largeImage, game.applicationId),
    largeText: rpc.largeText,
    largeUrl: rpc.largeUrl,
    smallImage: resolveBridgeAssetRef(rpc.smallImage, game.applicationId),
    smallText: rpc.smallText,
    smallUrl: rpc.smallUrl,
    partySize: rpc.partySize,
    buttons: rpc.buttons,
  });

  const toMs = (t?: number | null) => (typeof t === 'number' && t > 0 ? (t < 1_000_000_000_000 ? t * 1000 : t) : undefined);
  const startMs = toMs(rpc.startTimestamp);
  const endMs = toMs(rpc.endTimestamp);

  return {
    application_id: game.applicationId,
    name: sanitized.name ?? game.name,
    ...sanitized,
    ...(startMs || endMs ? { timestamps: { ...(startMs ? { start: startMs } : {}), ...(endMs ? { end: endMs } : {}) } } : {}),
  };
}

export class ConsoleBridgeDriver implements NativeDetectionDriver {
  public readonly id = 'console_bridge' as const;
  private readonly virtualPid: number;
  private readonly nowFn: () => number;
  private activeGame: GameLaunchDescriptor | null = null;
  private startedAtMs: number | null = null;

  constructor(
    private readonly server: ConsoleBridgeServer,
    opts: ConsoleBridgeDriverOptions = {}
  ) {
    this.virtualPid = opts.virtualPid ?? DEFAULT_BRIDGE_VIRTUAL_PID;
    this.nowFn = opts.now ?? (() => Date.now());
  }

  public isAvailable(): boolean {
    return this.server.isConnected();
  }

  public async start(
    game: GameLaunchDescriptor,
    rpc: RpcActivityFrame | null
  ): Promise<{ pid: number | null }> {
    if (!this.server.isConnected()) {
      throw new Error('Console Bridge is not connected to Discord Desktop.');
    }
    this.activeGame = game;
    this.startedAtMs = this.nowFn();
    this.server.publishState({
      type: 'SET_STATE',
      pid: this.virtualPid,
      startedAtMs: this.startedAtMs,
      game: buildBridgeGamePayload(game),
      activity: buildBridgeActivityPayload(game, rpc),
    });
    return { pid: this.virtualPid };
  }

  public async updateRpc(rpc: RpcActivityFrame | null): Promise<void> {
    if (!this.activeGame || !this.server.isConnected()) return;
    this.server.publishState({
      type: 'SET_STATE',
      pid: this.virtualPid,
      startedAtMs: this.startedAtMs ?? this.nowFn(),
      game: buildBridgeGamePayload(this.activeGame),
      activity: buildBridgeActivityPayload(this.activeGame, rpc),
    });
  }

  public async stop(): Promise<void> {
    this.activeGame = null;
    this.startedAtMs = null;
    this.server.clearState(this.virtualPid);
  }

  public getStatus(): DriverStatus {
    const srv = this.server.getStatus();
    return {
      engineId: this.id,
      available: srv.connected,
      connected: srv.connected,
      active: this.activeGame !== null,
      pid: this.activeGame ? this.virtualPid : null,
      stagedExePath: null,
      port: srv.port,
      detail: srv.connected ? `Linked on 127.0.0.1:${srv.port}` : 'Waiting for Discord Console link',
    };
  }
}
