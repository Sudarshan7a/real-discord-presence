# Repository Rules & AI Coding Guardrails (`game-presence-emulator`)

This repository is a lightweight Windows Discord Rich Presence desktop launcher built with Electron, strict TypeScript, `esbuild`, and `vitest`.

## 1. Toolchain (`pnpm`-Only)

- Always use **`pnpm`** (`pnpm install`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm start`, `pnpm run dist:win`).
- **Never** use `npm` or `npx` in scripts, docs, or commands.
- Verification gate before finishing any phase or change:
  ```powershell
  pnpm typecheck && pnpm test
  ```
  Run `pnpm build` as well whenever build scripts, main/preload paths, or renderer bundling change.

## 2. TypeScript & Module Size Rules

- Keep strict TypeScript passing (`strict: true`, `noUncheckedIndexedAccess: true`) across `tsconfig.json` (main/preload/core) and `tsconfig.renderer.json` (renderer).
- Keep individual source files concise (**~250–300 LOC soft cap**). Split cohesive sub-modules rather than growing monolithic files.
- Never duplicate logic or bypass type safety with `any` casts when a shared contract or type can be used.

## 3. V2 Folder Layout

- `src/shared/` — Shared types, error classes, and the Single Source of Truth IPC contract (`src/shared/ipc-contract.ts`).
- `src/core/` — Core presence session orchestration (`presence-manager.ts`) and structured JSONL logger (`logger.ts`).
- `src/discord/` — Local Discord IPC named-pipe transport (`ipc-client.ts`) and payload sanitization (`payload-sanitizer.ts`).
- `src/games/` — Game catalog, starter defaults, Zod schemas, and `LibraryStore`.
- `src/storage/` — Versioned JSON storage and atomic V1 -> V2 migration helpers (`migrations.ts`).
- `electron/main/` — Modular Electron main process (`index.ts`, `window.ts`, `tray.ts`, `ipc-handlers.ts`).
- `electron/preload.ts` — Typed `contextBridge` exposing `window.presenceApi` using `src/shared/ipc-contract.ts`.
- `electron/renderer/` — Browser UI (`index.html`, `styles.css`, `app.ts`, bundled by `scripts/build-renderer.mjs` via `esbuild`).
- `tests/` — Vitest unit tests.

## 4. Typed IPC Contract Rule

- **Every new IPC channel must be declared in `src/shared/ipc-contract.ts` first** (`IpcInvokeMap` or `IpcEventMap`).
- `electron/main/ipc-handlers.ts` must register handlers via `handleIpc(...)`, and `electron/preload.ts` must invoke/subscribe using `IpcInvokeMap` / `IpcEventMap` types so main, preload, and renderer stay type-locked.

## 5. Discord ToS & Security Guardrails

- Local desktop RPC named pipes (`\\?\pipe\discord-ipc-0`..`9`) only.
- **Never** handle Discord user tokens, perform memory injection, spoof processes, or violate Discord ToS.
- Renderer stays sandboxed (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) with strict CSP and no `innerHTML` injection of user-entered text.
