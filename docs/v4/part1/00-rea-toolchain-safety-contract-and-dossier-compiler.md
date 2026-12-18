# Phase V4-00: REA Offline Investigation Toolchain, Safety Contract v4 & Dossier Compiler

## 1. Objective & Scope
Establish the deterministic, zero-intrusion foundation for all 63+ V4 game dossiers:
1. Codify **Safety Contract v4** in `scripts/audit-safety.mjs` covering TypeScript (`src/`, `electron/`) and Rust (`sidecar/`).
2. Define the strict **Game Dossier Schema** (`src/shared/dossier-schema.ts`) supporting read-only channels `C1` through `C6`, Prestige Gate thresholds, and offline replay fixtures.
3. Implement the **Dossier Compiler** (`scripts/compile-dossiers.ts`) that validates JSON/YAML dossiers under `dossiers/` and emits a single typed runtime bundle (`src/generated/v4-dossiers.json`).
4. Establish offline `morluto/rea` investigation playbooks (`docs/v4/rea-playbooks/`) strictly for static metadata/string/log-format discovery on offline files—never runtime injection.

## 2. Target Files & LOC Budgets
- `src/shared/dossier-schema.ts` (< 240 LOC) — Zod schemas for `ChannelId` (`C1`|`C2`|`C3`|`C4`|`C5`|`C6`), `PrestigeRuleSchema`, `DossierSchema`, `CompiledCatalogSchema`
- `src/core/dossier-registry.ts` (< 180 LOC) — Runtime loader & lookup by `packId`, `appId`, or normalized process name
- `scripts/compile-dossiers.ts` (< 220 LOC) — CLI validator + compiler invoked via `pnpm run compile:dossiers`
- `scripts/audit-safety.mjs` (update) — Enforces Safety Contract v4 rules across TS and Rust
- `tests/v4/dossier-compiler.test.ts` — Unit tests for schema validation, duplicate pack rejection, and banned channel configs

## 3. Data Contracts (`src/shared/dossier-schema.ts`)
```ts
import { z } from 'zod';

export const ChannelIdSchema = z.enum(['C1', 'C2', 'C3', 'C4', 'C5', 'C6']);

export const PrestigeThresholdSchema = z.object({
  id: z.string().min(1),
  minRankTier: z.string().optional(),
  minNumericMetric: z.number().optional(),
  requiredFlags: z.array(z.string()).default([]),
  suppressBelowThreshold: z.boolean().default(true),
  label: z.string().max(64),
});

export const GameDossierSchema = z.object({
  schemaVersion: z.literal(4),
  packId: z.string().regex(/^[a-z0-9-]+$/),
  appId: z.string().regex(/^[0-9]{17,20}$/),
  title: z.string().min(1).max(80),
  category: z.enum(['flagship', 'competitive', 'arpg_extraction', 'mmo_sim_indie']),
  processNames: z.array(z.string().min(1)).min(1),
  channels: z.array(ChannelIdSchema).min(1),
  prestigeGates: z.array(PrestigeThresholdSchema).default([]),
  soloLocked: z.boolean().default(false),
  reaNotes: z.string().optional(),
  c1: z.record(z.unknown()).optional(),
  c2: z.record(z.unknown()).optional(),
  c3: z.record(z.unknown()).optional(),
  c4: z.record(z.unknown()).optional(),
  c5: z.record(z.unknown()).optional(),
  c6: z.record(z.unknown()).optional(),
});
```

## 4. Safety Contract v4 Rules (`scripts/audit-safety.mjs`)
Fail build immediately if any production source file under `src/`, `electron/`, or `sidecar/` contains:
- Windows memory/injection APIs: `ReadProcessMemory`, `WriteProcessMemory`, `VirtualAllocEx`, `CreateRemoteThread`, `NtReadVirtualMemory`, `SetWindowsHookEx`, `LoadLibrary` injection patterns
- Unauthorized remote egress in telemetry collectors (only `127.0.0.1` / `localhost` for `C1`; explicit allowlisted public API hosts only for `C6`)
- File opens using write/exclusive flags on external game directories (must use read-only `'r'` / `O_RDONLY` / `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`)
- Unsafe shell execution (`shell: true`, raw string interpolation into `exec`) or unsafe renderer DOM sinks (`innerHTML`, `outerHTML`, `eval`, `new Function`)
- Official shared-memory allowlist check: Rust `OpenFileMappingW` is permitted **only** inside `sidecar/presence-vision-sidecar/src/official_shm.rs` and **only** for explicitly allowlisted public SDK names (`Local\IRSDKMemMapFileName`, `MumbleLink`, `acpmf_physics`, `acpmf_graphics`, `acpmf_static`).

## 5. Offline `morluto/rea` Investigation Protocol
- Run `rea` strictly offline against locally installed static files, localization tables, public log samples, or recorded replay files to confirm regex tokens, log timestamps, and UI string anchors.
- Never attach debuggers or `rea` live hooks to a running anti-cheat-protected process.
- Document every discovered static signal in each dossier's `reaNotes` field.

## 6. Verification Gate
```powershell
pnpm run audit:safety
pnpm run compile:dossiers
pnpm typecheck
pnpm test tests/v4/dossier-compiler.test.ts
```
**Acceptance Criteria:**
- `audit:safety` detects synthetic negative test fixtures (banned Win32 memory calls) and passes cleanly on the repo.
- `compile:dossiers` validates schemas deterministically and fails fast on invalid `appId`, non-loopback `C1` URLs, or missing `processNames`.
