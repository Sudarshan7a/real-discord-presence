# Security Policy

## Supported Versions

Only the latest release on the `main` branch receives security fixes.

| Version | Supported |
| ------- | --------- |
| 4.x     | Yes       |
| < 4.0   | No        |

## Reporting a Vulnerability

Do **not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately through **GitHub Private Vulnerability Reporting**:

1. Open the repository's **Security** tab on GitHub.
2. Click **Report a vulnerability**.
3. Include a concise reproduction, affected version, and impact summary.

Please **never** include Discord tokens, Riot lockfile passwords, API keys, or unredacted local paths in any report.

## Architecture & Safety Guarantees

`game-presence-emulator` is built around strict read-only and non-intrusive boundaries enforced by `pnpm run audit:safety`:

- **Zero Game Intrusion:** No `ReadProcessMemory`, `WriteProcessMemory`, `OpenProcess` on game or system processes, DLL injection, DirectX/Vulkan hooks, or kernel anti-cheat interaction.
- **Read-Only External I/O:** Game logs, saves, replays, and lockfiles are opened read-only without file locking.
- **Loopback-Only Networking:** Local bridges bind strictly to `127.0.0.1` (never `0.0.0.0`) with `Origin`, `Host`, and per-session token verification.
- **Hardened Child Processes:** Native Rust sidecars (`presence-stub`, `presence-vision-sidecar`, `presence-audio-sidecar`) are spawned with `shell: false` and path-containment checks.
- **Account & Anti-Cheat Safety:** Stubs are suppressed while kernel anti-cheat processes are active. The app never reads Discord `Local Storage/leveldb`, never self-bots, and never spoofs Discord Quests or Game Time badges.
- **Strict Renderer CSP:** `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, and zero `innerHTML` / `dangerouslySetInnerHTML`.
