# Phase V2-7: Hardening, Windows Failure-Injection QA, & Release Packaging

## 1. Goal & Non-Goals

### Goal
Verify the complete V2 desktop application under real-world Windows failure conditions, confirm strict anti-cheat/Discord ToS safety boundaries, and produce a clean standalone Windows installer (NSIS `.exe`) and portable executable via `pnpm dist:win`.

### Non-Goals
- Do **not** add new features in this phase—focus strictly on bug fixes, edge-case hardening, regression tests, and packaging polish.

---

## 2. Exact File Delta

### CREATE
- `tests/regression-smoke.test.ts` — End-to-end integration test combining `LibraryStore`, `DiscordGameCatalog` (mocked), `PresenceManager`, and `MockDiscordIpcServer`
- `docs/v2/RELEASE-CHECKLIST.md` — Printable/checkable QA sign-off record for every release build

### MODIFY
- `electron-builder.yml` — Verify `files` includes `dist/**/*`, `assets/**/*`, `package.json`; exclude `docs/`, `tests/`, `*.map` from production installer; configure NSIS + portable x64 targets
- `package.json` — Bump version to `2.0.0` once all QA gates pass
- Any minor bug fixes surfaced during failure-injection QA

---

## 3. Automated Regression & Safety Audit

### 3.1 Full Integration Smoke Test (`tests/regression-smoke.test.ts`)
Spin up `MockDiscordIpcServer` + temp `userData` directory and assert in one continuous flow:
1. First launch seeds starter games and writes Schema V2 `library.json`.
2. Adding a game via catalog search (including regional alias `"mingchao"`) persists cleanly.
3. `turnOn()` connects over named pipe, sends V2 `SET_ACTIVITY` (with `status_display_type`, `small_image`, `buttons`), and receives ACK.
4. `updateActivity()` twice within 2 seconds coalesces into 1 trailing update after cooldown while preserving `startTimestamp`.
5. Simulated server socket drop triggers `reconnecting` and automatically restores presence when the mock server restarts.
6. `turnOff()` sends `activity: null` and closes the pipe cleanly.

### 3.2 Anti-Cheat & Discord ToS Safety Audit
Before packaging, run a static codebase scan verifying zero prohibited patterns exist anywhere in `src/` or `electron/`:
- Zero references to Discord user tokens, `localStorage`/`LevelDB` reading, or `%APPDATA%\discord` file reads.
- Zero native DLL injection, `WriteProcessMemory`, `OpenProcess`, or executable-name spoofing.
- Zero `nodeIntegration: true`, zero `contextIsolation: false`, zero unsanitized `innerHTML` with user data.
- `conflict-watcher.ts` defaults to `enabled: false` and only performs read-only `tasklist` queries when explicitly enabled by the user.

---

## 4. Mandatory Manual Windows Failure-Injection QA Matrix

Run every test below on the **packaged** Windows build (not just `pnpm start`) installed outside the git repo:

| # | Test Scenario | Steps to Execute | Required Pass Behavior |
| :--- | :--- | :--- | :--- |
| **QA-01** | **Fresh First-Run Install** | Install NSIS `.exe` with no existing `%APPDATA%\game-presence-emulator`. | Launches cleanly with no Node.js dependency, caches Discord catalog in background, resolves starter games automatically. |
| **QA-02** | **V1 -> V2 Upgrade Preservation** | Place an old V1 bare-array `library.json` in `%APPDATA%`, launch V2. | Creates `library.v1.bak.json`, migrates all existing games/presets intact, zero crash. |
| **QA-03** | **Offline Launch** | Disconnect Wi-Fi/Ethernet and launch app. | Boots instantly from cached catalog (or empty offline fallback), Custom App ID games work normally. |
| **QA-04** | **Admin Permission Mismatch (`EACCES`)** | Run Discord Desktop as Administrator; run launcher as normal user; click Turn On. | Halts reconnect loop immediately and shows clear red Administrator-mismatch banner. |
| **QA-05** | **Discord Kill & Restart** | Start presence, fully quit Discord (tray -> Quit Discord), wait 5s, reopen Discord. | Launcher enters `Reconnecting` (amber tray icon) and restores active presence automatically within ~15s after Discord opens. |
| **QA-06** | **Windows Sleep / Wake** | Start presence, put PC/laptop to Sleep for 1 minute, wake up. | `powerMonitor.resume` refreshes dead IPC pipe and restores presence cleanly. |
| **QA-07** | **Rapid Preset Spam** | Click 5 different presets within 4 seconds while live. | UI shows `"Syncing in Xs..."`, final clicked preset publishes cleanly after cooldown, elapsed timer does NOT reset. |
| **QA-08** | **Single-Instance Lock & Tray** | Close window (`X`), double-click desktop shortcut again, then Quit from tray. | `X` minimizes to tray while presence stays live; second launch focuses existing window; Quit from tray clears Discord presence immediately. |
| **QA-09** | **Corrupt JSON Recovery** | Manually truncate `library.json` mid-file while closed, then launch app. | Recovers cleanly from `library.json.bak` without losing games or crashing. |
| **QA-10** | **Quiet Hours & Quick-AFK** | Set Quiet Hours covering current minute (or toggle Quick-AFK via global hotkey). | Presence pauses/switches cleanly, tray icon changes to paused state, and resumes cleanly when turned off. |

---

## 5. Windows Release Build (`electron-builder.yml`)

```yaml
appId: com.sudarshan.gamepresenceemulator
productName: Game Presence Launcher
directories:
  output: release
files:
  - dist/**/*
  - "!dist/**/*.map"
  - assets/**/*
  - package.json
win:
  icon: assets/icon.png
  target:
    - target: nsis
      arch:
        - x64
    - target: portable
      arch:
        - x64
nsis:
  oneClick: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
  deleteAppDataOnUninstall: false
```

Note `deleteAppDataOnUninstall: false` so reinstalling or upgrading never wipes a user's saved game library.

---

## 6. Final Release Verification Commands

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm dist:win
```

### Final Ship Criteria
1. All automated tests (`pnpm test`) and strict TypeScript checks (`pnpm typecheck`) pass with `0` errors.
2. `release/` contains both the NSIS installer (`Game Presence Launcher Setup 2.0.0.exe`) and portable executable (`Game Presence Launcher 2.0.0.exe`).
3. Packaged app installs cleanly into a separate folder, passes **QA-01 through QA-10**, and writes all mutable data strictly under `%APPDATA%\game-presence-emulator` (never inside `Program Files`).
