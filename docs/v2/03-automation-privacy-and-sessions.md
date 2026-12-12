# Phase V2-3: Automation Engine, Privacy Guardrails, & Resilient Session State Machine

## 1. Goal & Non-Goals

### Goal
Upgrade `src/core/presence-manager.ts` from a basic publisher into a deterministic, privacy-aware session engine that prevents overnight "Playing for 22 hours" mistakes and makes rich presence feel natural:
1. **Weighted Scenario Sequences (`src/core/scenario-runner.ts`):** Cycle through a game's presets using each preset's `durationMinutes` (minimum 1 min, e.g., *In Queue (2m)* -> *In Match (18m)* -> *Post-Game (2m)*) without resetting the elapsed session timer.
2. **Safe Dynamic Text Templates (`src/core/template-engine.ts`):** Interpolate `{time}`, `{date}`, `{region}`, `{rank}`, `{step}`, `{totalSteps}`, and `{game}` inside `details` and `state` before sanitizing.
3. **Quiet Hours Auto-Hide (`src/core/privacy-guard.ts`):** Automatically clear/pause Discord presence during configured local hours (e.g., `02:00` to `08:00`, supporting overnight wrap-around) and optionally resume afterward.
4. **Windows Idle / AFK Auto-Pause:** Poll Electron's `powerMonitor.getSystemIdleTime()` every 30s; if idle exceeds user threshold (e.g., 15 min), either **Pause/Clear Presence** or switch to a customizable **AFK Preset** (`"Stepped Away"`). Restore immediately when user activity returns.
5. **Opt-In Passive Real-Game Conflict Pause (`src/core/conflict-watcher.ts`):** Strictly read-only, opt-in check (off by default) using OS process listing (`tasklist /FO CSV /NH` on Windows) against a user-editable list of `.exe` names. If a real game launches, temporarily clear emulated presence so Discord shows the real game cleanly; never inject, never read memory, safe around anti-cheats.
6. **Countdown & Progress Bar Timer Modes:** Support `'elapsed'`, `'offset'`, `'countdown'`, `'progress'`, and `'none'`.

### Non-Goals
- Do **not** build settings UI controls yet (Phases V2-4 and V2-5).
- Never run `conflict-watcher` unless the user explicitly enables it in settings.

---

## 2. Exact File Delta

### CREATE
- `src/core/template-engine.ts` — Pure, injection-safe `{token}` string interpolator
- `src/core/privacy-guard.ts` — Quiet Hours clock evaluator (handles midnight wrap like `23:30`–`07:00`) & Idle/AFK state evaluator
- `src/core/conflict-watcher.ts` — Opt-in read-only Windows process check (debounced every 15s, zero elevated privileges)
- `tests/presence-manager.test.ts` — Comprehensive Vitest fake-timer suite covering rate limits, sequences, quiet hours, AFK, and reconnect backoff

### MODIFY
- `src/shared/types.ts` — Expand `TimerMode`, `SessionSnapshot` (`pauseReason`, `automationState`), `AppSettings` (quiet hours, idle policy, conflict pause, custom template variables)
- `src/shared/ipc-contract.ts` — Add `presence:toggleAfk`, `presence:resume`
- `src/games/schema.ts` — Extend `AppSettingsSchema` with V2 automation defaults
- `src/core/presence-manager.ts` — Integrate template engine, weighted sequences, privacy guard, conflict pause, and explicit pause/resume transitions
- `electron/main/index.ts`, `electron/main/ipc-handlers.ts`, `electron/preload.ts` — Feed `powerMonitor.getSystemIdleTime()` into `PresenceManager` and expose AFK toggle

---

## 3. Data & Interface Contracts

### 3.1 Automation Settings (`src/shared/types.ts`)
```ts
export type TimerMode = 'elapsed' | 'offset' | 'countdown' | 'progress' | 'none';
export type PauseReason = 'none' | 'manual_afk' | 'system_idle' | 'quiet_hours' | 'real_game_conflict';

export interface QuietHoursConfig {
  enabled: boolean;
  startHHMM: string; // e.g. '02:00'
  endHHMM: string;   // e.g. '08:00'
}

export interface IdleAfkConfig {
  enabled: boolean;
  thresholdMinutes: number; // default: 15
  behavior: 'hide' | 'afk_status';
  afkDetails: string;       // default: 'Away from Keyboard'
  afkState: string;         // default: 'Be Right Back'
}

export interface ConflictPauseConfig {
  enabled: boolean;         // Default: false (opt-in)
  watchedProcesses: string[]; // e.g. ['VALORANT-Win64-Shipping.exe', 'FortniteClient-Win64-Shipping.exe']
}

export interface AppSettings {
  minimizeToTray: boolean;
  startWithWindows: boolean;
  startupBehavior: 'idle' | 'resume_last';
  theme: 'obsidian' | 'oled' | 'slate';
  preferredPipeIndex: number | null;
  lastActiveGameId: string | null;
  globalToggleHotkey: string; // e.g. '' (disabled) or 'CommandOrControl+Alt+P'
  globalAfkHotkey: string;
  templateVars: {
    region: string; // e.g. 'SEA'
    rank: string;   // e.g. 'Ascendant'
  };
  quietHours: QuietHoursConfig;
  idleAfk: IdleAfkConfig;
  conflictPause: ConflictPauseConfig;
}
```

