# Phase S2: StubProcessManager & Anti-Cheat Safety Policy

## 1. Objective & Scope
Implement the hardened Windows staging and lifecycle engine (`StubProcessManager`) paired with pre-flight safety validation (`StubSafetyPolicy`) to prevent anti-cheat collisions, elevation mismatches, Windows Defender `EBUSY` file locks, and orphaned processes.

## 2. Target Files & LOC Budgets
- `src/core/stub-safety-policy.ts` (< 160 LOC) — Pre-flight checks returning `{ allowed: boolean; blockReason: BlockReason | null }`
- `src/core/stub-process-manager.ts` (< 240 LOC) — NTFS hardlink staging, `EXDEV` copy fallback, bounded AV lock retries, spawn/stop lifecycle, `active-stub.json` persistence, startup orphan sweeper, and cache cleanup
- `tests/stub/stub-safety-policy.test.ts` — Unit tests for every block condition
- `tests/stub/stub-process-manager.test.ts` — Unit tests for NTFS hardlink, `EXDEV` fallback, `EBUSY` retry backoff, path-containment guard, and orphan sweeping

## 3. Pre-Flight Safety Policy (`src/core/stub-safety-policy.ts`)
Evaluate in strict order before spawning any stub:
1. **`NO_WIN32_EXECUTABLE`:** Block if `executable-resolver.ts` returned `tier4_ipc_only`.
2. **`REAL_GAME_RUNNING`:** Query `ProcessWatcher` (excluding any currently active stub PID). If the real game executable is already running, block stub spawn (coordinator will bind IPC to the real game PID instead).
3. **`ELEVATION_MISMATCH`:** Reuse V3's elevation check. If Electron runs elevated (Administrator) while Discord Desktop runs non-elevated, block stub spawn because Windows denies non-elevated Discord access to an elevated process's image path / command line.
4. **`ANTICHEAT_ACTIVE`:** Inspect active system processes/services read-only for guarded anti-cheat runtimes (`vgc`, `vgtray.exe`, `BEService`, `EasyAntiCheat_EOS`, `FACEITService`, `SGuard64.exe`). If the target game is in the guarded anti-cheat registry and its corresponding anti-cheat service is active, block stub spawn and fall back cleanly to IPC-only.

## 4. Staging & Lifecycle Mechanics (`src/core/stub-process-manager.ts`)
- **Staging Root:** `%LOCALAPPDATA%\game-presence-emulator\stubs\<numericAppId>\<relativePathSegments>`.
- **Containment Invariant:** Before every `fs.mkdir`, `fs.link`, `fs.copyFile`, or `fs.rm`, assert `path.resolve(target).startsWith(path.resolve(stubsRootDir) + path.sep)`.
- **NTFS Hardlink First (`fs.link`):**
  - If the staged path already exists and shares the same inode (`stat.ino === srcStat.ino`) and size as `presence-stub.exe`, reuse it directly without rewriting PE bytes (eliminating repeated Defender Real-Time Protection scans).
  - Otherwise attempt `fs.link(stubBinaryPath, stagedExePath)` first (0 extra disk bytes, instant).
  - Fall back to `fs.copyFile(stubBinaryPath, stagedExePath)` ONLY on `EXDEV` (cross-volume install).
- **Bounded AV Lock Retry:** Retry `fs.link` / `fs.copyFile` / `spawn` on transient `EBUSY` or `EPERM` with backoff delays `[150, 400, 800]` ms before surfacing a clean error.
- **Process Spawn:** `spawn(stagedExePath, parsedArgs, { cwd: path.dirname(stagedExePath), shell: false, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] })`.
- **Orphan Sweeper (`sweepOrphanedStub()`):**
  - Persist `{ pid, appId, stagedExePath, startedAtMs }` to `<userData>/state/active-stub.json` on start; remove on clean stop.
  - On Electron startup, if `active-stub.json` exists, verify that the PID is alive **and** its executable path starts with `stubsRootDir` before terminating it—never blindly kill a recycled PID belonging to another Windows process.
- **Cache Cleanup (`clearStubCache()`):** Stops any active stub first, then removes cached hardlinks/directories inside `stubsRootDir` only.

## 5. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/stub/stub-safety-policy.test.ts tests/stub/stub-process-manager.test.ts
```
