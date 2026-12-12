# Phase V2-0: Refactor, `pnpm` Toolchain, & AI Maintainability Guardrails

## 1. Goal & Non-Goals

### Goal
Prepare the existing V1 `game-presence-emulator` repository so all upcoming V2 features (Phases V2-1 through V2-7) can be built cleanly, debugged rapidly, and maintained by AI coding agents without regressions:
1. Standardize all scripts and build commands strictly on **`pnpm`** (remove all `npm run` references).
2. Switch renderer compilation to **`esbuild`** so Phase V2-4 can split `electron/renderer/app.ts` into modular ES files cleanly.
3. Introduce a **Single Source of Truth IPC Contract** (`src/shared/ipc-contract.ts`) shared between `electron/main/`, `electron/preload.ts`, and the renderer.
4. Add a **structured rotating file + ring-buffer logger** (`src/core/logger.ts`) writing JSONL logs to `userData/logs/app.log`.
5. Add **versioned storage & V1 → V2 automatic migration scaffolding** (`src/storage/migrations.ts`) with automatic `.v1.bak.json` backups.
6. Split monolithic `electron/main.ts` into focused modules under `electron/main/` (each under ~250 LOC).
7. Update `AGENTS.md` with V2 coding rules, module size limits, and `pnpm` verification commands.

### Non-Goals
- Do **not** add new Discord RPC fields yet (Phase V2-1).
- Do **not** redesign the renderer UI yet (Phase V2-4).
- Existing V1 features must work identically after this phase completes.

---

## 2. Exact File Delta

### CREATE
- `scripts/build-renderer.mjs` — `esbuild` bundler for `electron/renderer/app.ts` -> `dist/electron/renderer/app.js`
- `src/shared/ipc-contract.ts` — Typed map of all `invoke` channels and `event` push channels
- `src/core/logger.ts` — Ring-buffer (100 entries) + rotating JSONL file logger (1 MB cap)
- `src/storage/migrations.ts` — Atomic JSON I/O + V1 (`array` / unversioned) -> V2 (`{ schemaVersion: 2, ... }`) migrator
- `electron/main/index.ts` — App bootstrap, single-instance lock, `powerMonitor` resume, clean shutdown
- `electron/main/window.ts` — `BrowserWindow` creation, focus/restore, close-to-tray behavior
- `electron/main/tray.ts` — System tray lifecycle and context menu builder
- `electron/main/ipc-handlers.ts` — Typed wrapper registering all `ipcMain.handle` routes
- `tests/migrations.test.ts` — Unit tests for V1->V2 backup, migration, and corrupt-file recovery

### MODIFY
- `package.json` — Replace all `npm run` with `pnpm run`, add `build:renderer` using `node scripts/build-renderer.mjs`, update `"main": "dist/electron/main/index.js"`, ensure `esbuild` is in `devDependencies`
- `tsconfig.json` — Include `electron/main/**/*.ts`, `electron/preload.ts`, `src/**/*.ts`
- `electron/preload.ts` — Consume `IpcInvokeMap` / `IpcEventMap` from `src/shared/ipc-contract.ts`
- `AGENTS.md` — Document V2 folder layout, 300-LOC soft limit, `pnpm`-only rule, and typed IPC contract rule

### DELETE (after moving logic into `electron/main/*`)
- `electron/main.ts`

---

## 3. Data & Interface Contracts

### 3.1 Single Source of Truth IPC Contract (`src/shared/ipc-contract.ts`)
```ts
import type {
  ActivityPreset,
  AppSettings,
  CatalogGame,
  CatalogStatus,
  DiagnosticEvent,
  SavedGame,
  SessionSnapshot,
  TurnOnOptions,
  UpdateActivityOptions,
} from './types';

export interface IpcInvokeMap {
  'games:list': { args: [includeHidden?: boolean]; result: SavedGame[] };
  'games:addCatalog': { args: [game: CatalogGame]; result: SavedGame };
  'games:addCustom': {
    args: [input: { name: string; clientId: string; iconUrl?: string | null; details?: string; state?: string }];
    result: SavedGame;
  };
  'games:update': { args: [id: string, patch: Partial<Omit<SavedGame, 'id'>>]; result: SavedGame };
  'games:remove': { args: [id: string]; result: void };
  'games:addPreset': { args: [gameId: string, preset: Omit<ActivityPreset, 'id'>]; result: SavedGame };
  'games:removePreset': { args: [gameId: string, presetId: string]; result: SavedGame };

  'catalog:search': { args: [query: string]; result: CatalogGame[] };
  'catalog:status': { args: []; result: CatalogStatus };
  'catalog:refresh': { args: []; result: { status: CatalogStatus; resolvedCount: number } };

  'presence:get': { args: []; result: SessionSnapshot };
  'presence:turnOn': { args: [opts: TurnOnOptions]; result: SessionSnapshot };
  'presence:update': { args: [opts: UpdateActivityOptions]; result: SessionSnapshot };
  'presence:turnOff': { args: []; result: SessionSnapshot };

  'settings:get': { args: []; result: AppSettings };
  'settings:update': { args: [patch: Partial<AppSettings>]; result: AppSettings };
  'diagnostics:logs': { args: []; result: DiagnosticEvent[] };
  'library:export': { args: []; result: { saved: boolean; path?: string } };
  'library:import': { args: []; result: { imported: boolean; added: number; updated: number } };
}

export interface IpcEventMap {
  'presence:changed': SessionSnapshot;
  'games:updated': void;
}

export type IpcInvokeChannel = keyof IpcInvokeMap;
export type IpcEventChannel = keyof IpcEventMap;
```

