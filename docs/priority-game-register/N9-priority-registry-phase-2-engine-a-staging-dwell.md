# N9 — Phase 2: Engine A Relative-Suffix Staging, Dwell Guard & Stub PID Merging

**Track:** Track A (Native Priority) + Track B (Native Registered Games Persistence)  
**Depends On:** Phase 0 (`priority-registry-types.ts`), Phase 1 (`detectable-catalog.ts`)  
**Runtime Impact:** Improves native Engine A detection rate and priority even when the user does not enable the Engine B Console Bridge. `StubSafetyPolicy` remains strictly enforced (Engine A never spawns while kernel anti-cheat such as Vanguard `vgc` is active).

---

## 1. Root Causes Fixed in This Phase

1. **Nested Relative Path Mismatch:** Discord's native scanner (`discord_utils`) checks whether a running executable's normalized path ends with the detectable catalog's `executable.name` (e.g., `game/bin/win64/cs2.exe`). Flat staging (`<cache>/cs2.exe`) fails suffix matching.
2. **Command-Line Argument Pollution:** When a detectable game requires specific `arguments` (e.g., `-steam`), passing custom stub flags like `--title "CS2"` pollutes `cmdLine` and can cause argument-parsing crashes. Passing stub metadata via environment variables (`GPE_STUB_WINDOW_TITLE`) keeps `argv` clean for detectable game arguments.
3. **Rapid-Switch Polling Misses:** `discord_utils` typically scans running processes on a ~5-second cadence. Tearing down a stub after 2–3 seconds prevents Discord from recording the game in **Settings → Registered Games**.
4. **Unlinked IPC Priority:** Sending Electron's `process.pid` in `SET_ACTIVITY` creates a separate unmerged RPC card instead of merging onto the detected Engine A stub process.

---

## 2. Files to Create / Update

| Action | Path | Purpose |
|---|---|---|
| **Create** | `src/native-engine/stub-path-planner.ts` | Safe `<cacheRoot>/<appId>/<relPath>` path planner, 20-game directory LRU pruner, and PE `VERSIONINFO` metadata builder (~175 LOC) |
| **Create** | `src/native-engine/stub-dwell-guard.ts` | Minimum dwell teardown scheduler (default 8.5s) with immediate safety-override kill (~155 LOC) |
| **Update** | `src/native-engine/stub-stager.ts` (or existing Engine A driver) | Wire `StubPathPlanner`, `StubDwellGuard`, `shell: false` argument forwarding, and expose `activeStubPid` |
| **Update** | `sidecar/presence-stub-gui/src/main.rs` | Read `GPE_STUB_WINDOW_TITLE` env var, ignore arbitrary detectable game argv, ensure real 1×1 `WS_EX_TOOLWINDOW \| WS_EX_NOACTIVATE \| WS_EX_LAYERED` top-level `HWND` |
| **Create** | `src/native-engine/__tests__/stub-path-and-dwell.test.ts` | Unit tests for path containment, 20-game LRU pruning, dwell timers, and immediate anti-cheat kill |

---

## 3. Implementation: `src/native-engine/stub-path-planner.ts`

Create `src/native-engine/stub-path-planner.ts`:

