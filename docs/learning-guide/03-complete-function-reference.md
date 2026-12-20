# 03 · Complete Module & Function Reference

This reference indexes **every single source file and exported function/class/interface** across the repository, grouped by architectural layer. Internal private helpers inside classes are described alongside their owning class.

---

## 1. Discord Transport Layer (`src/discord/`)

| File | Exported Symbols | Role & How It Works |
|---|---|---|
| `src/discord/ipc-framing.ts` | `DiscordOpCode`, `DiscordIpcMessage`, `getDefaultDiscordPipePath`, `encodeDiscordFrame`, `decodeDiscordFrames` | Builds the 8-byte little-endian binary header (`opcode` + UTF-8 JSON byte length) and parses chunked/concatenated frames back into JSON packets across opcodes `0..4`. |
| `src/discord/pipe-discovery.ts` | `PipeDiscoveryOptions`, `discoverDiscordPipes` | Scans `\\.\pipe\discord-ipc-0..9`, records connectable pipes vs `EACCES` (UIPI elevation mismatch) vs `ENOENT`. |
| `src/discord/ipc-client.ts` | `DiscordIpcOptions`, `HardenedDiscordIpc` | Manages socket lifecycle, `HANDSHAKE` (`{ v: 1, client_id }`), `SET_ACTIVITY` (`{ pid, activity }`), UUID `nonce` promise tracking, 30s keepalive PING/PONG, exponential backoff reconnects, and a 25-entry trace ring buffer. |
| `src/discord/payload-sanitizer.ts` | `sanitizeActivity` | Enforces Discord's exact payload contract: 2-char minimum (right-pads 1-char text), 128-char text cap, 512-char `https://` URLs, 256-char image keys, valid `type` (`0,2,3,5`), valid `status_display_type` (`0,1,2`), and up to 2 buttons (1–32 char labels). |

---

## 2. Shared Contracts, Schemas & Assets (`src/shared/`)

