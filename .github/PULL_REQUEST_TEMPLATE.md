## Summary

Briefly describe what changed and why.

## AI Assistance Disclosure

- [ ] No AI tools were used, **or**
- [ ] AI assistance was used and every changed line was reviewed and tested locally by a human.

## Verification Checklist

- [ ] `pnpm run audit:safety` passes
- [ ] `pnpm run validate:packs` passes
- [ ] `pnpm typecheck` passes
- [ ] `pnpm test` passes
- [ ] `pnpm run release:verify:v4` passes
- [ ] `pnpm build` passes
- [ ] If any Rust crate under `sidecar/` changed: `cargo clippy --all-targets -- -D warnings` and `cargo test` pass
- [ ] New IPC channels (if any) are declared in `src/shared/ipc-contract.ts`, handled in `electron/main/`, and exposed via `electron/preload.ts` + `src/renderer/types/presence-api.d.ts`