```ts
import fs from 'node:fs/promises';
import path from 'node:path';
import { sanitizeRelativeExePath } from './detectable-catalog';
import type { ResolvedDetectableEntry } from './priority-registry-types';

export const MAX_CACHED_STUB_GAMES = 20;

export interface PlannedStubTarget {
  appId: string;
  appCacheDir: string;
  targetExePath: string;
  relPath: string;
  exeName: string;
  arguments: string[];
  peVersionInfo: StubPeVersionInfo;
}

export interface StubPeVersionInfo {
  productName: string;
  fileDescription: string;
  originalFilename: string;
  internalName: string;
  companyName: string;
}

/**
 * Ensures `candidatePath` stays strictly inside `rootDir` after normalization.
 * Guards against traversal, drive-letter jumps, and prefix tricks (e.g. `stubs2`).
 */
export function assertPathInsideRoot(rootDir: string, candidatePath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const rootWithSep = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : `${resolvedRoot}${path.sep}`;

  const compareRoot =
    process.platform === 'win32' ? rootWithSep.toLowerCase() : rootWithSep;
  const compareCandidate =
    process.platform === 'win32' ? resolvedCandidate.toLowerCase() : resolvedCandidate;

  if (!compareCandidate.startsWith(compareRoot)) {
    throw new Error(
      `Blocked stub staging path outside cache root: ${candidatePath}`,
    );
  }
  return resolvedCandidate;
}

/**
 * Computes the relative-suffix staging path `<cacheRoot>/<appId>/<relPath>` and
 * matching PE VERSIONINFO fields for resedit stamping.
 */
export function planStubStagingTarget(
  cacheRootDir: string,
  entry: ResolvedDetectableEntry,
): PlannedStubTarget {
  if (!/^\d{17,20}$/.test(entry.appId)) {
    throw new Error(`Invalid appId for stub staging: ${entry.appId}`);
  }

  const sanitized = sanitizeRelativeExePath(entry.relPath);
  if (!sanitized) {
    throw new Error(`Unsafe relative executable path: ${entry.relPath}`);
  }

  const appCacheDir = assertPathInsideRoot(
    cacheRootDir,
    path.join(cacheRootDir, entry.appId),
  );
  const targetExePath = assertPathInsideRoot(
    appCacheDir,
    path.join(appCacheDir, ...sanitized.relPath.split('/')),
  );

  const stem = sanitized.exeName.replace(/\.exe$/i, '');

  return {
    appId: entry.appId,
    appCacheDir,
    targetExePath,
    relPath: sanitized.relPath,
    exeName: sanitized.exeName,
    arguments: [...entry.arguments],
    peVersionInfo: {
      productName: entry.canonicalName,
      fileDescription: entry.canonicalName,
      originalFilename: sanitized.exeName,
      internalName: stem,
      companyName: entry.canonicalName,
    },
  };
}

/**
 * Touches the app cache directory mtime and enforces the 20-game LRU limit by
 * removing whole `<cacheRoot>/<appId>` subtrees (preventing orphaned subfolders).
 */
export async function touchAndPruneStubCacheLru(
  cacheRootDir: string,
  activeAppId: string,
  maxGames = MAX_CACHED_STUB_GAMES,
): Promise<string[]> {
  await fs.mkdir(cacheRootDir, { recursive: true });

  const activeDir = assertPathInsideRoot(
    cacheRootDir,
    path.join(cacheRootDir, activeAppId),
  );
  try {
    const now = new Date();
    await fs.utimes(activeDir, now, now);
  } catch {
    // Directory may not exist yet before first copy; ignore
  }

  const entries = await fs.readdir(cacheRootDir, { withFileTypes: true });
  const gameDirs: Array<{ name: string; fullPath: string; mtimeMs: number }> = [];

  for (const dirent of entries) {
    if (!dirent.isDirectory()) continue;
    if (!/^\d{17,20}$/.test(dirent.name)) continue;
    const fullPath = assertPathInsideRoot(
      cacheRootDir,
      path.join(cacheRootDir, dirent.name),
    );
    try {
      const stat = await fs.stat(fullPath);
      gameDirs.push({ name: dirent.name, fullPath, mtimeMs: stat.mtimeMs });
    } catch {
      // Ignore concurrent removals
    }
  }

  if (gameDirs.length <= maxGames) return [];

  // Sort oldest first; never evict the currently active appId
  gameDirs.sort((a, b) => a.mtimeMs - b.mtimeMs);
  const evicted: string[] = [];
  let remaining = gameDirs.length;

  for (const dir of gameDirs) {
    if (remaining <= maxGames) break;
    if (dir.name === activeAppId) continue;
    await fs.rm(dir.fullPath, { recursive: true, force: true });
    evicted.push(dir.name);
    remaining -= 1;
  }

  return evicted;
}
```

---

## 4. Implementation: `src/native-engine/stub-dwell-guard.ts`

Create `src/native-engine/stub-dwell-guard.ts`:

```ts
export interface ManagedStubProcess {
  readonly appId: string;
  readonly pid: number;
  readonly startedAtMs: number;
  readonly verified: boolean;
  terminate: () => Promise<void> | void;
}

export interface StubDwellGuardOptions {
  /** Minimum ms a verified stub stays alive so discord_utils (~5s poll) records it. */
  minDwellMs: number;
  /** Cap on simultaneous lingering stubs during rapid game switching. */
  maxLingeringStubs?: number;
  nowMs?: () => number;
}

interface LingeringEntry {
  stub: ManagedStubProcess;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Coordinates graceful Engine A stub shutdowns so rapid game switching does not
 * cancel native Discord process detection, while still supporting instant kills
 * when StubSafetyPolicy detects kernel anti-cheat or the app exits.
 */
export class StubDwellGuard {
  private minDwellMs: number;
  private readonly maxLingeringStubs: number;
  private readonly nowMs: () => number;
  private readonly lingering = new Map<number, LingeringEntry>();

  constructor(options: StubDwellGuardOptions) {
    this.minDwellMs = options.minDwellMs;
    this.maxLingeringStubs = options.maxLingeringStubs ?? 2;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  setMinDwellMs(minDwellMs: number): void {
    this.minDwellMs = minDwellMs;
  }

  get lingeringCount(): number {
    return this.lingering.size;
  }

  /**
   * Releases a stub process. If `allowDwell` is true and the stub is verified
   * with remaining dwell time, delays termination so Discord's process scanner
   * catches it. Otherwise terminates immediately.
   */
  async releaseStub(
    stub: ManagedStubProcess,
    options: { allowDwell: boolean },
  ): Promise<'terminated_now' | 'scheduled_dwell'> {
    if (!options.allowDwell || !stub.verified) {
      await this.terminateSingle(stub);
      return 'terminated_now';
    }

    const elapsed = Math.max(0, this.nowMs() - stub.startedAtMs);
    const remainingMs = this.minDwellMs - elapsed;

    if (remainingMs <= 0) {
      await this.terminateSingle(stub);
      return 'terminated_now';
    }

    // Enforce bounded lingering stubs by evicting the oldest lingering stub first
    while (this.lingering.size >= this.maxLingeringStubs) {
      const oldestPid = this.lingering.keys().next().value;
      if (oldestPid === undefined) break;
      await this.cancelAndTerminatePid(oldestPid);
    }

    const timer = setTimeout(() => {
      this.lingering.delete(stub.pid);
      void Promise.resolve(stub.terminate()).catch(() => {});
    }, remainingMs);

    // Do not block Node/Electron process shutdown on a dwell timer
    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    this.lingering.set(stub.pid, { stub, timer });
    return 'scheduled_dwell';
  }

  /**
   * Immediately terminates all lingering stubs. Must be invoked on:
   * - StubSafetyPolicy anti-cheat detection (e.g., Vanguard vgc)
   * - Electron app quit / before-quit
   * - User Force Stop action
   */
  async terminateAllImmediately(): Promise<number> {
    const pids = Array.from(this.lingering.keys());
    for (const pid of pids) {
      await this.cancelAndTerminatePid(pid);
    }
    return pids.length;
  }

  private async cancelAndTerminatePid(pid: number): Promise<void> {
    const entry = this.lingering.get(pid);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.lingering.delete(pid);
    await this.terminateSingle(entry.stub);
  }

  private async terminateSingle(stub: ManagedStubProcess): Promise<void> {
    try {
      await stub.terminate();
    } catch {
      // Stub may already have exited via stdin EOF watcher
    }
  }
}
```

---

## 5. Rust Sidecar Verification: `sidecar/presence-stub-gui/src/main.rs`

Audit and update `sidecar/presence-stub-gui/src/main.rs` so it obeys these four requirements without adding bloat:

1. **Read window title from env var `GPE_STUB_WINDOW_TITLE`** (falling back to the executable stem if unset) and **ignore unknown CLI arguments** so Electron can pass exact detectable `arguments` (e.g., `-steam`, `-launch_product=...`) without breaking argument parsing.
2. **Create a real top-level `HWND`** (not `HWND_MESSAGE`) using:
   - Extended styles: `WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED`
   - Window style: `WS_POPUP`
   - Dimensions: `1×1` at `(-32000, -32000)` (or `(0, 0)` with `SetLayeredWindowAttributes(hwnd, COLORREF(0), 1, LWA_ALPHA)`)
   - Visibility: `ShowWindow(hwnd, SW_SHOWNOACTIVATE)` so `EnumWindows` / `discord_utils` enumerates the top-level window with `SetWindowTextW(hwnd, title)` while never stealing focus or showing in Alt+Tab or the taskbar.
3. **Preserve the `stdin` EOF crash watcher thread** so if Electron dies or closes `stdin`, the stub posts `WM_CLOSE` / exits immediately with zero orphan processes.
4. **Zero `OpenProcess` or external process inspection:** Keep the stub strictly self-contained to pass `pnpm run audit:safety`.

