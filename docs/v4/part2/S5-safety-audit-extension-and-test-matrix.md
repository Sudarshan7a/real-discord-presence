# Phase S5: Safety Audit v4 Extension & Automated Stub Test Matrix

## 1. Objective & Scope
Extend `scripts/audit-safety.mjs` to continuously guard the new Rust stub crate and staging manager against regressions, and execute the full automated end-to-end stub test matrix before touching live Discord Desktop.

## 2. Safety Audit Additions (`scripts/audit-safety.mjs`)
Add dedicated checks covering `sidecar/presence-stub/src/` and `src/core/stub-*.ts`:
1. **Rust Stub Zero-Intrusion Audit:**
   - Scan `sidecar/presence-stub/src/**/*.rs` for banned Win32/memory/network/registry crates and symbols (`ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess`, `TcpStream`, `UdpSocket`, `reqwest`, `RegSetValue`, `SetWindowsHookEx`).
   - Fail if `sidecar/presence-stub/Cargo.toml` introduces unexpected network or memory dependencies.
2. **Staging & Spawn Hardening Audit:**
   - Assert `src/core/stub-process-manager.ts` never passes `shell: true` and never calls `exec`/`execSync`.
   - Assert `<stubsRoot>` containment guard (`startsWith`) is present before `fs.link`, `fs.copyFile`, and `fs.rm`.
3. **Zero Discord Token / Quest-Spoofing Audit:**
   - Explicitly forbid any reference to Discord `%APPDATA%\discord\Local Storage\leveldb`, `discord.com/api/v*/quests`, or Discord user `Authorization` token extraction across the entire repository.

## 3. Automated Regression Matrix (`tests/stub/e2e-stub-matrix.test.ts`)
Verify all 8 automated scenarios without requiring live Discord:
1. Tier 1 Win32 game -> hardlinks stub, spawns with `shell: false`, binds `args.pid`, cleans up on stop.
2. Tier 2 multi-segment path + quoted CLI arguments -> recreates nested folders, passes exact argv array.
3. Tier 4 console-only game -> never touches filesystem, never spawns process, publishes IPC normally.
4. Tier 5 guarded anti-cheat active -> blocks stub spawn with `ANTICHEAT_ACTIVE`, falls back cleanly to IPC-only.
5. `EXDEV` cross-volume error -> seamlessly falls back from `fs.link` to `fs.copyFile`.
6. Transient `EBUSY` Defender lock -> retries with `[150, 400, 800]` ms backoff and succeeds.
7. Real game launches mid-stub -> immediately terminates stub, clears `ignorePid`, rebinds IPC to real PID.
8. Simulated parent `SIGKILL` crash -> real compiled `presence-stub.exe` exits in `< 500ms`, and `sweepOrphanedStub()` handles stale `active-stub.json` safely.

## 4. Verification Gate
```powershell
pnpm run audit:safety
pnpm run validate:packs
cargo test --manifest-path sidecar/presence-stub/Cargo.toml
pnpm typecheck
pnpm test
```