| File | Exported Symbols | Role & How It Works |
|---|---|---|
| `src/shared/ipc-contract.ts` | `BridgeStatusSummary`, `AddCustomGameInput`, `IpcInvokeMap`, `IpcEventMap`, `IpcInvokeChannel`, `IpcEventChannel` | **Single Source of Truth** locking Electron Main, Preload (`window.presenceApi`), and React Renderer to identical request/response and push-event types. |
| `src/shared/types.ts` | `ActivityType`, `StatusDisplayType`, `TimerMode`, `PauseReason`, `AppTheme`, `PresenceButton`, `ActivityPreset`, `SavedGame`, `PortalAsset`, `SmallBadgePreset`, `ImageValidationResult`, `GamePackFile`, `CatalogGame`, `CatalogStatus`, `RawActivityInput`, `SanitizedActivityPayload`, `DiscoveredPipe`, `IpcTraceEntry`, `SessionSnapshot`, `QuietHoursConfig`, `IdleAfkConfig`, `ConflictPauseConfig`, `AppSettings`, `DiagnosticEvent`, `TurnOnOptions`, `ArbitratorSnapshot`, `VisionSidecarStatus`, `UpdateActivityOptions`, `ManualActivityOverrides` | Shared TypeScript domain interfaces used across backend core, IPC bridge, and UI stores. |
| `src/shared/errors.ts` | `IpcErrorCode`, `DiscordIpcError` | Structured IPC error codes (`NO_DISCORD_PIPE`, `PIPE_ACCESS_DENIED`, `HANDSHAKE_TIMEOUT`, etc.) for friendly diagnostics and UI recovery hints. |
| `src/shared/activity-composer.ts` | `ComposeActivityInput`, `ComposedActivityResult`, `RAW_IPV4_RE`, `containsRawIpv4`, `clampDiscordString`, `composeActivity` | Interpolates modifier pills + slot values into clean 128-char activity copy, masks IPv4 addresses (`containsRawIpv4`), and respects `soloRequired` party suppression. |
| `src/shared/bundled-icons.ts` | `BUNDLED_APP_ICONS_BY_APP_ID`, `BUNDLED_GAME_ICONS_BY_ID`, `BUNDLED_PORTAL_ASSETS`, `toStrictHttpsIconUrl`, `DEPRECATED_APP_ID_MIGRATIONS`, `repairDiscordAppId`, `resolveGameIconUrl`, `resolveActivityAssetUrl` | Resolves bundled icons & portal art keys, migrates retired App IDs (`repairDiscordAppId`), and rejects invalid non-HTTPS URLs. |
| `src/shared/discord-game-metadata.ts` | `DiscordExecutableSpec`, `DiscordGameMetadataEntry`, `DISCORD_METADATA_BY_APP_ID`, `DISCORD_METADATA_BY_GAME_ID`, `getDiscordMetadata`, `getExecutableBasename` | Maps canonical Discord App IDs and executable launch specs for games in the catalog. |
| `src/shared/pack-schema.ts` | `SocialValuePillar`, `DetectionCluster`, `StatusDisplayType`, `PriorityLevel`, `isStrictHttpsUrl`, `isValidAssetRef`, `HttpsUrlSchema`, `AssetRefSchema`, `SocialValuePillarSchema`, `DetectionClusterSchema`, `StatusDisplayTypeSchema`, `ModifierSlotSchema`, `ModifierSlot`, `ComposableActivityTemplateSchema`, `ComposableActivityTemplate`, `SessionFlowStepSchema`, `SessionFlowStep`, `VisualRoiRuleSchema`, `VisualRoiRule`, `GameActivityPackSchema`, `GameActivityPack`, `DetectedGameState`, `DetectorPlugin`, `PresenceArbitrationState` | Zod schemas and TypeScript contracts validating all V3 curated/archetype/user activity packs. |
| `src/shared/pack-fallback.ts` | `dossierToActivityPack`, `savedGameToActivityPack` | Synthesizes a valid `GameActivityPack` when viewing a V4 Dossier or raw Catalog/Saved game without a bespoke `.pack.json` file. |
| `src/shared/dossier-schema.ts` | `ChannelIdSchema`, `ChannelId`, `DossierCategorySchema`, `DossierCategory`, `PrestigeThresholdSchema`, `PrestigeThreshold`, `C6_ALLOWED_HOSTS`, `isLoopbackUrl`, `isAllowedC6Url`, `C1OfficialShmAllowlist`, `DossierReplayCaseSchema`, `DossierReplayCase`, `GameDossierSchema`, `GameDossier`, `CompiledCatalogSchema`, `CompiledCatalog` | Validates V4 Dossiers (`C1..C6`, URL allowlists, 5-target SHM allowlist, replay assertions). |
| `src/shared/saved-game-schema.ts` | `PrestigeModeSchema`, `PrestigeMode`, `V4SavedGameOverridesSchema`, `V4SavedGameOverrides`, `SavedGameV4Schema`, `SavedGameV4`, `normalizeSavedGameToV4` | Extends `SavedGame` cleanly with optional `v4` prestige gate / handle preferences. |
| `src/shared/starter10-manifest.ts` | `StarterArchetypeSchema`, `StarterArchetype`, `StarterAntiCheatGuardSchema`, `StarterAntiCheatGuard`, `Starter10EntrySchema`, `Starter10Entry`, `Starter10ManifestSchema`, `STARTER10_MANIFEST`, `STARTER10_BY_PACK_ID`, `RawCandidateExe`, `RankedStarterCandidate`, `sanitizeStarterExePath`, `normalizeDiscordExclusions`, `isStarterCandidateExcluded`, `selectStarter10Candidate` | Starter-10 flagship manifest and safe executable selection logic excluding anti-cheat or launcher-only exes. |
| `src/shared/stub-schema.ts` | `DetectableExecutableSchema`, `DetectableExecutable`, `StubCompatibilityTierSchema`, `StubCompatibilityTier`, `StubConfigSchema`, `StubConfig`, `StubBlockReasonSchema`, `StubBlockReason`, `StubRuntimeStateSchema`, `StubRuntimeState`, `ResolvedStubExecutable` | Schemas for Local Process Stub states, compatibility tiers, and safety block reasons. |
| `src/shared/native-driver-schema.ts` | `HISTORY_ELIGIBLE_MS`, `DEFAULT_SETTLE_GAP_MS`, `DriverModeSchema`, `DriverMode`, `ActiveEngineIdSchema`, `ActiveEngineId`, `AntiCheatGuardSchema`, `AntiCheatGuard`, `NativeBlockReasonSchema`, `NativeBlockReason`, `GameLaunchDescriptorSchema`, `GameLaunchDescriptor`, `RpcActivityFrameSchema`, `RpcActivityFrame`, `DriverStatusSchema`, `DriverStatus`, `LifecycleStatusSchema`, `LifecycleStatus`, `LifecycleSnapshotSchema`, `LifecycleSnapshot` | Schemas shared between the Native Detection Driver and History Lifecycle subsystem. |
| `src/shared/hotkey-validator.ts` | `validateAccelerator` | Validates Electron global hotkey accelerators before attempting OS registration. |

---

## 3. Core Orchestration, Arbitrator, Bridge & Stub Engines (`src/core/`)

