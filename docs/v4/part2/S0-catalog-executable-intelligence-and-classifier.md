# Phase S0: Catalog Executable Intelligence & Compatibility Classifier

## 1. Objective & Scope
Preserve full `executables[]` and `third_party_skus[]` metadata from Discord's `/api/v10/applications/detectable` catalog inside `src/games/discord-catalog.ts`, and build a pure, deterministic classifier (`src/games/executable-resolver.ts`) that categorizes every game **before** any stub binary is ever staged or spawned.

## 2. Target Files & LOC Budgets
- `src/shared/stub-schema.ts` (< 180 LOC) — Zod schemas for detectable executables, compatibility tiers, per-game config, and live stub runtime state
- `src/games/executable-resolver.ts` (< 180 LOC) — Path sanitizer, `>` suffix normalization, safe quoted CLI argument tokenizer, candidate ranker, and tier classifier
- `src/games/discord-catalog.ts` (update) — Ensure cached/bundled detectable entries preserve `executables[]` (`name`, `os`, `is_launcher`, `arguments`)
- `tests/stub/executable-resolver.test.ts` — Unit tests covering all 4 tiers, traversal rejection, quoted args, and all 63 flagship packs

## 3. Data Contracts (`src/shared/stub-schema.ts`)
```ts
import { z } from 'zod';

export const DetectableExecutableSchema = z.object({
  name: z.string(),
  os: z.string(),
  is_launcher: z.boolean().optional().default(false),
  arguments: z.string().nullable().optional(),
});

export const StubCompatibilityTierSchema = z.enum([
  'tier1_direct',
  'tier2_path_or_args',
  'tier4_ipc_only',
  'tier5_anticheat_guarded',
]);

export const StubConfigSchema = z.object({
  enabled: z.boolean().default(false),
  overrideExecutableName: z.string().optional(),
  createHiddenWindow: z.boolean().default(false),
});

export const StubRuntimeStateSchema = z.object({
  active: z.boolean(),
  appId: z.string().nullable(),
  pid: z.number().int().positive().nullable(),
  stagedExePath: z.string().nullable(),
  startedAtMs: z.number().nullable(),
  historyEligible: z.boolean(),
  tier: StubCompatibilityTierSchema,
  blockReason: z.string().nullable(),
  multiDiscordClientWarning: z.boolean(),
});
```

## 4. Resolver Rules (`src/games/executable-resolver.ts`)
1. Filter strictly to `os === 'win32' && !is_launcher && name.trim().length > 0`.
2. Sanitize each candidate path:
   - Strip leading `>` strict-suffix marker and leading slashes.
   - Normalize `\` to `/`, split into segments, reject any empty segment, `.`, `..`, drive letters (`C:`), or UNC prefixes (`//`).
   - Require final segment to end with `.exe` (case-insensitive).
3. Parse `arguments` with a safe quote-aware regex tokenizer (`/(?:[^\s"]+|"[^"]*")+/g`) stripping surrounding quotes—never pass raw strings to a shell.
4. Rank candidates:
   - First: entries with **no** CLI `arguments` requirement (unless overridden by `overrideExecutableName`).
   - Second: shortest valid relative path length.
5. Classify compatibility tier:
   - Zero valid Win32 non-launcher candidates -> `tier4_ipc_only` (never invent guessed `.exe` filenames!).
   - Listed in anti-cheat guarded registry -> `tier5_anticheat_guarded`.
   - Selected candidate has subdirectories or `arguments` -> `tier2_path_or_args`.
   - Direct Win32 executable -> `tier1_direct`.

## 5. Verification Gate
```powershell
pnpm run audit:safety
pnpm typecheck
pnpm test tests/stub/executable-resolver.test.ts
```
**Acceptance Criteria:**
- Path traversal payloads (`../../Windows/System32/cmd.exe`, `C:\bad.exe`, `foo\..\bar.exe`) are rejected deterministically.
- Console-only or empty `executables: []` titles resolve cleanly to `tier4_ipc_only`.
