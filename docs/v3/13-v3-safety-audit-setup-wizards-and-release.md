# Phase V3-13: Automated Safety Audit, Setup Wizards & v3.0.0 Windows Release

## 1. Scope & Non-Goals
- **In Scope:**
  - Create an automated static anti-cheat & security audit script (`scripts/audit-safety.mjs`) wired to `pnpm run audit:safety`.
  - Build **1-Click Setup & Health Wizards** inside Settings:
    - Valve GSI `.cfg` installer (*CS2* & *Dota 2*)
    - Forza Horizon 6 Microsoft Store UWP Loopback Exemption guide/check
    - Borderless Windowed reminder for Cluster D DX11 titles
    - Windows Admin-Elevation Parity diagnostic banner (warns if Discord Desktop is elevated while Electron is unelevated)
  - Update `electron-builder.yml` to bundle optional `presence-vision-sidecar.exe` via `extraResources` and wire Authenticode code-signing hooks for both the Electron installer and sidecar binary.
  - Execute the full **V3 Integration & Failure-Injection QA Matrix** and produce v3.0.0 Windows NSIS + portable builds.

## 2. Exact File Delta
- **CREATE** `scripts/audit-safety.mjs` (<160 LOC) — Fails CI/build with non-zero exit code if any banned pattern appears in `src/`, `electron/`, or `sidecar/`:
  - `ReadProcessMemory`, `NtReadVirtualMemory`, `PROCESS_VM_READ`, `VirtualAllocEx`, `CreateRemoteThread`, `SetWindowsHookEx`
  - `nodeIntegration: true`, `contextIsolation: false`, `NODE_TLS_REJECT_UNAUTHORIZED`
  - `/map_obj.json` (War Thunder restricted tactical endpoint)
  - Discord user-token extraction patterns (`mfa.`, `Local Storage/leveldb`)
- **CREATE** `src/renderer/components/setup-wizards-panel.ts` (<250 LOC) — Health diagnostics & 1-click setup helpers.
- **MODIFY** `electron-builder.yml` — Add `extraResources` for optional signed `presence-vision-sidecar.exe` and Authenticode signing hook.
- **MODIFY** `package.json` — Bump version to `3.0.0`, add `"audit:safety": "node scripts/audit-safety.mjs"`, and gate `dist:win` on safety audit + pack validation.

## 3. V3 Release QA Matrix (Must Pass Before Tagging `v3.0.0`)
1. **Static Safety Audit:** `pnpm run audit:safety` exits `0` with zero banned API matches.
2. **Full Pack Validation:** `pnpm run validate:packs` validates all **61 flagship games** + **12 universal archetypes**.
3. **Native-Yield Verification:** Running *VALORANT*, *Fortnite*, or *Zenless Zone Zero* with `Yield to Native RPC` enabled clears custom IPC cleanly so native Discord presence/Join buttons remain unobstructed.
4. **Live Cluster Smoke Tests:** Verify at least one title each from Cluster A (e.g. CS2/LoL), Cluster B (e.g. Roblox/PoE 2/Unity log), Cluster C (window title/bridge), Cluster D (sidecar focus pause/resume), and Cluster E (session flow jitter).
5. **Resilience:** Offline startup, Discord restart auto-reconnect (respecting 2 reconnects/min cap), system sleep/wake recovery, and clean Mini-Mode restore.

## 4. Verification Gate
```bash
pnpm run audit:safety && pnpm run validate:packs && pnpm typecheck && pnpm test && pnpm dist:win
```
