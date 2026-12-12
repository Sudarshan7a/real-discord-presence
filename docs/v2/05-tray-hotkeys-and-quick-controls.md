# Phase V2-5: State-Aware System Tray, Global Hotkeys, & Multi-Client Pipe Picker

## 1. Goal & Non-Goals

### Goal
Make the launcher effortless to control in the background while gaming or working:
1. **State-Aware Dynamic Windows Tray Icons:** Generate/load distinct 32x32 tray icons reflecting real-time state:
   - **Idle** (neutral gray dot)
   - **Active / Live** (green dot)
   - **Reconnecting / Warning** (amber dot)
   - **Paused / AFK** (blue/moon dot)
   - **Error (e.g. Admin mismatch)** (red dot)
2. **Rich Tray Context Menu:**
   - Top header showing live state + Discord username + active pipe (`discord-ipc-0`).
   - Quick-switch submenu for pinned/enabled games.
   - **Quick-AFK Toggle** (1-click pause/switch to AFK and back).
   - **Turn Off Presence**, **Open Launcher**, and **Quit** (clearing presence cleanly).
3. **Global Windows Hotkeys (`electron/main/hotkeys.ts`):**
   - Register opt-in `globalShortcut` bindings from `AppSettings`:
     - `globalToggleHotkey` (toggles last/active game ON or OFF)
     - `globalAfkHotkey` (toggles Quick-AFK mode)
   - Gracefully handle shortcut registration conflicts (return `{ ok: false, reason }` if another app already owns the key combo; never crash).
4. **Multi-Client Discord Pipe Picker:**
   - Expose `ipc:discoverPipes` so users running Discord Stable + PTB/Canary simultaneously can see active pipes (`discord-ipc-0`, `discord-ipc-1`, usernames) and pin a preferred pipe or leave on `Auto`.
5. **Startup Behavior (`idle` vs `resume_last`):**
   - If `startupBehavior === 'resume_last'` and `lastActiveGameId` exists, wait 3 seconds on boot and automatically start that game cleanly in the background.

### Non-Goals
- Do **not** register any default global hotkey until the user opts in (avoids surprising key hijacks inside FPS games like Valorant).

---

## 2. Exact File Delta

### CREATE
- `electron/main/hotkeys.ts` — Safe `globalShortcut` manager with conflict detection and unregister-on-quit cleanup
- `scripts/generate-icons.mjs` — Deterministic generator creating all 5 state tray PNGs (`tray-idle.png`, `tray-active.png`, `tray-reconnecting.png`, `tray-paused.png`, `tray-error.png`) plus `icon.png`

### MODIFY
- `src/shared/ipc-contract.ts` — Add `ipc:discoverPipes`, `hotkeys:validateAndSet`
- `electron/main/tray.ts` — Swap tray icon dynamically on every `presence:changed` event, add Quick-AFK menu item and pipe label
- `electron/main/index.ts` — Initialize `HotkeyManager`, unregister all shortcuts on `will-quit`, implement `resume_last` startup check
- `electron/main/ipc-handlers.ts` & `electron/preload.ts` — Expose `discoverPipes` and hotkey updates
- `electron/renderer/components/settings-panel.ts` — Add Hotkey recorder inputs, Startup Behavior selector, and Discord Client/Pipe Picker dropdown

---

## 3. Data & Interface Contracts

### 3.1 IPC Additions (`src/shared/ipc-contract.ts`)
```ts
'ipc:discoverPipes': { args: []; result: DiscoveredPipe[] };
'hotkeys:update': {
  args: [patch: { globalToggleHotkey?: string; globalAfkHotkey?: string }];
  result: {
    settings: AppSettings;
    errors: Partial<Record<'globalToggleHotkey' | 'globalAfkHotkey', string>>;
  };
};
```

### 3.2 Hotkey Manager Rules (`electron/main/hotkeys.ts`)
- Always call `globalShortcut.unregisterAll()` before re-registering updated shortcuts.
- Reject dangerous/bare single-key accelerators (require at least one modifier like `Ctrl`, `Alt`, or `Shift` + a key).
- Catch `globalShortcut.register()` returning `false` and return a clear human message: `"Shortcut is already in use by another application."`.
- Always call `globalShortcut.unregisterAll()` inside `app.on('will-quit')`.

---

## 4. Implementation Specification & Edge Cases

### 4.1 Dynamic Tray Icon Mapping (`electron/main/tray.ts`)
| `SessionSnapshot.status` | Tray Icon File | Tooltip Summary |
| :--- | :--- | :--- |
| `idle` | `tray-idle.png` | `Game Presence Launcher — Idle` |
| `connecting` / `reconnecting` | `tray-reconnecting.png` | `Reconnecting to Discord...` |
| `active` | `tray-active.png` | `Playing <Game> (discord-ipc-0)` |
| `paused` | `tray-paused.png` | `Paused (<pauseReason>)` |
| `error` | `tray-error.png` | `Discord Error — click to view` |

- Pre-load all 5 `nativeImage` instances once at startup (do not hit disk on every status event).

### 4.2 Startup `resume_last` Safeguard
- Save `lastActiveGameId` whenever `turnOn()` succeeds.
- On app ready, if `settings.startupBehavior === 'resume_last'` and `settings.lastActiveGameId` exists:
  - Delay 3 seconds so Discord Desktop has time to open pipes on Windows login.
  - Call `presence.turnOn({ gameId })` — if Discord isn't ready yet, `PresenceManager`'s exponential backoff handles reconnection cleanly without showing a blocking error dialog.

### 4.3 Multi-Client Pipe Picker
- In Settings, provide a dropdown: `Auto (First Available)` plus `discord-ipc-0`..`discord-ipc-9` populated by a **Scan Active Discord Clients** button.
- Changing `preferredPipeIndex` while a session is active immediately reconnects `HardenedDiscordIpc` to the newly selected pipe without losing `startTimestamp`.

---

## 5. Verification Gate

```powershell
pnpm typecheck
pnpm build
pnpm test
pnpm start
```

### Pass Criteria
1. All 5 state tray PNGs exist in `assets/` and copy cleanly to `dist/assets/`.
2. Turning presence ON switches the Windows tray icon to the green dot; clicking **Quick-AFK** switches it to paused; turning OFF returns it to idle.
3. Binding `Ctrl+Alt+P` in Settings toggles presence ON/OFF while another window (e.g., Notepad or Browser) is focused.
4. Clicking **Scan Active Discord Clients** lists the running Discord pipe and username without publishing any fake presence.
5. Quitting from the tray unregisters hotkeys and clears Discord presence cleanly.