### 3.2 Typed Handler Helper (`electron/main/ipc-handlers.ts`)
```ts
import { ipcMain, IpcMainInvokeEvent } from 'electron';
import type { IpcInvokeChannel, IpcInvokeMap } from '../../src/shared/ipc-contract';

export function handleIpc<C extends IpcInvokeChannel>(
  channel: C,
  handler: (
    event: IpcMainInvokeEvent,
    ...args: IpcInvokeMap[C]['args']
  ) => Promise<IpcInvokeMap[C]['result']> | IpcInvokeMap[C]['result']
): void {
  ipcMain.handle(channel, (event, ...rawArgs) =>
    handler(event, ...(rawArgs as IpcInvokeMap[C]['args']))
  );
}
```

### 3.3 Structured Logger (`src/core/logger.ts`)
```ts
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  at: number;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}
```
Requirements:
- Keep a fixed ring buffer of the latest `100` entries in memory.
- Append JSONL lines to `<userData>/logs/app.log`.
- Before appending, if `app.log` exceeds `1_048_576` bytes (1 MB), rotate `app.log` -> `app.prev.log` (overwriting older `app.prev.log`).
- Wrap all file writes in `try/catch` so logging can never crash the app.

### 3.4 Storage Migration Envelope (`src/storage/migrations.ts`)
```ts
export interface VersionedEnvelope<T> {
  schemaVersion: number;
  updatedAt: number;
  data: T;
}
```
Behavior when reading `library.json`:
1. If raw JSON is a **V1 bare array** (`Array.isArray(parsed)`):
   - Copy original file to `library.v1.bak.json` (if not already present).
   - Wrap into `{ schemaVersion: 2, updatedAt: Date.now(), data: migratedItems }`.
   - Write atomically (`tmp` -> `rename`).
2. If raw JSON is corrupt or fails Zod parsing:
   - Attempt recovery from `library.json.bak`, then `library.v1.bak.json`.
   - Never silently wipe a user's saved library without leaving a `.corrupt-<timestamp>.json` copy.

---

## 4. Implementation Specification & Edge Cases

### 4.1 `package.json` Scripts (`pnpm`-Only)
```json
{
  "main": "dist/electron/main/index.js",
  "scripts": {
    "build:main": "tsc -p tsconfig.json",
    "build:renderer": "node scripts/build-renderer.mjs",
    "copy:assets": "node scripts/copy-assets.js",
    "build": "pnpm run build:main && pnpm run build:renderer && pnpm run copy:assets",
    "start": "pnpm run build && electron dist/electron/main/index.js",
    "typecheck": "tsc -p tsconfig.json --noEmit && tsc -p tsconfig.renderer.json --noEmit",
    "test": "vitest run",
    "dist:win": "pnpm run build && electron-builder --win"
  }
}
```

### 4.2 `scripts/build-renderer.mjs`
Use `esbuild`:
- Entry point: `electron/renderer/app.ts`
- Output: `dist/electron/renderer/app.js`
- Options: `bundle: true`, `platform: 'browser'`, `format: 'iife'`, `target: ['chrome130']`, `sourcemap: true`.
- Keep `tsconfig.renderer.json` with `"noEmit": true` strictly for `pnpm typecheck`.

### 4.3 `electron/main/window.ts` Asset & Path Resolution
Because `electron/main/index.js` moves one directory deeper (`dist/electron/main/index.js` instead of `dist/electron/main.js`), update relative paths:
- Preload path: `path.join(__dirname, '..', 'preload.js')`
- Renderer HTML path: `path.join(__dirname, '..', 'renderer', 'index.html')`
- Icons path: check `path.join(__dirname, '..', '..', 'assets', filename)` then fallback `path.join(process.cwd(), 'assets', filename)`.

### 4.4 Updated `AGENTS.md` Rules
Add these explicit V2 guardrails to `AGENTS.md`:
- Always use `pnpm` (`pnpm install`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm start`). Never use `npm`.
- Every new IPC channel must be declared in `src/shared/ipc-contract.ts` first.
- Keep individual source files concise (~250–300 LOC soft cap); split cohesive sub-modules rather than growing god-files.
- Never violate Discord ToS: local desktop RPC named pipes only; no tokens, no memory injection, no process spoofing.

---

## 5. Verification Gate

Run all commands in PowerShell inside `game-presence-emulator/`:
```powershell
pnpm install
pnpm typecheck
pnpm test
pnpm start
```

### Pass Criteria
1. `pnpm typecheck` exits `0` with zero TypeScript errors across main, preload, core, and renderer.
2. `pnpm test` passes all existing V1 tests plus `tests/migrations.test.ts` (verifying V1 array -> V2 envelope backup & recovery).
3. `pnpm start` launches the Electron window cleanly with icons, tray icon, and existing V1 presence workflow intact.
4. `%APPDATA%\game-presence-emulator\logs\app.log` is created with structured JSONL startup entries.
