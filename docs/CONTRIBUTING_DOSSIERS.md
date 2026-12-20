# Contributing Game Packs & V4 Dossiers

This guide covers adding or updating a game pack and its compiled V4 dossier without touching core runtime code.

## 1. Check If the Game Already Exists

Search `packs/` and `dossiers/` first:

```powershell
Get-ChildItem -Path packs,dossiers -Recurse -Filter "*.json" | Select-String -Pattern "your-game-name"
```

## 2. Verify the Official Discord Application ID

1. Confirm the game's Application ID from Discord's official detectable games catalog (`src/games/discord-catalog.ts`).
2. Never invent placeholder IDs or reuse another game's ID.
3. Confirm whether the game uses kernel anti-cheat (e.g., Vanguard, EAC, BattlEye). If it does, flag it appropriately so Engine A stubs remain suppressed while anti-cheat is active.

## 3. Add or Update the Pack & Dossier

- **Pack:** Add or edit the game entry under `packs/core/` or `packs/expansion/` matching the schema in `src/shared/pack-schema.ts`.
- **Dossier:** Add or edit the game dossier under `dossiers/` matching `src/shared/dossier-schema.ts`.
- Keep all detectors strictly **read-only** (no memory reading, no DLL hooks, no file locking).
- Any loopback endpoint must bind strictly to `127.0.0.1`.

## 4. Validate Locally

Run these three commands before opening a pull request:

```powershell
pnpm run compile:dossiers
pnpm run validate:packs
pnpm run test:replays
```

Also run the safety audit and tests:

```powershell
pnpm run audit:safety
pnpm test
```

## 5. Open a Pull Request

- Disclose any AI assistance in the PR description (every changed line must be human-reviewed and tested).
- Confirm all checks above pass.