### 3.2 Explicit Session States (`SessionSnapshot`)
```ts
status: 'idle' | 'connecting' | 'active' | 'paused' | 'reconnecting' | 'error';
pauseReason: PauseReason;
```

---

## 4. Implementation Specification & Edge Cases

### 4.1 Safe Template Engine (`src/core/template-engine.ts`)
- Supported tokens: `{time}` (local `HH:MM`), `{date}` (`YYYY-MM-DD`), `{game}`, `{region}`, `{rank}`, `{step}`, `{totalSteps}`.
- Unknown tokens remain untouched (never `eval`, never regex backtracking traps).
- If `{time}` is present in active `details` or `state`, schedule a low-frequency 60-second refresh only while active (still respecting the 15.5s rate-limit coalescer).

### 4.2 Quiet Hours Wrap-Around Math (`src/core/privacy-guard.ts`)
```ts
export function isWithinQuietHours(now: Date, startHHMM: string, endHHMM: string): boolean {
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = toMin(startHHMM);
  const end = toMin(endHHMM);
  if (start === end) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}
```
- When entering Quiet Hours while `status === 'active'`: clear Discord activity (`setActivity(null)`), set `status = 'paused'`, `pauseReason = 'quiet_hours'`, and keep `activeGame` in memory.
- When leaving Quiet Hours while `pauseReason === 'quiet_hours'`: automatically restore `activeGame` with a fresh elapsed start timestamp (so Discord doesn't display the sleeping hours).

### 4.3 Weighted Scenario Sequences
- Replace fixed `setInterval` with chained `setTimeout`:
  - Read `currentPreset.durationMinutes ?? snapshot.autoRotateMinutes` (clamped `>= 1` minute, `<= 180` minutes).
  - Advance to the next preset in `game.presets` and call `updateActivity(...)` so the session timer stays preserved and rate-limit coalescing is respected.
  - Cancel the sequence timer cleanly on `turnOff()`, `paused`, or game switch.

### 4.4 Rate-Limit Coalescer (15.5s Guard)
- Maintain `MIN_UPDATE_INTERVAL_MS = 15_500`.
- Switching to a **new** `clientId` (new game) fires immediately because it performs a fresh IPC handshake.
- Editing text, badges, or rotating presets within the same game coalesces multiple rapid changes into a single trailing `SET_ACTIVITY` push when the cooldown expires.

### 4.5 Passive Conflict Watcher (`src/core/conflict-watcher.ts`)
- Strictly read-only: run `execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 3000 })` only when `settings.conflictPause.enabled === true` and `watchedProcesses.length > 0` and presence is active or conflict-paused.
- Match lowercased `.exe` names from column 1 of CSV output.
- On match -> pause presence (`pauseReason = 'real_game_conflict'`, clear activity). When process exits -> resume presence automatically.

---

## 5. Verification Gate

```powershell
pnpm typecheck
pnpm test
```

### Pass Criteria
1. `tests/presence-manager.test.ts` (using `vi.useFakeTimers()` + mocked IPC client) verifies:
   - 10 rapid `updateActivity()` calls within 3 seconds result in **only 1** trailing `SET_ACTIVITY` after 15.5s with the latest text.
   - Switching presets preserves `startTimestamp`; switching games resets `startTimestamp`.
   - Weighted sequence respects per-preset `durationMinutes` (e.g., 2m then 5m).
   - Quiet Hours (`23:00`–`07:00`) pauses at `23:05` and resumes at `07:01` with a fresh timestamp.
   - Idle AFK triggers after threshold and restores on activity return.
   - Exponential backoff reconnects cleanly (3s -> 6s -> 12s -> 20s cap) and halts immediately on `ADMIN_PERMISSION_MISMATCH`.
