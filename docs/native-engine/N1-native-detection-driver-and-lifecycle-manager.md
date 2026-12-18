# Phase N1: Unified NativeDetectionDriver Interface & ActivityLifecycleManager

## 1. Objective & Scope
Design the engine-agnostic contract and deterministic state machine shared by **Engine B (Console Loopback Bridge)**, **Engine A (Rust Win32 GUI Stub)**, and **IPC-Only fallback**, ensuring clean game switching (`A -> B -> Stop`), zero orphan processes, zero duplicate Discord cards, and strict `ProcessWatcher` self-detection suppression.

## 2. Target Files & LOC Budgets
- `src/shared/native-driver-schema.ts` (< 180 LOC) — Zod schemas for `DriverMode`, `ActiveEngineId`, `GameLaunchDescriptor`, `RpcActivityFrame`, `DriverStatus`, `LifecycleSnapshot`
- `src/core/native-detection-driver.ts` (< 120 LOC) — `NativeDetectionDriver` TypeScript interface
- `src/core/activity-lifecycle-manager.ts` (< 260 LOC) — Serialized state machine coordinating native drivers, `PresenceManager`, and `ProcessWatcher`
- `tests/native/lifecycle-manager.test.ts` (< 220 LOC) — Deterministic unit tests with mock drivers

## 3. Core Data Contracts (`src/shared/native-driver-schema.ts`)
```ts
import { z } from 'zod';

export const DriverModeSchema = z.enum([
  'auto',
  'console_bridge',
  'win32_stub',
  'ipc_only',
]);

export const GameLaunchDescriptorSchema = z.object({
  packId: z.string().min(1),
  applicationId: z.string().regex(/^[0-9]{17,20}$/),
  name: z.string().min(1).max(128),
  exeName: z.string().nullable(),
  relativePath: z.string().nullable(),
  arguments: z.array(z.string()).default([]),
  steamAppId: z.string().regex(/^[0-9]+$/).nullable().default(null),
  steamInstallDir: z.string().nullable().default(null),
  antiCheatGuard: z.enum(['none', 'vanguard', 'battleye', 'eac', 'faceit', 'ace']).default('none'),
});
```

## 4. `NativeDetectionDriver` Interface (`src/core/native-detection-driver.ts`)
```ts
export interface NativeDetectionDriver {
  readonly id: 'console_bridge' | 'win32_stub' | 'ipc_only';
  isAvailable(): boolean;
  start(game: GameLaunchDescriptor, rpc: RpcActivityFrame | null): Promise<{ pid: number | null }>;
  updateRpc(rpc: RpcActivityFrame | null): Promise<void>;
  stop(): Promise<void>;
  getStatus(): DriverStatus;
}
```

## 5. `ActivityLifecycleManager` State Machine Rules
1. **Serialized Mutex Queue:** All `startGame()`, `switchGame()`, `updateRpc()`, and `stopSession()` calls execute through an internal promise queue so rapid UI clicks never race or spawn two stubs simultaneously.
2. **Clean Game Switch (`A -> B`):**
   - Clear RPC (`setActivity(null)`) and call `activeDriver.stop()`.
   - Clear `processWatcher.setIgnoredPid(null)`.
   - Wait a configurable settle gap (`500ms` default, injectable `0ms` in unit tests) so Discord emits a clean `removed: [A]` transition before `added: [B]`.
   - Start `B` on the selected driver, register `pid` in `processWatcher.setIgnoredPid(pid)` (preventing self-detection loops), and bind `PresenceManager` to the exact same `applicationId` and `pid`.
3. **Real-Game Takeover Hook:** Expose `onRealGameDetected(realPid, packId)`. If a real game launches on `realPid !== activeStubPid`, immediately stop any active stub, log `native:yielded_to_real_game`, and hand off cleanly to live detection.
4. **History Eligibility Timer:** Track monotonic `startedAtMs`; transition `historyEligible: true` once elapsed `>= 120_000` ms (`2m`).
5. **Graceful App Shutdown:** Expose `shutdown()` wired into Electron's `app.on('before-quit')` to guarantee zero lingering stubs or stale Discord statuses.

## 6. Automated Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/native/lifecycle-manager.test.ts
```

## 7. HARD STOP — YOUR TURN TO TEST (Human Verification Gate)
After automated tests pass, **STOP IMMEDIATELY** and ask the user to:
1. Run `pnpm run audit:safety && pnpm typecheck && pnpm test tests/native/lifecycle-manager.test.ts`.
2. Confirm all lifecycle transition tests (`A -> B -> C -> Stop`, rapid double-click serialization, and real-game takeover) pass with `0` failures.
3. Reply: **"N1 PASS — proceed to Phase N2."**