Reference snippet for reading the env title cleanly in Rust:

```rust
fn resolve_window_title() -> String {
    if let Ok(title) = std::env::var("GPE_STUB_WINDOW_TITLE") {
        let trimmed = title.trim();
        if !trimmed.is_empty() {
            return trimmed.chars().take(128).collect();
        }
    }
    std::env::current_exe()
        .ok()
        .and_then(|p| p.file_stem().map(|s| s.to_string_lossy().into_owned()))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Game".to_string())
}
```

---

## 6. Wiring Into Existing Engine A Driver & `HardenedDiscordIpc`

Make these targeted updates in your existing Engine A stager/driver (`src/native-engine/stub-stager.ts` or equivalent):

1. **Plan & Stage via `StubPathPlanner`:**
   - Resolve `const detectable = detectableCatalog.resolve(appId, gameName)`.
   - Plan `const plan = planStubStagingTarget(stubCacheRoot, detectable)`.
   - `await fs.mkdir(path.dirname(plan.targetExePath), { recursive: true })`.
   - Copy the ~150 KB Rust stub binary to `plan.targetExePath` (skip if hash/size already stamped) and stamp PE `VERSIONINFO` using `plan.peVersionInfo` via `resedit` + `pe-library`.
   - Run `await touchAndPruneStubCacheLru(stubCacheRoot, plan.appId)`.
2. **Spawn with `shell: false` + Env Title:**
   ```ts
   const child = spawn(plan.targetExePath, plan.arguments, {
     shell: false,
     stdio: ['pipe', 'ignore', 'ignore'],
     windowsHide: false, // Rust stub manages WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED
     env: {
       ...process.env,
       GPE_STUB_WINDOW_TITLE: plan.peVersionInfo.productName,
     },
   });
   ```
3. **Dwell Release + Safety Kill:**
   - When switching or stopping a game normally, call:
     ```ts
     await dwellGuard.releaseStub(activeStub, {
       allowDwell: config.registeredGamesSyncMode !== 'off',
     });
     ```
   - Whenever `StubSafetyPolicy` reports active kernel anti-cheat (e.g., `vgc`) or Electron receives `before-quit`, call `await dwellGuard.terminateAllImmediately()` immediately.
4. **Bind `stubChild.pid` Into `HardenedDiscordIpc`:**
   - Expose `getActivePid(): { pid: number; source: 'engine-a' } | null` on Engine A.
   - When Engine A is active (and Engine B is not overriding the PID), pass `stubChild.pid` into `HardenedDiscordIpc.setActivity({ pid: stubChild.pid, ... })` instead of `process.pid`.
   - *Expected behavior:* Discord merges your Rich Presence onto the detected native stub process, typically outranking Spotify and standalone IPC apps (while still yielding to actively focused real foreground games because of `WS_EX_NOACTIVATE`—which Phase 3 solves via Engine B).

---

## 7. Unit Tests: `src/native-engine/__tests__/stub-path-and-dwell.test.ts`

Create `src/native-engine/__tests__/stub-path-and-dwell.test.ts`:

