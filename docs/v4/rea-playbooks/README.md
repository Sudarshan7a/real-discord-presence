# Offline `morluto/rea` Investigation Playbooks (V4 Safety Protocol)

All `morluto/rea` static inspection playbooks operate **strictly offline** against:
- Static localization tables and UI string resources
- Recorded client log samples (`Client.txt`, `Power.log`, `Player.log`, `EE.log`, `CitizenFX_log`)
- Recorded replay headers (`.SC2Replay`, `.replay`, `.rofl`)
- Local static screenshots for ROI calibration

## Prohibited Operations
- Never attach a debugger, profiler, or `rea` live hook to a running game process or anti-cheat runtime (`vgc`, `EasyAntiCheat`, `BattlEye`, `ACE`/`SGuard64`, `RICOCHET`).
- Never inspect process memory (`ReadProcessMemory`, `NtReadVirtualMemory`) or patch DLLs.

## Standard Workflow
1. Capture offline sample artifacts (log snippet, replay file, or borderless screenshot).
2. Inspect static tokens/timestamps/anchors offline and record findings in the game dossier's `reaNotes` field.
3. Add deterministic offline replay fixtures under `tests/fixtures/replays/` verifying both Prestige-promoted and Prestige-suppressed paths.
