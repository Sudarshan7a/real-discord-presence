# Phase V4-09: PrestigeCopyCompiler & 63-Game Pack Template Upgrade

## 1. Objective & Scope
Build `PrestigeCopyCompiler` (`src/v4/prestige-copy-compiler.ts`) to transform a `FusedGameState` + `PrestigeVerdict` into crisp, social-value Discord Rich Presence payloads (`details`, `state`, `party`, `timestamps`, `assets`) across all 63 packs—with strict Discord length bounds, conditional slot rendering, `soloLocked` enforcement, and `SavedGameSchema` backward-compatible normalization.

## 2. Target Files & LOC Budgets
- `src/v4/prestige-copy-compiler.ts` (< 240 LOC) — Safe conditional template renderer (`{{?prestige}}{{rankBadge}} · {{/prestige}}{{mode}}`), zero `eval`, automatic separator cleanup, UTF-8 byte/char clamping
- `src/shared/saved-game-schema.ts` (update) — Backward-compatible v3 -> v4 migration for user saved games (`v4Overrides`, `prestigeMode: 'strict' | 'balanced' | 'off'`)
- `scripts/upgrade-pack-templates.ts` (< 180 LOC) — Validates and upgrades all 63 game packs with V4 dynamic template slots and verified image asset keys
- `tests/v4/prestige-copy-compiler.test.ts` — Fuzz + snapshot tests across all 63 packs

## 3. Discord Rich Presence Field Invariants
| Field | Min Length | Max Length | Compiler Rule |
|---|---|---|---|
| `details` | `2` chars | `128` chars | Trim trailing separators (`·`, `|`, `-`), pad or omit if `< 2` chars, ellipsis-clamp `<= 128` |
| `state` | `2` chars | `128` chars | Same safe cleanup + clamp; automatically omits suppressed rank tokens |
| `largeImageText` | `2` chars | `128` chars | Optional prestige tooltip (e.g., `Immortal 2 Lobby · Ascent`) |
| `party` | `[1, max]` | `size <= max` | **Omitted completely** whenever `dossier.soloLocked === true` (e.g., Spiral Abyss, Shiyu Defense, Sekiro, Celeste) |
| `timestamps.start` | epoch sec | monotonic | Preserved across sub-state updates inside the same match/floor so Discord's elapsed timer never resets prematurely |

## 4. Template Syntax (Safe Non-Eval)
Support only 3 deterministic AST node types:
1. Literal text
2. Variable lookup: `{{fieldName}}` (HTML/control-char stripped)
3. Conditional block: `{{#if fieldName}}...{{/if}}` and `{{#if prestige}}...{{/if}}`

Example compiled outputs:
- **VALORANT (Immortal Lobby):** `details: "Competitive · Ascent (8-6)"` | `state: "Immortal 2 Lobby · Solo Queue"`
- **VALORANT (Gold Lobby — suppressed):** `details: "Competitive · Ascent (8-6)"` | `state: "In Match"`
- **Genshin Impact (Abyss 12-3):** `details: "Spiral Abyss · Floor 12-3"` | `state: "Chasing 36★ Clear"` (`soloLocked: true` -> no party counters)

## 5. Verification Gate
```powershell
pnpm run upgrade:packs
pnpm run validate:packs
pnpm typecheck
pnpm test tests/v4/prestige-copy-compiler.test.ts
```
**Acceptance Criteria:** Every single one of the 63 packs renders valid Discord payloads under both `prestige = true` and `prestige = false`, with zero empty separators (`" · "`), zero overflows (`> 128`), and zero `party` objects on `soloLocked` titles.
