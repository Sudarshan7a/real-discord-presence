# Phase V2-6: Live IPC Frame Inspector, Debug Bundle, Shareable Game Packs, & `.crp` Importer

## 1. Goal & Non-Goals

### Goal
Make troubleshooting effortless (for both humans and AI assistants) and make sharing or migrating game libraries frictionless:
1. **Live IPC Frame Inspector (`diagnostics-drawer.ts`):** Display the last 25 outbound/inbound Discord IPC frames (exact sanitized `SET_ACTIVITY` JSON payloads, `nonce`, ACK latency, and raw Discord error codes).
2. **1-Click "Copy Debug Bundle" (`src/core/debug-bundle.ts`):** Generate a clean, redacted JSON report containing app version, Electron/Node/OS versions, active pipe index, catalog status, sanitized session state, last 25 IPC frames, and last 50 structured log entries—ready to paste into any issue tracker or AI chat.
3. **Shareable Game Packs (`.json`):**
   - Export a **Single Game Pack** (one game + all presets + badges + buttons) OR **Full Library Backup** with a standard envelope (`{ format: 'gpe-game-pack', schemaVersion: 2, exportedAt, games: [...] }`).
   - Import preview showing how many games will be added vs. updated, validated strictly with Zod.
4. **CustomRP `.crp` Preset Importer (`src/games/crp-importer.ts`):**
   - Parse legacy CustomRP `.crp` XML preset files (mapping `ID`, `Details`, `State`, `LargeKey`, `LargeText`, `SmallKey`, `SmallText`, `Button1Text/URL`, `Button2Text/URL`, `Type`) into a valid V2 `SavedGame` entry.

### Non-Goals
- Do **not** include any cloud sync server or account login—everything stays 100% local and file-based.

---

## 2. Exact File Delta

### CREATE
- `src/core/debug-bundle.ts` — Builds sanitized, path-redacted diagnostic bundle JSON
- `src/games/crp-importer.ts` — Zero-dependency safe parser for CustomRP `.crp` XML files -> V2 `SavedGame`
- `electron/renderer/components/diagnostics-drawer.ts` — Diagnostics panel with Live IPC Frame Inspector, Privacy Preflight Check, and Copy Debug Bundle button
- `tests/crp-importer-and-bundle.test.ts` — Unit tests for `.crp` XML parsing, Game Pack round-trip import/export, and debug bundle redaction

### MODIFY
- `src/shared/ipc-contract.ts` — Add `diagnostics:getTrace`, `diagnostics:copyDebugBundle`, `library:exportGame`, `library:importCrp`
- `src/games/library-store.ts` — Add `exportGamePack(ids?: string[])` and envelope-aware `importGamePack(rawText)` (still accepting legacy bare-array V1 exports)
- `electron/main/ipc-handlers.ts` & `electron/preload.ts` — Wire debug bundle clipboard copy, single-game pack export, and `.crp` import dialog
- `electron/renderer/index.html` & `electron/renderer/app.ts` — Mount `diagnostics-drawer.ts` and wire Export Game Pack / Import `.crp` buttons

---

## 3. Data & Interface Contracts

### 3.1 Shareable Game Pack Envelope
```ts
export interface GamePackFile {
  format: 'gpe-game-pack';
  schemaVersion: 2;
  exportedAt: string; // ISO-8601
  games: SavedGame[];
}
```

### 3.2 Debug Bundle Schema (`src/core/debug-bundle.ts`)
```ts
export interface DebugBundle {
  generatedAt: string;
  appVersion: string;
  versions: {
    electron: string;
    node: string;
    platform: string;
    osRelease: string;
  };
  catalog: CatalogStatus;
  session: SessionSnapshot;
  settingsRedacted: Omit<AppSettings, 'templateVars'>;
  recentIpcFrames: IpcTraceEntry[];
  recentLogs: StructuredLogEntry[];
}
```
Redaction rules:
- Replace any Windows user profile path (`C:\Users\<name>`) in log strings with `<USER_HOME>`.
- Never include raw environment variables or unrelated OS data.

---

## 4. Implementation Specification & Edge Cases

### 4.1 CustomRP `.crp` Importer (`src/games/crp-importer.ts`)
- CustomRP `.crp` files are flat XML documents containing tags like `<ID>`, `<Details>`, `<State>`, `<LargeKey>`, `<LargeText>`, `<SmallKey>`, `<SmallText>`, `<Button1Text>`, `<Button1URL>`, `<Button2Text>`, `<Button2URL>`, `<Type>`.
- Parse tags cleanly with entity unescaping (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`) without adding heavy XML dependencies.
- Validate extracted `ID` matches `/^\d{17,20}$/`; map `Type` safely into `0 | 2 | 3 | 5` (default `0`).
- Derive default game name from `<LargeText>` or the `.crp` filename (e.g., `valorant-ranked.crp` -> `Valorant Ranked`) and pass the resulting object through `SavedGameSchema.parse()`.
- Reject malformed or empty files with a clear user-facing error message.

### 4.2 Diagnostics Drawer (`electron/renderer/components/diagnostics-drawer.ts`)
- **Summary Header:** Connected Discord User, Active Pipe (`discord-ipc-0`), Last ACK Latency (`ms`), Catalog Count.
- **IPC Frame Inspector:** Scrollable list of the latest 25 outbound/inbound frames showing timestamp, direction (`OUT` / `IN`), `cmd`/`evt`, and expandable pretty-printed JSON payload.
- **Copy Debug Bundle Button:** Calls `diagnostics:copyDebugBundle` (main process writes to Electron `clipboard.writeText(...)`) and flashes `"Copied!"` confirmation for 2 seconds.
- **Open Logs Folder Button (optional convenience):** Safe `shell.openPath(logsDir)` for direct inspection of `app.log`.

---

## 5. Verification Gate

```powershell
pnpm typecheck
pnpm build
pnpm test
pnpm start
```

### Pass Criteria
1. `tests/crp-importer-and-bundle.test.ts` passes:
   - Valid sample `.crp` XML converts into a valid V2 `SavedGame` with buttons and small/large assets.
   - Corrupt `.crp` file fails cleanly with a descriptive error.
   - `buildDebugBundle()` redacts `C:\Users\<username>` paths cleanly.
   - Game Pack export -> import round-trip preserves all V2 fields (`activityType`, `statusDisplayType`, `buttons`, `tags`, `presets`).
2. Clicking **Copy Debug Bundle** in the live UI copies valid, readable JSON to the Windows clipboard.
3. Live IPC Frame Inspector shows the actual `SET_ACTIVITY` JSON sent to Discord and the matching `nonce` ACK reply.
