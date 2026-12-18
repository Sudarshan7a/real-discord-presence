# Phase N3: Engine A — Upgraded Rust Win32 GUI Stub (~150 KB) & Pure-TS PE Stamper (`resedit`)

## 1. Objective & Scope
Implement **Engine A** for zero-console native detection on Win32 PC games, fixing every failure mode of the earlier windowless stub:
1. Build a compact (~150–250 KB) Rust Win32 GUI binary (`sidecar/presence-stub-gui`) with a real `HWND`, `WS_EX_NOACTIVATE`, `SW_SHOWMINNOACTIVE`, `GetMessageW` message pump, and a background `stdin` crash watcher thread.
2. Stamp authentic Windows PE `VERSIONINFO` metadata (`ProductName`, `FileDescription`, `OriginalFilename`, `InternalName`) onto copied binaries in pure TypeScript using `resedit` + `pe-library` (avoiding deprecated `rcedit`).
3. Stage via **file copy** (never NTFS hardlinks) under `%LOCALAPPDATA%\game-presence-emulator\stubs\<appId>\<relativePath>` with an **LRU cache capped at 20 games** (~3 MB max disk space) so repeated launches never trigger unnecessary Defender rescans.

## 2. Dependencies (Use `pnpm` Only)
```powershell
pnpm add resedit pe-library
```

## 3. Target Files & LOC Budgets
- `sidecar/presence-stub-gui/Cargo.toml` — Uses `windows-sys = { version = "0.61", features = ["Win32_Foundation", "Win32_UI_WindowsAndMessaging", "Win32_System_LibraryLoader"] }`, `opt-level = "z"`, `lto = true`, `strip = true`, `panic = "abort"`
- `sidecar/presence-stub-gui/src/main.rs` (< 120 LOC) — `#![windows_subsystem = "windows"]`, creates non-activating off-screen Win32 window titled via `--gpe-title "<Game Name>"`, pumps `GetMessageW`, exits immediately when `stdin` closes or parent crashes
- `src/core/pe-metadata-stamper.ts` (< 160 LOC) — Pure-TS `resedit` + `pe-library` wrapper stamping `VERSIONINFO` strings onto a copied buffer cleanly (with fallback to unstamped copy if a read error occurs, logging structured warning)
- `src/core/stub-lru-cache.ts` (< 150 LOC) — Tracks staged stubs in `stubs-cache-index.json`, evicting oldest unused copies beyond `maxEntries = 20`, enforcing strict `<stubsRoot>` containment
- `src/core/win32-stub-driver.ts` (< 240 LOC) — Implements `NativeDetectionDriver`, spawns with `shell: false`, `windowsHide: false` (window is already `SW_SHOWMINNOACTIVE` at `-32000,-32000`), bounded AV lock retries (`150 / 400 / 800ms` on `EBUSY`/`EPERM`), `active-stub.json` persistence, and safe startup orphan sweeper
- `package.json` — Add `"build:stub-gui": "cargo build --release --manifest-path sidecar/presence-stub-gui/Cargo.toml"` and bundle `presence-stub-gui.exe` in `electron-builder` `extraResources`
- `tests/native/win32-stub-driver.test.ts` (< 220 LOC) — PE metadata stamp verification, LRU eviction, path traversal blocking, `EBUSY` retry, and compiled binary `SIGKILL` crash cleanup test

## 4. Critical Engine A Invariants
- **Never use NTFS hardlinks (`fs.link`):** Always copy via `fs.copyFile` / `fs.writeFile` into `%LOCALAPPDATA%\game-presence-emulator\stubs\<numericAppId>\<relativePathSegments>`.
- **Path Containment Guard:** Assert `path.resolve(target).startsWith(path.resolve(stubsRootDir) + path.sep)` before every filesystem write or delete.
- **No Unwanted Focus Stealing:** Create the Win32 window with `WS_EX_NOACTIVATE` at `(-32000, -32000)` and display with `SW_SHOWMINNOACTIVE` so it never interrupts full-screen games or active typing while remaining visible to Windows Process Monitor and `discord_utils`.
- **Instant Crash Cleanup:** Background thread blocks on `std::io::stdin().read(&mut buf)`; on EOF or error, posts `WM_CLOSE` to `MAIN_HWND` and exits with code `0`.
- **Single Merged Card:** Always pass `args.pid = stub.pid` and exact matching `application_id` to `HardenedDiscordIpc.setActivity()`.

## 5. Automated Verification Gate
```powershell
pnpm run build:stub-gui
cargo test --manifest-path sidecar/presence-stub-gui/Cargo.toml
pnpm run audit:safety
pnpm typecheck
pnpm test tests/native/win32-stub-driver.test.ts
```

## 6. HARD STOP — YOUR TURN TO TEST (Live Native Windows Detection Test)
After automated checks pass, **STOP IMMEDIATELY** and guide the user through:
1. Run `window.__gpeBridgeStop()` in Discord Console so Engine B is completely OFF.
2. Start your Electron app (`pnpm dev`), select **Win32 GUI Stub** mode, and launch **Genshin Impact** (confirm real Genshin Impact is closed).
3. **Task Manager Verification:** Open Task Manager -> **Details** tab -> enable **Image path name** and **Description** columns. Confirm `GenshinImpact.exe` is running, its path ends in `genshin impact game\GenshinImpact.exe`, and **Description** displays `Genshin Impact`.
4. **Discord Detection Check (wait 10s):** Open Discord **User Settings -> Registered Games**. Confirm the green detected banner shows **Genshin Impact** and your profile displays **one** merged card.
5. **Activity History Commit Check:** Keep active for **2.5 minutes**, then click **Stop**. Wait 30 seconds. Confirm zero `GenshinImpact.exe` processes remain in Task Manager and **Registered Games / Recently Played** updates to **"Last played just now"**.
6. Ask the user to report exact observations (or Task Manager screenshot/path if blank) and reply: **"N3 PASS — proceed to Phase N4."**
