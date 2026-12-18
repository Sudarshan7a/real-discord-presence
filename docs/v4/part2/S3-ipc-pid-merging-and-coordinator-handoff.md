# Phase S3: HardenedDiscordIpc PID Merging & V3RuntimeCoordinator Live Handoff

## 1. Objective & Scope
Wire `StubProcessManager` into `HardenedDiscordIpc`, `PresenceManager`, `ProcessWatcher`, and `V3RuntimeCoordinator` so that:
1. Discord merges the stub `.exe` detection and `SET_ACTIVITY` payload into **one single profile card** (zero duplicate cards).
2. `ProcessWatcher` never falsely detects our own stub as a real game (preventing infinite detection loops and keeping the Rust Vision sidecar at `0 MB` RAM).
3. Launching the real game mid-stub immediately terminates the stub and hands off cleanly to live V4 detection.

## 2. Target Files & Updates
- `src/discord/ipc-client.ts` — Add optional `pid?: number` parameter to `setActivity(activity, { pid })`, emitting `args: { pid: options?.pid ?? process.pid, activity }`
- `src/core/presence-manager.ts` — Enforce strict `application_id` equality between stub and IPC pipe; coordinate atomic start/stop sequences
- `src/core/process-watcher.ts` — Support `ignorePids: Set<number>` so active stub PIDs are excluded from real-game matches
- `src/core/v3-runtime-coordinator.ts` — Manage manual-stub lifecycle, real-game takeover hook, multi-Discord pipe detection (`discoverDiscordPipes().length > 1`), and `120s` history-eligibility timer
- `electron/main/index.ts` — Call `stubManager.sweepOrphanedStub()` on boot and `await coordinator.shutdown()` inside `app.on('before-quit')`
- `tests/stub/coordinator-handoff.test.ts` — Integration tests for PID merging, self-detection suppression, real-game takeover, and multi-pipe warning

## 3. Coordinated Start / Stop / Takeover Sequences

### 3.1 Manual Session Start (with `syncLastPlayedStub: true`)
1. Run `StubSafetyPolicy.evaluate(appId, resolvedExe)`.
2. If allowed: `const stub = await stubManager.start(appId, resolvedExe)`.
3. Register `stub.pid` in `processWatcher.setIgnoredPid(stub.pid)`.
4. Connect `HardenedDiscordIpc` using the **exact same `appId`**.
5. Send `ipc.setActivity(activityPayload, { pid: stub.pid })`.
6. Start monotonic eligibility timer (`startedAtMs = Date.now()`, marks `historyEligible = true` once elapsed `>= 120_000` ms).

### 3.2 Coordinated Session Stop (No Lingering Bare Card)
Execute IPC clear and stub stdin close concurrently inside a tight `< 100ms` window:
```ts
await Promise.allSettled([
  presenceManager.clearActivity(),
  stubManager.stop(),
]);
processWatcher.setIgnoredPid(null);
```

### 3.3 Real-Game Takeover Hook
When `ProcessWatcher` detects a real game executable running on `realPid !== stub.pid`:
1. Immediately invoke `await stubManager.stop()` and log `stub:yielded_to_real_game`.
2. Clear `ignorePid` and rebind `PresenceManager` `args.pid` to `realPid`.
3. Hand off seamlessly to V4 live channels (`C1`–`C6`) for that game.

## 4. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/stub/coordinator-handoff.test.ts
```
**Acceptance Criteria:**
- `SET_ACTIVITY` sends `args.pid === stub.pid` when stub is active, `args.pid === realGamePid` when real game is active, and `args.pid === process.pid` in IPC-only mode.
- `ProcessWatcher` never triggers V4 detectors on `stub.pid`.
- Detecting a real game PID mid-stub terminates the stub cleanly in `< 200ms`.
