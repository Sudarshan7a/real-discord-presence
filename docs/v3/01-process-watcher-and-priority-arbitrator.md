# Phase V3-01: Read-Only Process Watcher & 7-Level Priority Arbitrator

## 1. Scope & Non-Goals
- **In Scope:**
  - Read-only Windows process & foreground-focus watcher identifying running games and focus transitions without touching process memory.
  - Deterministic **7-Level Priority Arbitrator** managing all manual, native-yield, detector, and session-flow inputs.
  - Anti-flicker **90-second focus-loss / loading-screen grace TTL**, 2-tick confirmation for Tier D vision states, split `sessionStartedAtMs` vs. `activityStartedAtMs` timers, trailing **15,000 ms IPC coalescer**, and Windows Admin-elevation parity check.
- **Non-Goals:** Do not implement Cluster A/B/C/D game-specific detectors or UI components yet.

## 2. Exact File Delta
- **CREATE** `src/core/process-watcher.ts` (<240 LOC) — Read-only Windows process/foreground-window poller (`exeName`, `pid`, `windowTitle`, `isFocused`) + Discord Admin-elevation parity check.
- **CREATE** `src/core/priority-arbitrator.ts` (<290 LOC) — 7-level state machine, 90s grace TTL, 2-tick Tier D confirmation, split timers, and 15s trailing-edge IPC coalescer.
- **MODIFY** `src/shared/ipc-contract.ts` — Add typed channels for arbitration state snapshots, `manualLock`, `yieldToNative`, and `applyPendingSuggestion`.
- **CREATE** `tests/v3/priority-arbitrator.test.ts` (<280 LOC) — Vitest fake-timer suite verifying all 7 priority levels, grace window freeze, timer preservation, and 15s coalescing.

## 3. 7-Level Priority Arbitrator Specification
| Priority | Layer | Trigger | Confirmation | Runtime Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **0 (Highest)** | `MANUAL_LOCK` | User pins/edits activity or pauses | Immediate | Blocks all automated overwrites; surfaces detections as non-intrusive `"Detected: X — Apply?"` suggestion. |
| **1** | `NATIVE_YIELD` | `yieldToNative === true` | Immediate | Calls `clearActivity()` on custom IPC pipe so official Discord native RPC and Join buttons display unobstructed. |
| **2** | `DETECTOR_TIER_A` | Official Local API / GSI / UDP | Immediate (`conf = 1.0`) | Directly commits state. |
| **3** | `DETECTOR_TIER_B` | Read-only log tail match | 1-tick + 2s burst merge (`0.90`) | Merges multi-line map-load bursts before queuing IPC. |
| **4** | `DETECTOR_TIER_C` | Window title / authorized mod JSON | 1-tick (`0.75`) | Promotes when no Tier A/B state is active. |
| **5** | `DETECTOR_TIER_D` | Passive Rust vision sidecar | **2 consecutive identical ticks** (`0.60–0.95`) | Prevents loading-screen/HUD flicker (~6–10s confirm). |
| **6 (Lowest)** | `SESSION_FLOW_FALLBACK` | Game running, no higher match | Immediate | Renders default composable template or advances session flow. |

## 4. Edge Cases & Platform Gotchas
- **90-Second Focus-Loss Grace Window:** When the foreground game minimizes, loses focus, or hits an unrecognized loading screen, freeze `committedState` for `90_000 ms` (configurable) instead of flashing `"In Menus"`.
- **IPC Rate-Limit Coalescing:** Discord silently drops `SET_ACTIVITY` calls exceeding ~1 update per 15s and caps local RPC reconnects at 2/min on stable builds. If `Date.now() - lastIpcSentAtMs < 15000`, overwrite `queuedIpcPayload` and flush a single trailing frame when the cooldown expires.
- **Split Timestamps:** Set `sessionStartedAtMs` once when a game attaches; reset `activityStartedAtMs` only when `activityId` changes (never when sub-slots like round score or kill count update).
- **Elevation Parity Check:** Detect if Discord Desktop runs elevated (Administrator) while Electron runs unelevated; emit a structured `elevationMismatch: true` warning because Windows blocks cross-privilege named-pipe IPC (`\\.\pipe\discord-ipc-0..9`).

## 5. Anti-Cheat & Security Invariants
- **STRICTLY PROHIBITED:** Never call `OpenProcess` with `PROCESS_VM_READ`, `ReadProcessMemory`, `NtReadVirtualMemory`, or DLL injection. Enumerate processes strictly via standard OS process listing / `PROCESS_QUERY_LIMITED_INFORMATION` and User32 foreground-window queries.

## 6. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/priority-arbitrator.test.ts
```
