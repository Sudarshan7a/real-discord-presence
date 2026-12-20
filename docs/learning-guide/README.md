# Presence Studio Learning Guide & Architecture Manual

Welcome to **Presence Studio** (`game-presence-emulator` v4.0.0) — a Windows desktop Discord Rich Presence launcher and automatic game-state detector built with Electron, strict TypeScript, React 19, Tailwind CSS v4, Zustand, Base UI, and two tiny Rust sidecars.

![Presence Studio Main View](./screenshots/01-studio-main-view.png)

This folder (`docs/learning-guide/`) is the **single complete Learning Hub** for Presence Studio. Paired with the in-app **Interactive Guided Onboarding Tour (`F1` or `Tour` in the Titlebar)**, it answers three core goals in plain English *and* deep technical detail:

1. **How do I use every single feature of Presence Studio to its fullest?** (Left sidebar colored dots, Stage Composer, Solo-Lock, Advanced RPC Links & Timers, The Bridge vs Local Process Stub, State Flow Timeline, 7-Level Arbitrator HUD, V4 Inspector, Vision ROI Studio, Command Palette, Setup Wizards, Settings, and shortcuts.)
2. **How does the app work under the hood?** (Every abstraction, Electron Main/Preload/Renderer boundary, 8-byte binary Discord named pipes, 7-Level Priority Arbitrator, Clusters A/B/C/D, V4 C1–C6 fusion, Rust WGC/WinRT OCR sidecar, Console Bridge, Process Stub, and static zero-backdoor safety guarantees.)
3. **Where did all this knowledge come from, and how do I fix the app if Discord or a game changes?** (Exact API/protocol/DevTools/WinRT sources plus an 8-scenario symptom -> root-cause -> exact file -> verification command repair playbook.)

---

## Start Here

- **Best interactive experience (offline in any browser):** Double-click **[presence-studio-interactive-guide.html](./presence-studio-interactive-guide.html)**! Includes all 8 annotated app screenshots with click-to-zoom lightbox, an interactive **Sidebar Dot Decoder**, an interactive **Discord IPC Sanitizer & 8-Byte Binary Header Simulator**, a searchable **Function & Module Encyclopedia**, and an interactive **Discord Change Repair Finder**.
- **In-app quick tour:** Press **`F1`** inside Presence Studio (or click **`Tour`** in the top Titlebar) to step through live UI highlights with *"Requirements Before This Step"* cards.

---

## 5-Minute Quickstart

1. **Make sure Discord Desktop is open on Windows** (not web-only browser Discord — browsers do not host `\\.\pipe\discord-ipc-0`).
2. **Check Discord Privacy:** In Discord User Settings -> *Activity Privacy*, turn ON *"Share your detected activity with others"* and make sure your status is not *Invisible*.
3. **Pick any game** from the left sidebar (or press `Ctrl+K` to search curated packs and the synced Discord catalog).
4. **Check the colored dot (if any)** next to the game to see whether it updates automatically (`API`, `LOG`, `MOD`, `OCR`) or via `Manual / Flow`.
5. **Compose & click `Apply Presence` (`Ctrl+Enter`):** Pick a Value Pillar (`Endgame`, `Story`, `Farming`, `Co-op`, `Chill`), toggle Modifier Pills, optionally expand **Advanced RPC, Links & Timers**, and inspect the right-hand Live Discord Preview.
6. **Want "Registered Games / Last Played" green status too?** Click **Copy Console Bridge Snippet** (*"The Bridge"*) and paste it into Discord Desktop's DevTools Console (`Ctrl+Shift+I`), or toggle the opt-in **Sync "Last Played" History** switch.

---

## Documentation Index

| Resource | Best For | Link |
|---|---|---|
| **Offline Interactive HTML Handbook** | Single-hub interactive visual manual with **8 real screenshots + lightbox**, Dot Decoder, Live Binary IPC Frame Simulator, Function Search & Repair Finder | [presence-studio-interactive-guide.html](./presence-studio-interactive-guide.html) |
| **01 · User Guide & All Features** | Plain-English feature manual with inline UI screenshots, colored dots, Bridge vs Stub, Flow Timeline, Wizards & shortcuts | [01-user-guide-and-features.md](./01-user-guide-and-features.md) |
| **02 · Under the Hood Architecture** | Deep internals: zero-backdoor safety proof, Electron IPC, 8-byte binary Discord wire frames, 7-Level Arbitrator, Clusters A–D, V4 C1–C6, Rust sidecars | [02-under-the-hood-architecture.md](./02-under-the-hood-architecture.md) |
| **03 · Complete Function Reference** | File-by-file and exported-symbol encyclopedia across `src/`, `electron/`, `sidecar/`, `src/renderer/`, and `scripts/` | [03-complete-function-reference.md](./03-complete-function-reference.md) |
| **04 · Sources & Discord Maintenance Guide** | Exact Discord/game/WinRT knowledge sources + 8 concrete *"What if Discord changes X?"* repair recipes | [04-sources-and-discord-maintenance-guide.md](./04-sources-and-discord-maintenance-guide.md) |

> **Note on UI Folders in the Repo:** The shipping UI runs from `src/renderer/` (React 19 + Tailwind CSS v4 + Zustand + Base UI, built by `electron-vite`). An older legacy DOM renderer remains in `electron/renderer/` with `scripts/build-renderer.mjs` (`pnpm run build:renderer`), while live builds use `electron/main/index.ts`, `electron/preload.ts`, and `src/renderer/index.html`.
