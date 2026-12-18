import type {
  ActiveEngineId,
  DriverMode,
  DriverStatus,
  GameLaunchDescriptor,
  LifecycleSnapshot,
  NativeBlockReason,
  RpcActivityFrame,
} from '../shared/native-driver-schema';

export interface NativeDetectionDriver {
  readonly id: ActiveEngineId;
  isAvailable(): boolean;
  start(game: GameLaunchDescriptor, rpc: RpcActivityFrame | null): Promise<{ pid: number | null }>;
  updateRpc(rpc: RpcActivityFrame | null): Promise<void>;
  stop(): Promise<void>;
  getStatus(): DriverStatus;
}

export interface PresenceRpcBinder {
  setBoundPid(pid: number | null): void;
  clearActivity(): Promise<void>;
  bindApplication?(
    applicationId: string,
    pid: number | null,
    rpc: RpcActivityFrame | null
  ): Promise<void>;
}

export interface ProcessWatcherGuard {
  setIgnoredPid(pid: number | null): void;
}

export interface NativeLifecycleLogger {
  info(category: string, message: string, meta?: Record<string, unknown>): void;
  warn(category: string, message: string, meta?: Record<string, unknown>): void;
  error(category: string, message: string, meta?: Record<string, unknown>): void;
}

export interface DriverSelectionResult {
  engineId: ActiveEngineId | null;
  blockReason?: NativeBlockReason | null;
  detail?: string | null;
}

export type DriverSelector = (ctx: {
  game: GameLaunchDescriptor;
  mode: DriverMode;
  drivers: ReadonlyMap<ActiveEngineId, NativeDetectionDriver>;
}) => Promise<DriverSelectionResult> | DriverSelectionResult;

export interface ActivityLifecycleManagerOptions {
  drivers: NativeDetectionDriver[];
  presence: PresenceRpcBinder;
  processWatcher: ProcessWatcherGuard;
  logger?: NativeLifecycleLogger;
  initialMode?: DriverMode;
  settleGapMs?: number;
  historyEligibleMs?: number;
  monotonicNow?: () => number;
  wallNow?: () => number;
  driverSelector?: DriverSelector;
  onSnapshotChanged?: (snapshot: LifecycleSnapshot) => void;
}
