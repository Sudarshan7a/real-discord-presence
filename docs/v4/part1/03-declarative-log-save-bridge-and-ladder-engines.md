# Phase V4-03: Declarative Engines for C2 (Log FSM), C3 (Save/Replay), C5 (Mod Bridge) & C6 (Ladder APIs)

## 1. Objective & Scope
Eliminate per-game boilerplate by building 4 reusable, dossier-driven TypeScript engines so adding or updating a game requires editing declarative JSON rules—not writing custom imperative watchers:
1. **`C2` Declarative Log FSM Engine** (`src/v4/engines/c2-log-fsm.ts`)
2. **`C3` Save & Replay File Watcher Engine** (`src/v4/engines/c3-save-watcher.ts`)
3. **`C5` Mod Bridge `.status.json` Engine** (`src/v4/engines/c5-mod-bridge.ts`)
4. **`C6` Rate-Limited Public Ladder Fusion Engine** (`src/v4/engines/c6-ladder-client.ts`)

## 2. Target Files & LOC Budgets
- `src/v4/engines/c2-log-fsm.ts` (< 260 LOC)
- `src/v4/engines/c3-save-watcher.ts` (< 240 LOC)
- `src/v4/engines/c5-mod-bridge.ts` (< 180 LOC)
- `src/v4/engines/c6-ladder-client.ts` (< 260 LOC)
- `src/v4/engines/path-resolver.ts` (< 140 LOC) — Safe `%LOCALAPPDATA%`, `%APPDATA%`, `%USERPROFILE%`, Steam library path expansion with strict traversal guard
- `tests/v4/engines-c2-c3-c5-c6.test.ts` — Fixture-driven unit tests for all 4 engines

## 3. Engine Specifications

### 3.1 `C2` Declarative Log FSM (`c2-log-fsm.ts`)
- Opens log files strictly read-only (`fs.open(path, 'r')`) using incremental byte-offset polling (`250ms`–`1000ms`) so Windows game writers never experience sharing violations.
- Automatically handles **log rotation / truncation** (`stat.size < lastOffset` resets offset to `0`).
- Supports declarative state-machine rules:
  - `regex` with named capture groups (`(?<zone>...)`, `(?<boss>...)`, `(?<tier>...)`)
  - `fromStates` guard + `toState` transition
  - `extractFields` mapping + optional `resetFields` on match/zone exit
- ReDoS protection: bounded line length (`4096` chars max) and pre-validated safe regex patterns.

### 3.2 `C3` Save & Replay Watcher (`c3-save-watcher.ts`)
- Watches configured save/replay directories with `fs.watch` + debounce (`750ms`) and stat-mtime fallback.
- Reads only **file metadata / header bytes** (`fs.open(file, 'r')`, bounded read `<= 256 KB`) or structured JSON/XML/binary header offsets declared in the dossier.
- Supports replay filename/header extraction (e.g., Rocket League `.replay`, SC2 `.SC2Replay`, AoE4/Street Fighter/Tekken replay timestamps, Elden Ring/Baldur's Gate 3 save slot timestamps).
- Never mutates, locks, or writes into any game save directory.

### 3.3 `C5` Mod Bridge Engine (`c5-mod-bridge.ts`)
- Watches an opt-in standardized JSON drop file (`%LOCALAPPDATA%\game-presence-emulator\bridges\<packId>.status.json`) written by community-permitted mods (e.g., Minecraft Fabric/Forge, WoW/FFXIV addons, Terraria tModLoader, RimWorld, Factorio, Stardew Valley).
- Validates payload strictly through `ModBridgePayloadSchema` (Zod), enforces fresh `updatedAtMs` (`< 30s` TTL), and clamps all strings before publishing to `TelemetryBus`.

### 3.4 `C6` Rate-Limited Public Ladder Client (`c6-ladder-client.ts`)
- Optional opt-in enrichment using **only official/public read-only endpoints** on an explicit host allowlist (e.g., FACEIT Open API, Chess.com Public API, Lichess API, Osu! v2 public stats, Steam Web API, Raider.IO, Enka.Network / Akasha read-only showcase endpoints).
- Enforces strict token-bucket rate limiting (minimum `5 min` TTL cache per player handle + exponential backoff on `429`/`5xx`).
- Stores optional user-supplied public handles/API keys locally without ever touching game client tokens or cookies.

## 4. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/v4/engines-c2-c3-c5-c6.test.ts
```
**Acceptance Criteria:**
- `C2` handles mid-session log truncation and multi-MB synthetic logs at `< 5ms` per chunk without locking the file.
- `C6` respects `429 Retry-After` and blocks any host outside the explicit allowlist.
