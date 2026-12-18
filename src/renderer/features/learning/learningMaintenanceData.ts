export interface KnowledgeSourceItem {
  id: string;
  topic: string;
  origin: string;
  urlsOrArtifacts: string[];
  howWeVerifiedIt: string;
}

export interface DiscordChangePlaybookItem {
  id: string;
  scenario: string;
  symptoms: string[];
  whyItHappens: string;
  whereToCheck: string;
  filesToEdit: string[];
  howToFix: string;
  verifyCommand: string;
}

export const KNOWLEDGE_SOURCES: ReadonlyArray<KnowledgeSourceItem> = [
  {
    id: 'discord-ipc-wire',
    topic: 'Local Discord Named-Pipe RPC Protocol (SET_ACTIVITY)',
    origin: 'Official Discord Game SDK / Legacy RPC Named-Pipe Wire Spec & Live Pipe Smoke Tests',
    urlsOrArtifacts: [
      '\\\\.\\pipe\\discord-ipc-0 .. \\\\.\\pipe\\discord-ipc-9',
      'https://discord.com/developers/docs/rich-presence/overview',
      'scripts/live-discord-smoke-v4.mjs',
    ],
    howWeVerifiedIt:
      'Probed live Discord Desktop pipes using 8-byte UInt32LE headers (HANDSHAKE=0, FRAME=1, CLOSE=2, PING=3, PONG=4) and verified modern fields like status_display_type, details_url, buttons, and 128-char limits against tests/mock-discord-ipc.ts and live Discord.',
  },
  {
    id: 'discord-rest-catalog',
    topic: 'Discord Detectable Games, Exclusions, App RPC & Assets APIs',
    origin: 'Public unauthenticated Discord v10 REST APIs + CDN URL conventions',
    urlsOrArtifacts: [
      'https://discord.com/api/v10/applications/detectable',
      'https://discord.com/api/v10/games/detectable/exclusions',
      'https://discord.com/api/v10/applications/{appId}/rpc',
      'https://discord.com/api/v10/oauth2/applications/{appId}/assets',
      'https://cdn.discordapp.com/app-icons/{appId}/{hash}.png?size=256',
    ],
    howWeVerifiedIt:
      'Verified by DiscordGameCatalog (src/games/discord-catalog.ts), AssetInspector (src/games/asset-inspector.ts), and scripts/diagnose-native-detection.mjs against 19,000+ live catalog entries.',
  },
  {
    id: 'discord-client-stores',
    topic: 'Discord Desktop RunningGameStore, FluxDispatcher & Activity History',
    origin: 'Discord Desktop DevTools Webpack inspection + Electron CSP loopback allowance (127.0.0.1:*)',
    urlsOrArtifacts: [
      '%APPDATA%\\discord\\settings.json (DANGEROUS_ENABLE_DEVTOOLS...)',
      'window.webpackChunkdiscord_app',
      'src/core/console-snippet-generator.ts',
    ],
    howWeVerifiedIt:
      'Discovered why raw SET_ACTIVITY IPC never populates "Last played" or Registered Games, then identified all 6 RunningGameStore getters dynamically by displayName/method shape without brittle minified hashes.',
  },
  {
    id: 'game-telemetry-specs',
    topic: 'Official Local Game APIs, Logs, SHM & Mod Bridges (Clusters A/B/C/V4)',
    origin: 'Vendor-documented local interfaces & offline log/replay inspection (morluto/rea offline playbooks)',
    urlsOrArtifacts: [
      'Valve GSI (http://127.0.0.1:3713 or 31337/31338) & CheckNetIsolation for Forza UWP',
      'League/Valorant Riot lockfile + https://127.0.0.1/chat/v4/presences',
      'War Thunder http://127.0.0.1:8111 (/indicators, /state, /mission.json only)',
      'iRacing IRSDKMemMapFileName, GW2 MumbleLink, Assetto Corsa acpmf_* SHM',
      'Roblox [BloxstrapRPC], FiveM CitizenFX.log, PoE2 Client.txt, Unity Player.log',
    ],
    howWeVerifiedIt:
      'Validated across 61 packs and 63 V4 dossiers with 126 offline replay cases in scripts/run-replay-matrix.ts.',
  },
  {
    id: 'windows-capture-ocr',
    topic: 'Windows Graphics Capture, WinRT OCR, UIPI & Zero-CPU Stubs',
    origin: 'Microsoft Win32 / WinRT documentation & Windows AppContainer / UIPI security model',
    urlsOrArtifacts: [
      'Windows.Graphics.Capture (windows-capture crate v1.4)',
      'Windows.Media.Ocr (windows crate v0.58)',
      'Win32 #![windows_subsystem = "windows"] + stdin EOF lifecycle',
      'scripts/audit-safety.mjs',
    ],
    howWeVerifiedIt:
      'Built sidecar/presence-vision-sidecar (WGC + 64-bit dHash + HSV + WinRT OCR) and sidecar/presence-stub with zero process-memory reading, DLL hooks, or network deps.',
  },
];