```ts
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertPathInsideRoot,
  planStubStagingTarget,
  touchAndPruneStubCacheLru,
} from '../stub-path-planner';
import { StubDwellGuard, type ManagedStubProcess } from '../stub-dwell-guard';

const tempDirs: string[] = [];

async function makeTempRoot(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gpe-stub-cache-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
  );
});

describe('stub-path-planner', () => {
  it('plans nested relative-suffix paths inside <cacheRoot>/<appId>/<relPath>', async () => {
    const root = await makeTempRoot();
    const plan = planStubStagingTarget(root, {
      appId: '356875221078245376',
      canonicalName: 'VALORANT',
      relPath: 'shooter/binaries/win64/valorant-win64-shipping.exe',
      exeName: 'valorant-win64-shipping.exe',
      arguments: ['-launch_product=valorant'],
      verified: true,
    });

    expect(plan.targetExePath).toBe(
      path.join(
        path.resolve(root),
        '356875221078245376',
        'shooter',
        'binaries',
        'win64',
        'valorant-win64-shipping.exe',
      ),
    );
    expect(plan.peVersionInfo.productName).toBe('VALORANT');
    expect(plan.peVersionInfo.originalFilename).toBe('valorant-win64-shipping.exe');
    expect(plan.arguments).toEqual(['-launch_product=valorant']);
  });

  it('blocks path traversal and sibling-prefix escapes', async () => {
    const root = await makeTempRoot();
    expect(() => assertPathInsideRoot(root, `${root}-escape/evil.exe`)).toThrow();
    expect(() =>
      planStubStagingTarget(root, {
        appId: '356875221078245376',
        canonicalName: 'Evil',
        relPath: '../../evil.exe',
        exeName: 'evil.exe',
        arguments: [],
        verified: false,
      }),
    ).toThrow();
  });

  it('prunes oldest game directories past the LRU cap while keeping the active appId', async () => {
    const root = await makeTempRoot();
    const ids = [
      '100000000000000001',
      '100000000000000002',
      '100000000000000003',
      '100000000000000004',
    ];

    for (let i = 0; i < ids.length; i++) {
      const dir = path.join(root, ids[i]!);
      await fs.mkdir(path.join(dir, 'win64'), { recursive: true });
      const t = new Date(1_766_000_000_000 + i * 10_000);
      await fs.utimes(dir, t, t);
    }

    // Active is the oldest id; cap at 2 -> id[1] and id[2] should be pruned before id[0]
    const evicted = await touchAndPruneStubCacheLru(root, ids[0]!, 2);
    expect(evicted).toEqual([ids[1], ids[2]]);

    const remaining = (await fs.readdir(root)).sort();
    expect(remaining).toEqual([ids[0], ids[3]]);
  });
});

describe('StubDwellGuard', () => {
  it('defers termination until minDwellMs elapses for verified stubs', async () => {
    vi.useFakeTimers();
    let now = 10_000;
    const terminate = vi.fn();

    const guard = new StubDwellGuard({
      minDwellMs: 8_500,
      nowMs: () => now,
    });

    const stub: ManagedStubProcess = {
      appId: '356875221078245376',
      pid: 4242,
      startedAtMs: 10_000,
      verified: true,
      terminate,
    };

    now = 12_000; // 2s elapsed -> 6.5s remaining
    const res = await guard.releaseStub(stub, { allowDwell: true });
    expect(res).toBe('scheduled_dwell');
    expect(terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(6_499);
    expect(terminate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(guard.lingeringCount).toBe(0);
  });

  it('terminates immediately when allowDwell is false, unverified, or anti-cheat kill triggers', async () => {
    vi.useFakeTimers();
    const now = 50_000;
    const terminateUnverified = vi.fn();
    const terminateLingering = vi.fn();

    const guard = new StubDwellGuard({
      minDwellMs: 8_500,
      nowMs: () => now,
    });

    const unverified: ManagedStubProcess = {
      appId: '222222222222222222',
      pid: 1001,
      startedAtMs: now,
      verified: false,
      terminate: terminateUnverified,
    };
    expect(await guard.releaseStub(unverified, { allowDwell: true })).toBe(
      'terminated_now',
    );
    expect(terminateUnverified).toHaveBeenCalledTimes(1);

    const lingering: ManagedStubProcess = {
      appId: '356875221078245376',
      pid: 1002,
      startedAtMs: now,
      verified: true,
      terminate: terminateLingering,
    };
    expect(await guard.releaseStub(lingering, { allowDwell: true })).toBe(
      'scheduled_dwell',
    );

    const killed = await guard.terminateAllImmediately();
    expect(killed).toBe(1);
    expect(terminateLingering).toHaveBeenCalledTimes(1);
    expect(guard.lingeringCount).toBe(0);
  });
});
```

---

## 8. Acceptance Criteria & Mandatory Verification Gate

Phase 2 is complete only when:
- [ ] `stub-path-planner.ts` and `stub-dwell-guard.ts` are each `< 200 LOC`, strictly typed, and reject traversal/escape paths.
- [ ] `sidecar/presence-stub-gui` builds cleanly (`cargo clippy --all-targets -- -D warnings`), reads `GPE_STUB_WINDOW_TITLE`, ignores extra detectable game CLI flags, and keeps `stdin` EOF exit intact.
- [ ] `StubSafetyPolicy` triggers `dwellGuard.terminateAllImmediately()` on kernel anti-cheat detection (`vgc`, etc.).
- [ ] All verification checks pass green:

```bash
pnpm typecheck
pnpm test
pnpm run release:verify:v4
pnpm run validate:packs
pnpm build
```
