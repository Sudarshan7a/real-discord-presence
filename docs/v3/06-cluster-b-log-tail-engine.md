# Phase V3-06: Cluster B — Shared Non-Locking Log Tailer Engine (12 Games)

## 1. Scope & Non-Goals
- **In Scope:**
  - Build a single reusable, non-locking `LogTailDetector` (`B_LOG_TAIL`, `confidence = 0.90`) that tails plaintext game logs with byte-offset tracking, log truncation/rotation recovery, and 2-second burst merging.
  - Ship declarative regex & structured-JSON rule profiles for all **12 Cluster B games**:
    1. **Roblox** (read-only Roblox logs + Corestrap / `[BloxstrapRPC]` JSON stdout protocol)
    2. **Path of Exile 2** (`logs\Client.txt` — zone changes, level-ups, deaths)
    3. **Warframe** (`%LocalAppData%\Warframe\EE.log` — ~10s flush, cleared on restart)
    4. **Escape from Tarkov 1.0** (`Logs\` raid files — map, PMC/Scav, raid start/end)
    5. **Phasmophobia** (`%LocalAppData%Low\Kinetic Games\Phasmophobia\Player.log`)
    6. **R.E.P.O.** (Unity `Player.log` scene/lobby transitions)
    7. **PEAK** (Unity `Player.log` biome/ascent transitions)
    8. **Lethal Company** (Unity `Player.log` moon/orbit transitions)
    9. **Among Us** (Unity `Player.log` lobby/map transitions)
    10. **Ready or Not** (Unreal `Saved\Logs` mission/HQ transitions)
    11. **Subnautica 2** (Unreal log biome/dive transitions)
    12. **Hollow Knight: Silksong** (Unity `Player.log` zone/boss transitions)
- **Non-Goals:** Do not read encrypted logs (e.g. Wuthering Waves XOR-encrypted `Client.log`) or encrypted SQLite databases.

## 2. Exact File Delta
- **CREATE** `src/detectors/cluster-b/log-tail-engine.ts` (<260 LOC) — Non-locking shared-read file tailer, byte-offset cursor, truncation detector, line splitter, and 2,000 ms burst coalescer.
- **CREATE** `src/detectors/cluster-b/roblox-corestrap-parser.ts` (<180 LOC) — Parses `[BloxstrapRPC]` JSON payloads and experience IDs safely.
- **CREATE** `src/detectors/cluster-b/log-rule-profiles.ts` (<280 LOC) — Declarative path templates (with `%LocalAppData%` / `%USERPROFILE%` expansion) and regex capture rules for all 12 games.
- **CREATE** `tests/v3/cluster-b.test.ts` (<260 LOC) — Synthetic append-only log streams, file-rotation reset tests, 2s burst-merge tests, and Roblox `[BloxstrapRPC]` JSON parsing tests.

## 3. Windows File-Locking & Anti-Cheat Invariants
- **Non-Locking I/O:** Always open log files strictly read-only (`fs.promises.open(path, 'r')`) using short-lived reads and `fs.watch` / stat polling so the game engine can freely write, truncate, or rotate the file (`FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE` semantics). Never hold exclusive file locks.
- **Rotation & Truncation:** If `stat.size < lastByteOffset`, immediately reset `lastByteOffset = 0` and re-scan from start. On initial attach to an existing large log, seek to the last `64 KB` tail window rather than reading gigabytes of historical logs.
- **Zero Memory / Zero DB Access:** Never touch game executables, memory, or SQLite files (safe under BattlEye for Tarkov and Roblox anti-tamper).

## 4. Verification Gate
```bash
pnpm typecheck && pnpm test tests/v3/cluster-b.test.ts
```