export const DISCORD_CHANGE_PLAYBOOK: ReadonlyArray<DiscordChangePlaybookItem> = [
  {
    id: 'bridge-webpack-break',
    scenario: 'Console Bridge snippet fails or stops updating Registered Games / Activity',
    symptoms: [
      'Discord Console prints "[GPE Bridge] No webpackChunk* found" or "Store resolution failed".',
      'Console says "Linked", but Registered Games does not turn green or card stays blank.',
      'WebSocket fails with 403 Forbidden or CSP error in Discord DevTools.',
    ],
    whyItHappens:
      'Discord refactored its client Webpack loader, renamed FluxDispatcher/RunningGameStore methods, changed origin URL, or tightened CSP.',
    whereToCheck:
      'Open Discord DevTools (Ctrl+Shift+I) -> Console, run Object.getOwnPropertyNames(window).filter(k => k.includes("webpack")), inspect RunningGameStore methods and FluxDispatcher actions.',
    filesToEdit: [
      'src/core/console-snippet-generator.ts (isRgs, isDisp, 6 getter hooks, toEntry, FluxDispatcher actions)',
      'src/core/console-bridge-server.ts (ALLOWED_DISCORD_ORIGINS, DEFAULT_BRIDGE_PORTS)',
      'src/core/console-bridge-driver.ts (buildBridgeGamePayload, buildBridgeActivityPayload)',
    ],
    howToFix:
      'Update the store predicate or getter names in generateConsoleBridgeSnippet(), or add new Discord origin domains to ALLOWED_DISCORD_ORIGINS.',
    verifyCommand: 'pnpm typecheck; pnpm test tests/native/console-bridge.test.ts',
  },
  {
    id: 'rpc-schema-or-limits',
    scenario: 'Discord rejects SET_ACTIVITY or drops buttons, links, timers, or status_display_type',
    symptoms: [
      'Diagnostics / logs show "[RPC_REJECTED] Discord RPC error (...)".',
      'Buttons, details_url, state_url, or animated WebP artwork disappear from live Discord cards.',
    ],
    whyItHappens:
      'Discord updated Rich Presence field validation rules (max string length, allowed activity types, URL rules, button count, or timestamp constraints).',
    whereToCheck:
      'Check Discord Developer Docs Rich Presence changelog and run pnpm run live:smoke (scripts/live-discord-smoke-v4.mjs) or inspect IPC Trace in Settings -> Export Debug Bundle.',
    filesToEdit: [
      'src/discord/payload-sanitizer.ts (sanitizeActivity, VALID_ACTIVITY_TYPES, VALID_STATUS_DISPLAY_TYPES, cleanText, cleanUrl, cleanImage)',
      'src/shared/activity-composer.ts (clampDiscordString, composeActivity)',
      'src/core/priority-arbitrator.ts (applyManualOverrides)',
      'src/shared/types.ts & src/shared/pack-schema.ts',
    ],
    howToFix:
      'Adjust allowed enum values, string caps, or field names in sanitizeActivity() and composeActivity(), then mirror in tests/payload-sanitizer.test.ts.',
    verifyCommand: 'pnpm typecheck; pnpm test tests/payload-sanitizer.test.ts',
  },
  {
    id: 'named-pipe-or-opcodes',
    scenario: 'Discord Desktop is open, but launcher says "Disconnected" / "Discord not running"',
    symptoms: [
      'Titlebar pill stays "Disconnected" while Discord Desktop is running at matching elevation.',
      'HANDSHAKE_TIMEOUT or SOCKET_CLOSED during handshake.',
    ],
    whyItHappens:
      'Discord changed its local IPC named-pipe path, pipe count (>10), handshake payload version (v: 1), or binary frame opcodes; or Discord is running as Administrator (UIPI EACCES).',
    whereToCheck:
      'Run `pnpm run diag:native` in PowerShell to probe discord-ipc-0..9 and inspect UAC elevation parity.',
    filesToEdit: [
      'src/discord/ipc-framing.ts (getDefaultDiscordPipePath, DiscordOpCode, encodeDiscordFrame, decodeDiscordFrames)',
      'src/discord/ipc-client.ts (connect, tryConnectPipe, setActivity)',
      'src/discord/pipe-discovery.ts (discoverDiscordPipes)',
    ],
    howToFix:
      'Confirm non-elevated parity first; if Discord changed pipe path or handshake version, update getDefaultDiscordPipePath() and { v: 1, client_id }.',
    verifyCommand: 'pnpm run diag:native; pnpm test tests/ipc-client.test.ts',
  },
  {
    id: 'catalog-app-ids-icons',
    scenario: 'A game loses its icon, fails with INVALID_CLIENT_ID, or uses an old Discord App ID',
    symptoms: [
      'Game card falls back to 2-letter colored monogram or Discord shows wrong/old title.',
      'api/v10/applications/detectable returns a new ID or schema change.',
    ],
    whyItHappens:
      'Discord rotated an application ID, renamed a detectable game, or changed /detectable or CDN icon URL formatting.',
    whereToCheck:
      'Run `pnpm run diag:native` or inspect `https://discord.com/api/v10/applications/detectable` and `https://discord.com/api/v10/applications/{id}/rpc`.',
    filesToEdit: [
      'src/shared/bundled-icons.ts (DEPRECATED_APP_ID_MIGRATIONS, BUNDLED_APP_ICONS_BY_APP_ID)',
      'src/shared/discord-game-metadata.json & src/shared/starter10-manifest.json',
      'src/games/discord-catalog.ts & src/games/asset-inspector.ts',
      'packs/core/*.pack.json, packs/expansion/*.bundle.json, dossiers/**/*.json',
    ],
    howToFix:
      'Add oldId -> newId to DEPRECATED_APP_ID_MIGRATIONS (LibraryStore auto-repairs saved user libraries on boot!), update pack/dossier IDs, and run compile:dossiers + validate:packs.',
    verifyCommand: 'pnpm run compile:dossiers; pnpm run validate:packs; pnpm test tests/v4/game-integrity-and-fallback.test.ts',
  },
  {
    id: 'stub-detection-exes',
    scenario: 'Local Process Stub fails to trigger Discord "Last played" or Registered Games',
    symptoms: [
      'Stub runs past 02:00 ("History Eligible"), yet Discord Registered Games does not detect it.',
      'A new game patch changed its .exe path, CLI args, or anti-cheat driver.',
    ],
    whyItHappens:
      'Discord updated its detectable executable list/exclusions, now checks PE VERSIONINFO/window behavior, or a game moved its shipping .exe or added anti-cheat.',
    whereToCheck:
      'Run `pnpm run diag:native` to compare live Discord detectable executables & exclusions against starter10-manifest & metadata.',
    filesToEdit: [
      'src/games/executable-resolver.ts (GUARDED_ANTICHEAT_MAP, resolveStubExecutable)',
      'src/shared/starter10-manifest.ts (EXCLUDED_UTILITY_RE, selectStarter10Candidate)',
      'src/shared/discord-game-metadata.json',
      'sidecar/presence-stub/src/main.rs (rebuild with pnpm run build:stub)',
    ],
    howToFix:
      'Update candidate scoring/exclusions or anti-cheat service names, or use Engine B Console Bridge which bypasses OS executable scanning.',
    verifyCommand: 'pnpm test tests/stub/executable-resolver.test.ts tests/stub/e2e-stub-matrix.test.ts',
  },
  {
    id: 'rate-limit-or-game-patch',
    scenario: 'Discord throttles presence updates OR a game patch breaks Cluster A/B/C/D detection',
    symptoms: [
      'Live status updates lag or drop after fast switching.',
      'A specific game stops auto-switching when entering a match (e.g. log wording or HUD layout changed).',
    ],
    whyItHappens:
      'Discord tightened its ~15s SET_ACTIVITY rate limit, or a game patch changed its log lines (Cluster B), local HTTP/UDP schema (Cluster A), or UI coordinates (Cluster D).',
    whereToCheck:
      'Open Live Signal Inspector (Ctrl+Shift+I) to see raw C1-C6 events, or open Vision ROI Studio (Ctrl+3) to test a screenshot.',
    filesToEdit: [
      'src/core/presence-manager.ts (MIN_UPDATE_INTERVAL_MS) & src/core/priority-arbitrator.ts (coalesceMs)',
      'src/detectors/cluster-a/*, cluster-b/log-rule-profiles.ts, cluster-c/*',
      'packs/core/*.pack.json & dossiers/**/*.json (or drop override in %APPDATA%\\game-presence-emulator\\packs)',
    ],
    howToFix:
      'Increase MIN_UPDATE_INTERVAL_MS / coalesceMs if throttled; update regex/ROI rules via ROI Studio Save Override or dossier JSON + compile:dossiers.',
    verifyCommand: 'pnpm run test:replays; pnpm test; pnpm run audit:safety',
  },
];