| File | Exported Symbols | Role & How It Works |
|---|---|---|
| `src/core/presence-manager.ts` | `NativeBridgeTransport`, `PresenceManagerOptions`, `PresenceManager` | Central state engine: serializes operations via async `opQueue`, routes output to either `HardenedDiscordIpc` pipes or Engine B `NativeBridgeTransport`, runs dynamic `{{time}}`/`{{date}}` timer updates, Quiet Hours, Idle AFK, and Conflict Pause checks. |
| `src/core/activity-builder.ts` | `TimestampComputationInput`, `computeSessionTimestamps`, `buildPresencePayload` | Pure builder computing `elapsed` / `step` / `countdown` / `none` timestamps and assembling the sanitized Rich Presence payload from game, preset, party, and `ManualActivityOverrides`. |
| `src/core/priority-arbitrator.ts` | `PriorityArbitratorOptions`, `PriorityArbitrator` | 7-Level Priority Arbitrator (`manual_lock > native_yield > cluster_a > cluster_b > cluster_c > cluster_d > session_flow`) with Tier-D 2-tick hysteresis, Tier-B 2s burst merge, 90s alt-tab grace TTL, 15s IPC trailing coalescing, `applyManualOverrides`, and Pending Detection offers. |
| `src/core/v3-runtime-coordinator.ts` | `V3CoordinatorOptions`, `buildSavedGameFromPack`, `V3RuntimeCoordinator` | Live V3 orchestration loop: links `ProcessWatcher`, `PackRegistry`, Cluster A–D detectors, `VisionSupervisor`, `SessionFlowEngine`, `PriorityArbitrator`, `StubCoordinator`, and `PresenceManager`. |
| `src/core/process-watcher.ts` | `ObservedProcess`, `ProcessWatcherSnapshot`, `ProcessSnapshotProvider`, `queryWindowsProcessesReadOnly`, `ProcessWatcher` | Polls read-only Windows process list + focused foreground HWND every ~3s (`PowerShell`), ignoring our own PID and active stub PIDs. |
| `src/core/conflict-watcher.ts` | `ProcessLister`, `parseTasklistCsv`, `listWindowsProcesses`, `ConflictWatcher` | Checks `tasklist /FO CSV /NH` cleanly to pause Rich Presence when configured conflicting real games launch. |
| `src/core/privacy-guard.ts` | `isWithinQuietHours`, `shouldTriggerIdleAfk` | Pure evaluators for overnight/daytime Quiet Hours windows (`HH:MM`) and Windows system idle AFK thresholds. |
| `src/core/template-engine.ts` | `TemplateContext`, `formatLocalTime`, `formatLocalDate`, `interpolateTemplate`, `usesDynamicTimeToken` | Safe `{{time}}` and `{{date}}` string interpolator for preset lines. |
| `src/core/session-flow-engine.ts` | `JitterDurationOptions`, `calculateJitteredDurationMs`, `AutoStepResult`, `advanceAutoStepValue`, `advanceStepSlotOverrides`, `FlowStepSnapshot`, `SessionFlowEngine` | Executes State Flow playlists step by step, computing jittered durations and advancing `autoStep` slot counters (fractions like `Run 1/3` / `Boss 2 of 4` and trailing numbers like `Floor 12-1 -> 12-2`). |
| `src/core/scenario-runner.ts` | `ScenarioSelection`, `clampDurationMinutes`, `getNextScenarioStep` | Legacy/helper step cycling & minute clamping utility (`<= 240`). |
| `src/core/pack-registry.ts` | `PackTier`, `ResolvedPack`, `PackRegistryOptions`, `PackRegistry` | Resolves packs across **User (`%APPDATA%`) > Curated (`packs/`) > Archetypes**, matching running executables to the highest-priority pack. |
| `src/core/pack-search-index.ts` | `PackSearchIndex` | Indexes loaded packs cleanly for instant lookup and keyword search. |
| `src/core/pack-palette-matcher.ts` | `CompoundPaletteMatch`, `rankCompoundPaletteQueries` | Scores multi-word palette queries accurately across games and activities. |
| `src/core/user-pack-watcher.ts` | `UserPackWatcherOptions`, `UserPackWatcher` | Watches `%APPDATA%\game-presence-emulator\packs` to hot-reload custom or ROI-calibrated JSON overrides. |
| `src/core/dossier-registry.ts` | `normalizeProcessName`, `DossierRegistry` | Loads compiled V4 Game Dossiers from `src/generated/v4-dossiers.json` and matches them by process name or `packId`. |
| `src/core/console-bridge-server.ts` | `BRIDGE_ID`, `DEFAULT_BRIDGE_PORTS`, `ALLOWED_DISCORD_ORIGINS`, `BridgeGamePayload`, `BridgeWireMessage`, `BridgeConnectionStatus`, `ConsoleBridgeServerOptions`, `ConsoleBridgeServer` | Loopback WebSocket server (`127.0.0.1:23210` / `43210`) enforcing 4-layer handshake checks (`Host`, `Origin`, `gpe-console-bridge-v1`, per-session `token`). |
| `src/core/console-bridge-driver.ts` | `DEFAULT_BRIDGE_VIRTUAL_PID`, `ConsoleBridgeDriverOptions`, `ConsoleBridgeDriver` | Adapts `ConsoleBridgeServer` into `NativeBridgeTransport` so `PresenceManager` sends `setActivity`, `clearActivity`, and `heartbeat` packets directly into Discord Desktop's store. |
| `src/core/console-snippet-generator.ts` | `ConsoleSnippetOptions`, `generateConsoleBridgeSnippet` | Generates the inspectable ES script users paste once into Discord DevTools Console to hook `RunningGameStore` and `FluxDispatcher`. |
| `src/core/stub-coordinator.ts` | `HISTORY_ELIGIBLE_MS`, `StubCoordinatorDeps`, `StubCoordinator` | Coordinates Engine A stub lifecycles on top of `StubSafetyPolicy` + `StubProcessManager`, exposing the `02:00` eligibility timer and resolved `.exe` selection. |
| `src/core/stub-process-manager.ts` | `ActiveStubMetadata`, `StubProcessManagerOptions`, `defaultStubsRootDir`, `StubProcessManager` | Stages `presence-stub.exe` cleanly via hardlink/copy inside `%LOCALAPPDATA%\game-presence-emulator\stubs\` (`assertContainedPath`, `shell: false`, `stdin` EOF + `sweepOrphans`). |
| `src/core/stub-safety-policy.ts` | `StubSafetyVerdict`, `StubSafetyCheckDeps`, `queryWindowsAntiCheatRuntimes`, `StubSafetyPolicy` | Refuses stub spawns if the real game is already running, UAC elevation differs, or kernel anti-cheat drivers/services are active. |
| `src/core/stub-ui-formatters.ts` | `getCompatibilityPillLabel`, `formatEligibilityReadout` | Formats friendly stub compatibility pills and `"Eligible"` / `"01:42 to History"` badges. |
| `src/core/native-detection-driver.ts` | `NativeDetectionDriver`, `PresenceRpcBinder`, `ProcessWatcherGuard`, `NativeLifecycleLogger`, `DriverSelectionResult`, `DriverSelector`, `ActivityLifecycleManagerOptions` | Defines driver interfaces (`NativeDetectionDriver`) and selection contracts across Engine A / Engine B / IPC Fallback. |
| `src/core/activity-lifecycle-manager.ts` | `ActivityLifecycleManager` | Auxiliary lifecycle orchestrator (covered by tests) governing driver selection and settle-gap transitions. |
| `src/core/logger.ts` | `LogLevel`, `StructuredLogEntry`, `LoggerOptions`, `StructuredLogger` | Structured JSONL file/memory logger cleanly capturing diagnostic events. |
| `src/core/debug-bundle.ts` | `DebugBundle`, `BuildDebugBundleInput`, `redactUserPaths`, `buildDebugBundle` | Scrubs Windows usernames/paths (`C:\Users\<redacted>`) and secrets before copying troubleshooting bundles to the clipboard. |

---

## 4. Detection Clusters A–D (`src/detectors/`) & V4 Engines (`src/v4/`)

| File | Exported Symbols | Role & How It Works |
|---|---|---|
| `src/detectors/cluster-a/index.ts` | `ClusterARegistry`, `createClusterADetectors` | Groups official local telemetry detectors. |
| `src/detectors/cluster-a/valve-gsi-detector.ts` | `generateValveGsiConfig`, `installValveGsiConfig`, `ValveGsiDetector` | HTTP server on `127.0.0.1:3713` ingesting CS2 / Dota 2 GSI JSON (map, scores, round phase, hero/level). |
| `src/detectors/cluster-a/lol-live-client-detector.ts` | `LolLiveClientDetector` | Polls League of Legends local client HTTPS endpoint `:2999`. |
| `src/detectors/cluster-a/war-thunder-detector.ts` | `WarThunderDetector` | Polls local HTTP `:8111/state` & `/indicators` while explicitly skipping tactical `map_obj.json`. |
| `src/detectors/cluster-a/udp-telemetry-detector.ts` | `parseForzaDataOutPacket`, `parseOutGaugePacket`, `checkForzaUwpLoopbackHelper`, `UdpTelemetryDetector` | Parses Forza DataOut and BeamNG OutGauge UDP packets and checks UWP AppContainer loopback exemption. |
| `src/detectors/cluster-b/log-tail-engine.ts` | `LogTailCursor`, `LogBurstCoalescerOptions`, `LogTailEngine`, `LogBurstCoalescer` | Non-locking `'r'` tail reader (`64 KB` end-seek) + `2s` burst coalescer handling file rotation cleanly. |
| `src/detectors/cluster-b/log-rule-profiles.ts` | `LogLineRule`, `LogRuleProfile`, `CLUSTER_B_LOG_PROFILES`, `expandWindowsPathVars`, `resolveNewestMatchingFile`, `matchLogLines`, `ClusterBLogTailDetector` | Per-game regex rules and log path globs across Unity, Unreal, PoE, Tarkov, Warframe, and Roblox. |
| `src/detectors/cluster-b/roblox-corestrap-parser.ts` | `parseRobloxLogLine` | Parses `BloxstrapRPC` JSON payloads and place join lines from Roblox logs. |
| `src/detectors/cluster-c/index.ts` | `CLUSTER_C_GAME_IDS`, `ClusterCRegistry`, `createClusterCDetectors` | Registers Mod Bridge, CitizenFX, and Window Title detectors. |
| `src/detectors/cluster-c/mod-bridge-watcher.ts` | `MAX_BRIDGE_FILE_BYTES`, `ModBridgePayloadSchema`, `ModBridgePayload`, `CLUSTER_C_BRIDGE_GAMES`, `ModBridgeWatcherOptions`, `resolveDefaultBridgesDir`, `ModBridgeWatcher` | Watches optional mod JSON status files (64 KB cap) in `%APPDATA%\game-presence-emulator\bridges\`. |
| `src/detectors/cluster-c/cfx-log-detector.ts` | `maskRawIpAddresses`, `CFX_GAME_LOG_PATTERNS`, `CfxLogDetectorOptions`, `CfxLogDetector` | Reads FiveM/RedM logs while stripping server IPv4/IPv6 addresses with `maskRawIpAddresses`. |
| `src/detectors/cluster-c/window-title-detector.ts` | `WINDOW_TITLE_GAME_IDS`, `sanitizeWindowText`, `parseWindowTitle`, `WindowTitleDetector` | Extracts safe status strings (song/world/editor mode) from active Windows titlebars. |
| `src/detectors/cluster-d/vision-supervisor.ts` | `VisionSupervisorOptions`, `computeNormalizedRoiRect`, `VisionSupervisor` | Zero-idle-RAM Cluster D supervisor spawning `presence-vision-sidecar.exe` only when focused. |
| `src/v4/telemetry-types.ts` | `CHANNEL_AUTHORITY_WEIGHTS`, `PrestigePolicy`, `TelemetrySignal`, `FusedFieldProvenance`, `FusedGameState`, `PrestigeVerdict`, `InspectorEventEntry`, `VisionTickEvent`, `ShmSampleEvent` | Core V4 channel weights (`C1` 1.00, `C5` 0.92, `C2` 0.85, `C3` 0.80, `C4` 0.75, `C6` 0.70) and signal types. |
| `src/v4/telemetry-bus.ts` | `TelemetryListener`, `InspectorListener`, `TelemetryBus` | Pub/sub bus tracking per-channel TTLs and a 250-entry inspector history buffer. |
| `src/v4/fusion-orchestrator.ts` | `FusionOrchestratorOptions`, `OrchestratedUpdate`, `FusionOrchestrator` | Weighted field-by-field fusion across `C1..C6` with 3s dwell hysteresis. |
| `src/v4/prestige-gate.ts` | `parseRankOrders`, `PrestigeGate` | Evaluates rank ladders & thresholds under `strict` / `balanced` / `off` policy. |
| `src/v4/prestige-copy-compiler.ts` | `cleanAndClampDiscordField`, `CompileCopyOptions`, `PrestigeCopyCompiler` | Evaluates `{{#if}}` Dossier templates, cleans dangling delimiters, and tracks per-mode start timestamps. |
| `src/v4/vision-supervisor-v2.ts` | `VisionSupervisorV2Options`, `VisionSupervisorV2Status`, `VisionSupervisorV2` | V4 sidecar bridge streaming structured C4 OCR/emblem hits and C1 allowlisted SHM events into `TelemetryBus`. |
| `src/v4/inspector-utils.ts` | `sanitizeInspectorExport` | Scrubs sensitive paths/handles before exporting V4 inspector snapshots. |
| `src/v4/engines/path-resolver.ts` | `EnvPathOverrides`, `resolveSafeGamePath` | Expands `%APPDATA%`, `%LOCALAPPDATA%`, `%STEAM_ROOT%` while rejecting `..` traversal and UNC network paths. |
| `src/v4/engines/c1-multiplexer.ts` | `C1LoopbackMultiplexer` | Attaches V4 C1 adapters (`gsi-http-server`, `riot-lockfile`, `udp-telemetry`, SC2 `:6119`, SHM) per Dossier. |
| `src/v4/engines/c1-adapters/gsi-http-server.ts` | `GsiServerOptions`, `parseValveGsiPayload`, `GsiHttpServer` | Loopback HTTP GSI ingestion adapter for V4. |
| `src/v4/engines/c1-adapters/riot-lockfile.ts` | `RiotLockfileCreds`, `RiotPresencePayload`, `defaultRiotLockfilePath`, `parseLockfileContents`, `readRiotLockfileReadOnly`, `fetchLocalRiotEndpoint`, `decodeValorantPresenceBase64` | Reads Riot Client's local `lockfile` read-only and queries local `:port` HTTPS chat/presence JSON. |
| `src/v4/engines/c1-adapters/udp-telemetry.ts` | `UdpTelemetryListenerOptions`, `parseSimUdpPacket`, `UdpTelemetryListener` | Loopback UDP telemetry ingestion for F1 / Forza / BeamNG. |
| `src/v4/engines/c2-log-fsm.ts` | `MAX_LOG_LINE_LEN`, `LogFsmRule`, `C2LogConfig`, `compileSafeRegex`, `C2LogFsmEngine` | ReDoS-safe regex Finite State Machine reading game log tails. |
| `src/v4/engines/c3-save-watcher.ts` | `MAX_HEADER_BYTES`, `C3SaveWatcherConfig`, `C3SaveWatcherEngine` | Watches save/replay file headers (max `256 KB`) for map/mode/campaign extraction. |
| `src/v4/engines/c4-vision-fsm.ts` | `VisionStateRule`, `C4VisionFsmConfig`, `levenshteinDistance`, `normalizeOcrWithDictionary`, `C4VisionFsmEngine` | Stabilizes noisy WinRT OCR strings via fuzzy dictionary matching and multi-tick quorum. |
| `src/v4/engines/c5-mod-bridge.ts` | `MAX_MOD_BRIDGE_BYTES`, `MOD_BRIDGE_TTL_MS`, `ModBridgePayloadSchema`, `ModBridgePayload`, `defaultModBridgeDir`, `C5ModBridgeEngine` | V4 C5 ingestion for authorized mod status JSON payloads with IPv4 masking. |
| `src/v4/engines/c6-ladder-client.ts` | `C6_MIN_CACHE_TTL_MS`, `C6QuerySpec`, `FetchLike`, `C6LadderClient` | Strict allowlist (`C6_ALLOWED_HOSTS`) HTTPS ladder/rank lookup with ≥5 min caching and backoff. |

---

## 5. Game Catalog, Persistence & Migrations (`src/games/`, `src/storage/`)

| File | Exported Symbols | Role & How It Works |
|---|---|---|
| `src/games/schema.ts` | `ActivityPresetSchema`, `PresenceButtonSchema`, `SavedGameSchema`, `QuietHoursSchema`, `IdleAfkSchema`, `ConflictPauseSchema`, `AppSettingsSchema` | Zod validation schemas for saved games, presets, buttons, and app settings. |
| `src/games/defaults.ts` | `STARTER_GAMES` | Built-in offline starter games shipped cleanly even before catalog sync. |
| `src/games/library-store.ts` | `LibraryStore` | Persists user library, active flow, custom presets, pins, and settings via atomic JSON storage. |
| `src/games/discord-catalog.ts` | `DiscordGameCatalog` | Syncs Discord's detectable application catalog (plus local bundled snapshot) with incremental search & caching. |
| `src/games/regional-aliases.ts` | `normalizeCatalogQuery`, `ExpandedCatalogQuery`, `expandCatalogQuery` | Expands CJK/JP/Romaji game aliases so searching localized names finds canonical Discord entries. |
| `src/games/asset-inspector.ts` | `AssetListResult`, `AssetInspector` | Fetches an application's Developer Portal asset keys (`/oauth2/applications/{id}/assets`) for artwork pickers. |
| `src/games/image-validator.ts` | `validateImageInput` | Validates external `https://` artwork URLs and image dimensions safely. |
| `src/games/small-badges.ts` | `BUILTIN_SMALL_BADGES`, `getSmallBadgePresets` | Ships built-in status small-badge presets (*Verified*, *Live*, *Ranked*, etc.). |
| `src/games/crp-importer.ts` | `parseCrpXml` | Imports legacy CustomRP `.crp` XML game profiles directly into Presence Studio. |
| `src/games/executable-resolver.ts` | `sanitizeExecutableRelativePath`, `tokenizeStubArguments`, `findGuardedAntiCheatServices`, `ResolveStubOptions`, `resolveStubExecutable` | Resolves safe Windows executable paths and tokens for stub selection while spotting guarded anti-cheat drivers. |
| `src/storage/migrations.ts` | `CURRENT_LIBRARY_SCHEMA_VERSION`, `VersionedEnvelope`, `AtomicWriteOptions`, `atomicWriteJson`, `readJsonWithRecovery`, `createLibraryEnvelope`, `readAndMigrateLibrary` | Performs atomic temp-file -> rename writes, `.bak` corruption recovery, and V1->V2 library schema upgrades. |

---

## 6. Electron Main Process & Preload (`electron/`)

| File | Exported Symbols | Role & How It Works |
|---|---|---|
| `electron/main/index.ts` | *(entrypoint)* | Boots single-instance lock, `LibraryStore`, `DiscordGameCatalog`, `PresenceManager`, `V3RuntimeCoordinator`, `ConsoleBridgeServer` + `ConsoleBridgeDriver`, registers all IPC handlers, creates `BrowserWindow`, tray, and hotkeys. |
| `electron/preload.ts` | *(entrypoint)* | Exposes typed `window.presenceApi` inside the sandboxed renderer via `contextBridge` with zero raw Node APIs. |
| `electron/main/window.ts` | `WindowLifecycleOptions`, `clampRectToScreen`, `setMiniMode`, `setWindowAlwaysOnTop`, `getAssetPath`, `getMainWindow`, `minimizeMainWindow`, `toggleMaximizeMainWindow`, `closeMainWindow`, `isMainWindowMaximized`, `createMainWindow`, `showMainWindow`, `sendToRenderer` | Creates dark frameless `BrowserWindow`, clamps saved screen bounds across multi-monitor setups, handles Mini-Mode (`360×210` always-on-top) and CSP headers. |
| `electron/main/ipc-handlers.ts` | `handleIpc`, `IpcHandlerDependencies`, `registerIpcHandlers` | Core IPC handlers (`presence:*`, `games:*`, `catalog:*`, `settings:*`, `system:*`, `window:*`, `.crp` import, Debug Bundle). |
| `electron/main/v3-ipc-handlers.ts` | `V3IpcDependencies`, `registerV3IpcHandlers`, `resolvePacksRoot` | V3 IPC handlers (`packs:*`, `arbitrator:*`, `flow:*`, `vision:*`, `wizards:*`, `games:rescanLocal`). |
| `electron/main/ipc-bridge-handlers.ts` | `BridgeIpcDependencies`, `toBridgeStatusSummary`, `registerBridgeIpcHandlers`, `createPresenceBridgeAdapter` | Engine B Console Bridge IPC (`bridge:getStatus`, `bridge:copySnippet`, `bridge:disconnect`) + forwards bridge state events. |
| `electron/main/ipc-stub-handlers.ts` | `StubIpcDependencies`, `registerStubIpcHandlers` | Engine A Stub IPC (`stub:getState`, `stub:setHistoryEnabled`, `stub:setExecutable`, `stub:clearCache`). |
| `electron/main/ipc-v4-handlers.ts` | `redactDiagnosticText`, `V4IpcDependencies`, `registerV4IpcHandlers` | V4 Inspector & Dossier IPC (`v4:getSnapshot`, `v4:setPrestigeMode`, `v4:exportInspector`) + automatic path redaction. |
| `electron/main/wizards-service.ts` | `installValveGsiConfig`, `checkForzaUwpLoopback`, `checkAdminElevationParity` | Implements 1-click Valve GSI folder picker + writer, `CheckNetIsolation` checker, and UAC elevation comparison. |
| `electron/main/tray.ts` | `TrayDependencies`, `TrayController` | Builds Windows system tray menu (*Show Studio*, *Toggle Presence*, *Clear Presence*, *Quit*). |
| `electron/main/hotkeys.ts` | `HotkeyErrorMap`, `HotkeyManager` | Registers OS-wide `globalShortcut` Toggle & AFK accelerators cleanly without crashing on conflicts. |

---

## 7. Rust Sidecars (`sidecar/`)

### Vision Sidecar (`sidecar/presence-vision-sidecar/src/`)
- `main.rs` / `lib.rs` / `protocol.rs` (`AnchorMode`, `PixelAnchorSpec`, `OcrRegionSpec`, `EmblemTemplateSpec`, `EmblemProbeSpec`, `IncomingCommand`, `OcrHit`, `EmblemHit`, `OutgoingEvent`): NDJSON stdio loop & command contracts.
- `capture.rs` & `wgc_capture.rs` (`CaptureBackend`, `CapturedFrame`, `is_foreground_window_matching`, `capture_single_hwnd_frame`, `encode_png_bytes`, `project_anchor_roi`, `is_target_window_capturable`, `capture_window_or_replay`, `load_png_frame`): Focused HWND verification, WGC single-shot frame capture, and offline PNG frame loader.
- `roi.rs` (`LayoutAnchor`, `NormalizedRect`, `PixelRect`, `project_roi`, `expand_vertical_drift`): Resolution-independent HUD rectangle math across ultrawide and 16:9 displays.
- `hsv_mask.rs` (`rgb_to_hsv`, `hsv_in_range`, `evaluate_pixel_anchor`, `apply_hsv_mask_binarized`): Fast HSV pixel color probes and binarization pre-processing for OCR.
- `pipeline.rs` & `ocr_burst.rs` (`VisualRoiRule`, `PipelineMatch`, `compute_dhash_64`, `parse_hex_dhash`, `hamming_distance`, `should_skip_stage2`, `prepare_ocr_crop`, `match_locale_patterns`, `recognize_winrt_ocr`, `evaluate_frame_rules`, `BurstOcrState`, `reset`, `evaluate_burst_regions`, `evaluate_burst_winrt`, `majority_vote`): Stage-1 dHash gate + Stage-2 WinRT 3-sample burst majority voting.
- `emblem_matcher.rs` (`EmblemSignature`, `extract_emblem_signature`, `cosine_similarity`, `score_signature`, `match_emblem_crop`): 16×16 luma/hue cosine similarity matching for rank/agent/class icons.
- `official_shm.rs` (`is_allowlisted_shm`, `read_allowlisted_shm`, `parse_shm_header`): Strictly allowlisted `FILE_MAP_READ` telemetry reader for iRacing, MumbleLink, and Assetto Corsa Competizione.

### Process Stub (`sidecar/presence-stub/src/main.rs`)
- Minimal Win32 console binary (~107 KB) blocking cleanly on `stdin` EOF at zero CPU so it disappears automatically when Presence Studio closes.

---

## 8. Shipping React UI (`src/renderer/`)

| Feature Area | Key Files & Primary Symbols | Role |
|---|---|---|
| **App & Providers** | `src/renderer/main.tsx`, `app/App.tsx` (`App`), `app/Providers.tsx` (`Providers`), `app/ThemeSmokeTest.tsx` (`ThemeSmokeTest`) | Boots React 19 UI, mounts `presenceBridge`, Global Hotkeys, Command Palette, Onboarding Tour, Settings & Wizards. |
| **Shell & Navigation** | `components/shell/StudioShell.tsx` (`StudioShell`), `Titlebar.tsx` (`Titlebar`), `StatusBarSlot.tsx` (`StatusBarSlot`), `PaneSeparator.tsx` (`PaneSeparator`) | 3-pane desktop layout, Titlebar (`Wizards`, `Learn`, `Tour`, `Settings`, window controls), and resizable panes. |
| **Stores & Bridge** | `store/useShellStore.ts` (`useShellStore`), `usePresenceStore.ts` (`usePresenceStore`), `useThemeStore.ts` (`useThemeStore`), `useCatalogIconStore.ts` (`useCatalogIconStore`), `presenceBridge.ts` (`mountPresenceBridge`), `presenceTypes.ts` | Zustand state stores + bidirectional `window.presenceApi` event listener syncing Main process pushes live into React. |
| **Action Registry** | `actions/actionRegistry.ts` (`STUDIO_ACTIONS`, `ACTION_BY_ID`, `executeAction`, `formatShortcutLabel`, `getActionContext`), `useGlobalHotkeys.ts`, `types.ts` | Shared hotkey + command palette action catalog (`Ctrl+K`, `Ctrl+1..4`, `F1`, `Ctrl+Shift+M`, etc.). |
| **Library Sidebar & Grid** | `features/library/useLibraryCatalog.ts`, `VirtualSidebarList.tsx`, `VirtualCoverGrid.tsx`, `LibraryToolbar.tsx`, `GameCoverCard.tsx`, `GameContextMenu.tsx`, `gameActions.ts` (`openGameInStage`, `togglePinGame`), `resolveActivePack.ts`, `types.ts` | `@tanstack/react-virtual` list/grid over 19k+ games, colored Cluster dots (`A/B/C/D`), filter chips, Add Game, Scan Local Games. |
| **Stage Composer** | `features/composer/StageComposer.tsx`, `StageHeader.tsx`, `ActivityCard.tsx`, `ModifierPillGroup.tsx`, `SlotAndPartyControls.tsx`, `AdvancedPresenceDrawer.tsx`, `HttpsUrlField.tsx` (`validateOptionalHttpsUrl`), `useComposerDraftStore.ts` (`buildComposedDraft`) | Activity selection, Pillar tabs, Modifier Pills, Solo-Lock, Raw IPv4 guard, Advanced RPC (`status_display_type`, links, buttons, timers), and Bridge/Stub bar (`StubHistoryControls`). |
| **Live Discord Preview** | `features/preview/DiscordLivePreview.tsx`, `DiscordMemberRow.tsx`, `DiscordProfileCard.tsx`, `ElapsedTimer.tsx` (`formatDurationHms`) | Real-time simulated Discord Profile Card & Member List across Dark/Ash/Onyx themes (explicitly noting friend-visible buttons). |
| **State Flow Timeline** | `features/flow/FlowTimeline.tsx`, `FlowStepNode.tsx`, `FlowStepEditorPopover.tsx`, `FlowConnector.tsx`, `flowTypes.ts` (`useFlowStore`, `addStepFromComposer`, `computeJitteredDurationMs`) | Horizontal drag-reorder storyboard, step duration, `±20%` jitter toggle, Loop, and `autoStep` counter rules. |
| **HUD & V4 Inspector** | `features/hud/DetectionControlBar.tsx`, `ArbitratorStatusPill.tsx`, `VisionSidecarPill.tsx`; `components/live-signal-inspector.tsx` (`LiveSignalInspector`) | Bottom Arbitrator HUD (7-layer popover, Lock/Yield toggles, Vision Sidecar status) and V4 `C1..C6` Signal & Prestige Gate drawer. |
| **Vision ROI Studio** | `features/vision/RoiCalibrationStudio.tsx`, `RoiCanvasEditor.tsx`, `RoiInspectorPanel.tsx`, `roiMath.ts`; `components/calibration-studio-v2.tsx` (`CalibrationStudioV2`) | Interactive 16:9 drag/resize ROI box editor, WGC grab / PNG test, regex validator, and `%APPDATA%` user-pack saver. |
| **Command Palette** | `features/command/CommandPalette.tsx`, `CommandResultRow.tsx`, `HighlightText.tsx`, `searchIndex.ts` (`parsePaletteScope`, `queryCommandPalette`, `filterGamesWithIndex`) | Sub-20ms instant search supporting `>`, `@`, and `/` prefixes. |
| **Wizards, Settings, Mini** | `features/wizards/SetupHealthWizard.tsx`, `ElevationHealthStep.tsx`, `ValveGsiWizardStep.tsx`, `ForzaLoopbackWizardStep.tsx`; `SettingsDialog.tsx`; `CompanionMiniWindow.tsx`, `MiniQuickPresetMenu.tsx`; `features/workbench/DsWorkbench.tsx` | Health & telemetry setup wizards, full Preferences modal, `#/mini` compact window components, and UI token workbench. |
| **Learning & Onboarding** | `features/onboarding/OnboardingTour.tsx`, `tourSteps.ts`; standalone manual in `docs/learning-guide/` | Interactive Guided Spotlight Tour (`F1`) with step prerequisites + single offline Markdown & HTML Learning Handbook (`docs/learning-guide/presence-studio-interactive-guide.html`). |

> **Legacy UI Note:** `electron/renderer/` (`app.ts`, `components/*.ts`, `state/store.ts`) contains an earlier vanilla-DOM UI built optionally by `scripts/build-renderer.mjs`, while the shipping Electron application uses `src/renderer/` via `electron.vite.config.ts`.

---

## 9. Build, Diagnostic & Verification Scripts (`scripts/`)

| Script | Command | Purpose |
|---|---|---|
| `scripts/audit-safety.mjs` | `pnpm run audit:safety` | Static security scanner enforcing zero memory hacks, zero token probes, zero unsafe shell/DOM APIs across `src/`, `electron/`, `sidecar/`. |
| `scripts/validate-packs.mjs` | `pnpm run validate:packs` | Validates every pack under `packs/` against `GameActivityPackSchema` + asset/safety rules. |
| `scripts/compile-dossiers.ts` | `pnpm run compile:dossiers` | Compiles `dossiers/*.json` via `GameDossierSchema` into `src/generated/v4-dossiers.json`. |
| `scripts/run-replay-matrix.ts` | `pnpm run test:replays` | Replays all 126 recorded multi-channel telemetry scenarios across 63 Game Dossiers (`C1..C6` + `FusionOrchestrator` + `PrestigeGate` + `PrestigeCopyCompiler`). |
| `scripts/diagnose-native-detection.mjs` | `pnpm run diag:native` | Probes Discord pipe availability, AppData/LocalAppData integrity, running processes, and Starter-10 candidate health. |
| `scripts/live-discord-smoke-v4.mjs` | `node scripts/live-discord-smoke-v4.mjs` | Sends a real end-to-end Rich Presence handshake + `SET_ACTIVITY` packet to running Discord Desktop for live verification. |
| `scripts/live-stub-verification.mjs` | `node scripts/live-stub-verification.mjs` | Tests real Local Process Stub spawn, safety guardrails, and teardown behavior. |
| `scripts/copy-assets.js` / `generate-icons.mjs` / `sign-release.mjs` / `upgrade-pack-templates.ts` / `build-renderer.mjs` | Build / release helpers | Asset staging into `dist/assets/`, icon generation, release checks (`release:verify:v4`), and legacy DOM bundle script. |
