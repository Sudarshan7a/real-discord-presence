# Phase S1: Zero-CPU Self-Cleaning Rust Stub Binary (`sidecar/presence-stub`)

## 1. Objective & Scope
Create a minimal, zero-dependency Rust Win32 executable (`presence-stub.exe`) inside the existing `sidecar/` Cargo workspace:
- Uses `#![windows_subsystem = "windows"]` so **no console window** ever flashes.
- Consumes **0% CPU** and `~1–2 MB` RAM while blocking on its inherited `stdin` pipe.
- Accepts and safely ignores arbitrary CLI arguments required by Discord's `executables[].arguments` matching.
- **Self-cleans automatically** within milliseconds if Electron closes `stdin`, writes a byte, crashes, or is terminated via Task Manager—and exits immediately if double-clicked manually by a user.

## 2. Target Files
- `sidecar/presence-stub/Cargo.toml`
- `sidecar/presence-stub/src/main.rs` (< 80 LOC)
- `package.json` — Add `"build:stub": "cargo build --release --manifest-path sidecar/presence-stub/Cargo.toml"`
- `electron-builder` config — Bundle `sidecar/presence-stub/target/release/presence-stub.exe` under `extraResources` (`sidecar/presence-stub.exe`) and apply existing Authenticode signing hook if configured
- `tests/stub/rust-stub-lifecycle.test.ts` — Integration test spawning compiled `presence-stub.exe`

## 3. Rust Implementation

`sidecar/presence-stub/Cargo.toml`:
```toml
[package]
name = "presence-stub"
version = "0.1.0"
edition = "2021"

[profile.release]
opt-level = "z"
lto = true
codegen-units = 1
strip = true
panic = "abort"
```

`sidecar/presence-stub/src/main.rs`:
```rust
#![windows_subsystem = "windows"]

use std::io::Read;

fn main() {
    // Ignore all CLI arguments passed to satisfy Discord's `executables[].arguments` matching.
    // Block at 0% CPU on the inherited stdin pipe from Electron.
    // Exits cleanly with status 0 when Electron writes a byte, closes stdin, crashes,
    // or if the binary is launched manually without an open stdin pipe.
    let mut stdin = std::io::stdin();
    let mut buf = [0u8; 16];
    let _ = stdin.read(&mut buf);
}
```

> **Optional Hidden-HWND Extension Flag:** Keep the default build strictly zero-dependency headless Win32 (so Discord's DirectX/Vulkan overlay hook safely ignores it). Only add an opt-in Cargo feature `hidden-window` (`--gpe-hidden-window <title>` via minimal `windows-sys` `WS_EX_TOOLWINDOW`) if live Phase S6 testing reveals a specific Discord client build that requires an HWND.

## 4. Verification Gate
```powershell
cargo build --release --manifest-path sidecar/presence-stub/Cargo.toml
cargo test --manifest-path sidecar/presence-stub/Cargo.toml
pnpm run audit:safety
pnpm test tests/stub/rust-stub-lifecycle.test.ts
```
**Acceptance Criteria:**
- Compiled binary size is compact (~150–400 KB), unpacked (never UPX-compressed).
- Spawning with dummy quoted game CLI args stays alive while `stdin` is open, uses ~0% CPU, exits `< 200ms` on `stdin.end()`, and exits `< 500ms` when a helper parent process is hard-killed (`SIGKILL`).
