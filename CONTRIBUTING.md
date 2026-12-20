# Contributing

Thanks for contributing to `game-presence-emulator`.

## Toolchain Requirements

- **Windows 10 or 11 (x64)**
- **Node.js 22+**
- **`pnpm`** (do not use `npm` or `npx`)
- **Rust stable toolchain (`cargo`)** when modifying crates under `sidecar/`

## Local Development Setup

```powershell
pnpm install
pnpm typecheck
pnpm test
pnpm run release:verify:v4
```

To run the desktop app in development mode:

```powershell
pnpm dev
```

When modifying any Rust sidecar under `sidecar/`:

```powershell
cargo clippy --all-targets -- -D warnings
cargo test
```

## Guidelines

- **Module size:** Keep individual source files cohesive and concise (**under 300 LOC** target).
- **IPC contract:** Every new IPC channel must be declared in `src/shared/ipc-contract.ts` first, registered via `handleIpc(...)` in `electron/main/`, and exposed via `electron/preload.ts` and `src/renderer/types/presence-api.d.ts`.
- **Safety invariants:** Never add process memory reading, DLL injection, `shell: true`, `0.0.0.0` listeners, or `dangerouslySetInnerHTML`. `pnpm run audit:safety` must pass.
- **Packs & dossiers:** See [docs/CONTRIBUTING_DOSSIERS.md](docs/CONTRIBUTING_DOSSIERS.md) for adding or updating game packs and V4 dossiers.
- **Tests:** Do not weaken existing test assertions to justify a refactor.

## AI-Assisted Pull Requests

Pull requests written or assisted by AI tools are welcome **only** when:

1. The author discloses AI assistance in the PR description.
2. A human maintainer or contributor has reviewed, understood, and tested every line changed locally.
3. All required verification commands pass in CI.

Unreviewed mass-generated PRs will be closed without merge.
