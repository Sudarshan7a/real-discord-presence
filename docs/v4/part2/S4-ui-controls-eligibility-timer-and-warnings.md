# Phase S4: UI Controls, Session Eligibility Timer & Multi-Client Warnings

## 1. Objective & Scope
Expose the History Sync Stub Engine cleanly in the matte-dark studio UI with full transparency, explicit opt-in consent (OFF by default), live `tabular-nums` session eligibility feedback, executable variant selection, and multi-Discord client warnings.

## 2. Target Files & LOC Budgets
- `src/shared/ipc-contract.ts` (update) — Add typed channels:
  - `stub:getState` -> `StubRuntimeState`
  - `stub:setEnabled` (`{ enabled: boolean }`)
  - `stub:setExecutableOverride` (`{ appId: string; executableName: string | null }`)
  - `stub:clearCache` -> `{ clearedFiles: number }`
  - `stub:stateChanged` push event to renderer
- `electron/main/ipc-stub-handlers.ts` (< 180 LOC) — Zod-validated IPC handlers bound to `V3RuntimeCoordinator` and `StubProcessManager`
- `src/renderer/components/stub-history-controls.tsx` (< 240 LOC) — Opt-in toggle, compatibility badge, collapsible variant picker, `tabular-nums` eligibility pill, multi-Discord warning banner, and `Clear Stub Cache` action
- `tests/stub/ipc-stub-contract.test.ts` — Schema & UI state transition tests

## 3. UI Elements & Copy Guidelines
1. **Opt-In Master Toggle (Default: `OFF`):**
   - Label: `Sync "Last Played" History (Local Process Stub)`
   - Subtext: `Stages a zero-CPU local stub matching Discord's Win32 registry so manual sessions update Activity History. Does not target Discord Quests.`
2. **Per-Game Compatibility Pill (Activity Stage):**
   - `tier1_direct` / `tier2_path_or_args`: `History Sync Ready`
   - `tier4_ipc_only`: `IPC Only · No Win32 Signature`
   - Blocked by safety policy: `Paused · Anti-Cheat Active` / `Paused · Real Game Running` / `Paused · Elevation Mismatch`
3. **Live Eligibility Readout (`font-variant-numeric: tabular-nums`):**
   - `00:00` – `01:59`: `Warming up (01:14 / 02:00 to commit "Last played")`
   - `>= 02:00`: `History Eligible (02:35 active)`
4. **Executable Variant Picker (Advanced Collapsible):**
   - Shown only when a game lists `> 1` valid Win32 non-launcher executables (e.g., global vs. regional or DX11 vs. DX12). Saves selection to `LibraryStore` per `appId`.
5. **Multi-Discord Client Banner:**
   - Displayed automatically whenever `multiDiscordClientWarning === true` (`discoverDiscordPipes().length > 1`):
   - *"Multiple Discord Desktop clients detected — Windows process detection applies to all running Discord accounts."*

## 4. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm run typecheck:renderer
pnpm test tests/stub/ipc-stub-contract.test.ts
```
