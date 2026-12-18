# Phase S6: Live Discord Desktop Verification Suite

## 1. Objective & Scope
Execute a reproducible, end-to-end live verification suite (`scripts/live-stub-verification.mjs`) against an active Windows Discord Desktop client (including multi-pipe detection when two Discord Desktop instances are running) and record a structured proof report under `logs/live-stub-verification.json`.

## 2. Target File
- `scripts/live-stub-verification.mjs` (< 240 LOC) — Interactive/automated live runner testing real `presence-stub.exe` + `HardenedDiscordIpc` against `\\.\pipe\discord-ipc-0`

## 3. Five Live Verification Scenarios

### Scenario 1: Tier 1 Direct Match & `"Last Played"` Commit (e.g., Genshin Impact or Cyberpunk 2077, game closed)
1. Confirm the real game is NOT running.
2. Start manual presence with Stub History Sync enabled.
3. **Checkpoint A (Live Merged Card):** Open **Discord -> User Settings -> Registered Games**. Confirm the green detected banner shows the game name AND your Discord profile shows **one single merged Rich Presence card** (no duplicate generic card).
4. Keep the session active for **2.5 minutes (150s)** until the eligibility timer transitions to `History Eligible`.
5. Stop the session (simultaneous IPC clear + stub `stdin.end()`). Wait **30 seconds**.
6. **Checkpoint B (History Commit):** Confirm Task Manager shows zero running stub processes, live status cleared cleanly, and **Registered Games / Recently Played** updated to `"Last played just now"` (or `"1 minute ago"`).

### Scenario 2: Tier 2 Multi-Folder Path & CLI Argument Match
1. Select a Tier 2 title requiring parent subdirectories and/or `executables[].arguments`.
2. Start stub and inspect `stagedExePath` + `wmic` / PowerShell `Get-CimInstance Win32_Process` command line.
3. Verify Discord Registered Games detects the process and merges cleanly with `SET_ACTIVITY`.

### Scenario 3: Tier 4 Console-Only / No-Win32 Graceful Fallback
1. Select a Tier 4 title (`executables: []`, e.g., GTA VI).
2. Confirm zero stub process spawns, UI shows `IPC Only · No Win32 Signature`, and Rich Presence publishes cleanly over `discord-ipc-0`.

### Scenario 4: Real-Game Launch Takeover
1. Start a manual stub for a locally installed game.
2. Launch the real game (or run the takeover probe).
3. Verify `ProcessWatcher` ignores `stub.pid`, detects the new real PID, immediately stops the stub (`stub:yielded_to_real_game`), and transitions cleanly without card flicker.

### Scenario 5: Hard-Crash Orphan Prevention (`SIGKILL`)
1. Spawn the stub via an isolated Node child harness and force-kill the harness (`SIGKILL` / `TerminateProcess`).
2. Poll the stub PID every `50ms` and assert it exits automatically within **`< 500ms`** via closed `stdin` pipe, leaving zero orphan processes in Task Manager.

## 4. Verification Report Output (`logs/live-stub-verification.json`)
```json
{
  "timestamp": "2026-12-15T21:00:00.000Z",
  "discoveredPipes": ["discord-ipc-0"],
  "multiDiscordWarningTriggered": false,
  "scenarios": {
    "tier1HistoryCommit": "PASS",
    "tier2PathAndArgs": "PASS",
    "tier4IpcOnlyFallback": "PASS",
    "realGameTakeover": "PASS",
    "sigkillCrashRecoveryMs": 84
  },
  "overallStatus": "PASS"
}
```

## 5. Final Sign-Off Gate
```powershell
pnpm run audit:safety
pnpm run build:stub
pnpm typecheck
pnpm test
node scripts/live-stub-verification.mjs
```
