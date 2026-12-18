export interface FunctionDocEntry {
  filePath: string;
  layer:
    | 'Discord Transport'
    | 'Core & Orchestration'
    | 'Detectors (A/B/C/D)'
    | 'V4 Deep Intelligence'
    | 'Games, Stub & Storage'
    | 'Electron Main & Preload'
    | 'React Studio UI'
    | 'Rust Sidecars & Scripts';
  plainPurpose: string;
  functions: string[];
}

export const FUNCTION_ENCYCLOPEDIA: ReadonlyArray<FunctionDocEntry> = [
  {
    filePath: 'src/discord/ipc-framing.ts',
    layer: 'Discord Transport',
    plainPurpose: 'Builds and parses Discord’s 8-byte binary named-pipe packet headers (opcode + length + JSON).',
    functions: ['DiscordOpCode (HANDSHAKE=0..PONG=4)', 'getDefaultDiscordPipePath()', 'encodeDiscordFrame()', 'decodeDiscordFrames()'],
  },
  {
    filePath: 'src/discord/pipe-discovery.ts',
    layer: 'Discord Transport',
    plainPurpose: 'Non-destructively probes discord-ipc-0..9 in parallel to list active Discord Desktop clients and detect UIPI admin blocks.',
    functions: ['discoverDiscordPipes()', 'probeSinglePipe()'],
  },
  {
    filePath: 'src/discord/ipc-client.ts',
    layer: 'Discord Transport',
    plainPurpose: 'Manages the live Discord named-pipe connection, handshake, UUID nonce request tracking, 30s PING/PONG keepalive, and 25-frame trace ring buffer.',
    functions: ['HardenedDiscordIpc.connect()', 'setActivity()', 'disconnect()', 'getTrace()', 'attachListeners()', 'startKeepalive()'],
  },
  {
    filePath: 'src/discord/payload-sanitizer.ts',
    layer: 'Discord Transport',
    plainPurpose: 'Enforces Discord’s exact RPC schema limits (128-char text, 2-char min padding, max 2 buttons, valid URLs & image refs).',
    functions: ['sanitizeActivity()', 'cleanText()', 'cleanUrl()', 'cleanImage()'],
  },
  {
    filePath: 'src/core/presence-manager.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Serializes session start/update/stop, enforces the 15.5s IPC rate-limit coalescer, runs Quiet Hours/AFK/Conflict checks, and switches between Pipe IPC and Engine B Bridge.',
    functions: ['PresenceManager.turnOn()', 'updateActivity()', 'turnOff()', 'toggleAfk()', 'resume()', 'evaluateAutomation()', 'scheduleCoalescedPush()', 'pushNow()'],
  },
  {
    filePath: 'src/core/priority-arbitrator.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Implements the 7-Level Priority Arbitrator, 90s alt-tab grace TTL, 2s Tier-B burst merge, 2-tick Tier-D hysteresis, and Manual Lock suggestion flow.',
    functions: ['PriorityArbitrator.attachGame()', 'setManualLock()', 'setManualActivity()', 'applyManualOverrides()', 'setYieldToNative()', 'submitDetection()', 'applyPendingSuggestion()', 'handleFocusChange()'],
  },
  {
    filePath: 'src/core/process-watcher.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Polls visible Windows processes & foreground HWND read-only every 3s without opening process memory, plus checks Discord pipe elevation parity.',
    functions: ['queryWindowsProcessesReadOnly()', 'ProcessWatcher.pollOnce()', 'setIgnoredPid()', 'start()', 'stop()'],
  },
  {
    filePath: 'src/core/v3-runtime-coordinator.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Master runtime loop wiring ProcessWatcher, PackRegistry, Cluster A/B/C/D, VisionSupervisor, StubCoordinator, Arbitrator, and PresenceManager.',
    functions: ['V3RuntimeCoordinator.start()', 'handleProcessSnapshot()', 'pollPackDetectors()', 'resolvePackOrFallback()', 'handleArbitratorPublish()', 'handleArbitratorClear()', 'ensureSavedGame()'],
  },
  {
    filePath: 'src/core/activity-composer.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Renders {{slot}} templates into Discord payloads, clamps strings, detects raw IPv4 leaks, and computes Solo-Locked party rules.',
    functions: ['composeActivity()', 'clampDiscordString()', 'containsRawIpv4()'],
  },
  {
    filePath: 'src/core/activity-builder.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Computes elapsed/offset/countdown/progress Unix timestamps and applies {time}/{date}/{region}/{rank} tokens before sanitizing.',
    functions: ['computeSessionTimestamps()', 'buildPresencePayload()'],
  },
  {
    filePath: 'src/core/console-bridge-server.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Hardened localhost WebSocket server (127.0.0.1:23210 / 43210) verifying Origin, Host, loopback IP, and timing-safe 24-byte token.',
    functions: ['ConsoleBridgeServer.start()', 'handleUpgrade()', 'publishState()', 'clearState()', 'stop()'],
  },
  {
    filePath: 'src/core/console-bridge-driver.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Translates Rich Presence frames and game descriptors into Engine B Bridge messages (converting Unix seconds to milliseconds).',
    functions: ['ConsoleBridgeDriver.start()', 'updateRpc()', 'stop()', 'buildBridgeGamePayload()', 'buildBridgeActivityPayload()'],
  },
  {
    filePath: 'src/core/console-snippet-generator.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Generates the self-contained Discord DevTools console script that finds RunningGameStore & FluxDispatcher via webpackChunk* and patches all 6 getters.',
    functions: ['generateConsoleBridgeSnippet()', 'window.__gpeBridgeStop()'],
  },
  {
    filePath: 'src/core/stub-coordinator.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Coordinates opt-in History Sync Stubs: checks compatibility tiers, runs StubSafetyPolicy, tracks the 120s "Last played" timer, and yields immediately to real games.',
    functions: ['StubCoordinator.inspectForApp()', 'startForManualSession()', 'stopConcurrent()', 'yieldToRealGame()', 'refreshPipeCount()', 'clearCache()'],
  },
  {
    filePath: 'src/core/stub-process-manager.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Stages presence-stub.exe inside %LOCALAPPDATA%\\game-presence-emulator\\stubs\\ via NTFS hardlink/copy with path containment, AV retries, and orphan sweeping.',
    functions: ['StubProcessManager.assertContainedPath()', 'stageExecutable()', 'start()', 'stop()', 'sweepOrphanedStub()', 'clearStubCache()'],
  },
  {
    filePath: 'src/core/stub-safety-policy.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Prevents stub execution if the real game runs, elevation mismatches, or Vanguard/ACE/FACEIT/BattlEye/EAC anti-cheat is active.',
    functions: ['StubSafetyPolicy.evaluate()', 'queryWindowsAntiCheatRuntimes()'],
  },
  {
    filePath: 'src/core/pack-registry.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Loads, validates, and indexes Archetype, Curated, Expansion Bundle, and User Override packs with strict User > Curated > Archetype priority.',
    functions: ['PackRegistry.reloadFromDisk()', 'loadCategoryBundle()', 'resolveByGameId()', 'resolveByExecutable()'],
  },
  {
    filePath: 'src/core/session-flow-engine.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Computes jittered durations and auto-increments numeric/fraction slot tokens (like Floor 12-1 -> 12-2) for Session Flows.',
    functions: ['calculateJitteredDurationMs()', 'advanceAutoStepValue()', 'SessionFlowEngine'],
  },
  {
    filePath: 'src/core/privacy-guard.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Evaluates Quiet Hours (including midnight wrap-around) and Windows Idle AFK thresholds.',
    functions: ['isWithinQuietHours()', 'shouldTriggerIdleAfk()'],
  },
  {
    filePath: 'src/core/debug-bundle.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Builds a redacted JSON diagnostic report stripping Windows/POSIX usernames and personal templateVars before clipboard export.',
    functions: ['redactUserPaths()', 'buildDebugBundle()'],
  },
  {
    filePath: 'src/core/logger.ts',
    layer: 'Core & Orchestration',
    plainPurpose: 'Writes structured JSONL logs to %APPDATA%/logs/app.log with size rotation to app.prev.log and a live in-memory ring buffer.',
    functions: ['StructuredLogger.log()', 'info()', 'warn()', 'error()', 'getEntries()'],
  },
  {
    filePath: 'src/detectors/cluster-a/',
    layer: 'Detectors (A/B/C/D)',
    plainPurpose: 'Local API detectors for Valve GSI (CS2/Dota 2), LoL Live Client (:2999), War Thunder (:8111), and Forza/BeamNG UDP telemetry.',
    functions: ['createClusterADetectors()', 'ValveGsiDetector', 'LolLiveClientDetector', 'WarThunderDetector', 'UdpTelemetryDetector'],
  },
  {
    filePath: 'src/detectors/cluster-b/',
    layer: 'Detectors (A/B/C/D)',
    plainPurpose: 'Non-locking read-only log tailer (64 KB from EOF, rotation-safe) across 12 games plus BloxstrapRPC Roblox log parsing.',
    functions: ['LogTailEngine.readNewLines()', 'LogBurstCoalescer', 'ClusterBLogTailDetector.poll()', 'parseRobloxLogLine()'],
  },
  {
    filePath: 'src/detectors/cluster-c/',
    layer: 'Detectors (A/B/C/D)',
    plainPurpose: 'Mod bridge JSON watcher (max 64 KB), FiveM/RedM CitizenFX log parser (masks raw IPs), and game window-title regex detector.',
    functions: ['createClusterCDetectors()', 'ModBridgeWatcher.poll()', 'CfxLogDetector.poll()', 'WindowTitleDetector.poll()', 'maskRawIpAddresses()'],
  },
  {
    filePath: 'src/detectors/cluster-d/vision-supervisor.ts',
    layer: 'Detectors (A/B/C/D)',
    plainPurpose: 'Supervises optional presence-vision-sidecar.exe only while Cluster D games are focused; grabs calibration frames and saves ROI overrides.',
    functions: ['VisionSupervisor.attachClusterDGame()', 'setForegroundFocus()', 'grabFrame()', 'saveRoiRuleOverride()', 'computeNormalizedRoiRect()'],
  },
  {
    filePath: 'src/v4/telemetry-bus.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'TTL-expiring telemetry bus collecting C1-C6 channel signals and recording up to 250 inspector events.',
    functions: ['TelemetryBus.publish()', 'getActiveSignals()', 'recordEvent()', 'subscribeInspector()'],
  },
  {
    filePath: 'src/v4/fusion-orchestrator.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Merges C1-C6 fields by channel authority weight (1.00..0.70), applies 3s dwell hysteresis & 4s throttle, and runs PrestigeGate.',
    functions: ['FusionOrchestrator.evaluate()', 'setPrestigePolicy()', 'clearSession()'],
  },
  {
    filePath: 'src/v4/prestige-gate.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Filters low-rank/non-prestige clutter across 13 ranked ladders and numeric metrics unless policy is "off" or threshold passes.',
    functions: ['parseRankOrders()', 'PrestigeGate.evaluate()'],
  },
  {
    filePath: 'src/v4/prestige-copy-compiler.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Evaluates conditional Mustache templates ({{#if prestige}}), strips HTML/control chars, enforces 2-128 char bounds, and honors soloLocked.',
    functions: ['cleanAndClampDiscordField()', 'PrestigeCopyCompiler.compile()'],
  },
  {
    filePath: 'src/v4/engines/c1-multiplexer.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Runs V4 C1 adapters: loopback Valve GSI HTTP, Sim UDP, Riot lockfile/presences, SC2 local HTTP, and official SHM samples.',
    functions: ['C1LoopbackMultiplexer.attachDossier()', 'GsiHttpServer', 'UdpTelemetryListener', 'readRiotLockfileReadOnly()'],
  },
  {
    filePath: 'src/v4/engines/c2-log-fsm.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'ReDoS-guarded deterministic log-tail finite state machine (`fromStates -> toState`) for V4 dossiers.',
    functions: ['compileSafeRegex()', 'C2LogFsmEngine'],
  },
  {
    filePath: 'src/v4/engines/c3-save-watcher.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Watches newest save/replay headers (max 256 KB) via fs.watch + fallback poll for filename, JSON, XML, or regex metadata.',
    functions: ['C3SaveWatcherEngine'],
  },
  {
    filePath: 'src/v4/engines/c4-vision-fsm.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Fuzzy Levenshtein dictionary OCR matcher + consecutive-tick anchor/emblem confirmation for V4 C4 vision ticks.',
    functions: ['levenshteinDistance()', 'normalizeOcrWithDictionary()', 'C4VisionFsmEngine'],
  },
  {
    filePath: 'src/v4/engines/c5-mod-bridge.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Watches per-pack *.status.json bridge files (max 64 KB, 30s freshness TTL) and redacts IPv4 strings.',
    functions: ['C5ModBridgeEngine', 'defaultModBridgeDir()'],
  },
  {
    filePath: 'src/v4/engines/c6-ladder-client.ts',
    layer: 'V4 Deep Intelligence',
    plainPurpose: 'Polls strictly allowlisted public HTTPS ladder APIs (e.g., Enka, Raider.IO, OpenDota, FACEIT) with 5-min caching and 429 backoff.',
    functions: ['C6LadderClient'],
  },
  {
    filePath: 'src/games/discord-catalog.ts',
    layer: 'Games, Stub & Storage',
    plainPurpose: 'Fetches and caches Discord’s 19k+ detectable games, searches with multi-language regional aliases, and resolves icons via /applications/{id}/rpc.',
    functions: ['DiscordGameCatalog.init()', 'refresh()', 'search()', 'findBestMatch()', 'resolveAppIcon()'],
  },
  {
    filePath: 'src/games/executable-resolver.ts',
    layer: 'Games, Stub & Storage',
    plainPurpose: 'Classifies games into Stub Compatibility Tiers (1..5), tokenizes CLI args, and maps anti-cheat services (Vanguard, SGuard64, FACEIT, BEService, EAC).',
    functions: ['resolveStubExecutable()', 'sanitizeExecutableRelativePath()', 'findGuardedAntiCheatServices()'],
  },
  {
    filePath: 'src/games/library-store.ts',
    layer: 'Games, Stub & Storage',
    plainPurpose: 'Persists saved games and settings to library.json / settings.json, repairs deprecated App IDs, and imports/exports packs.',
    functions: ['LibraryStore.getGames()', 'updateSettings()', 'resolveFromCatalog()', 'addFromCatalog()', 'exportGamePack()', 'importGamePack()'],
  },
  {
    filePath: 'src/storage/migrations.ts',
    layer: 'Games, Stub & Storage',
    plainPurpose: 'Performs atomic temp-file writes, .bak backups, V1->V2 library envelope migration, and corrupt file preservation.',
    functions: ['atomicWriteJson()', 'readJsonWithRecovery()', 'readAndMigrateLibrary()'],
  },
  {
    filePath: 'electron/main/index.ts',
    layer: 'Electron Main & Preload',
    plainPurpose: 'Electron entry point: acquires single-instance lock, boots all registries/coordinators/servers, sweeps orphan stubs, and runs automation timers.',
    functions: ['app.whenReady()', 'notifyGamesUpdated()', 'app.on("before-quit")'],
  },
  {
    filePath: 'electron/main/window.ts',
    layer: 'Electron Main & Preload',
    plainPurpose: 'Creates the sandboxed frameless BrowserWindow (contextIsolation, sandbox, webSecurity) and manages 360x210 Companion Mini-Mode.',
    functions: ['createMainWindow()', 'setMiniMode()', 'setWindowAlwaysOnTop()', 'sendToRenderer()'],
  },
  {
    filePath: 'electron/preload.ts',
    layer: 'Electron Main & Preload',
    plainPurpose: 'Exposes the strictly typed window.presenceApi bridge over contextBridge locked to src/shared/ipc-contract.ts.',
    functions: ['invokeIpc()', 'onIpcEvent()', 'contextBridge.exposeInMainWorld("presenceApi")'],
  },
  {
    filePath: 'src/renderer/app/App.tsx',
    layer: 'React Studio UI',
    plainPurpose: 'Root React router switching between main StudioShell, CompanionMiniWindow (#/mini), and Dev Workbench, hosting global overlays.',
    functions: ['App()', 'useHashRoute()'],
  },
  {
    filePath: 'src/renderer/features/learning/',
    layer: 'React Studio UI',
    plainPurpose: 'Built-in Learning Center (Guide, Under the Hood, Function Encyclopedia, Discord Maintenance) and interactive Guided Onboarding Tour.',
    functions: ['LearningCenter()', 'ArchitectureDeepDive()', 'FunctionEncyclopedia()', 'MaintenancePlaybook()', 'OnboardingTour()'],
  },
  {
    filePath: 'sidecar/presence-stub/src/main.rs',
    layer: 'Rust Sidecars & Scripts',
    plainPurpose: 'Minimal 107 KB Win32 GUI-subsystem binary blocking at 0% CPU on stdin EOF so Electron crashes never leave orphan stub processes.',
    functions: ['wait_for_parent_pipe()', 'main()'],
  },
  {
    filePath: 'sidecar/presence-vision-sidecar/src/main.rs',
    layer: 'Rust Sidecars & Scripts',
    plainPurpose: 'Passive WGC + dHash + HSV + WinRT OCR + 16x16 emblem matcher + allowlisted SHM sidecar speaking NDJSON over stdin/stdout.',
    functions: ['eval_v2_frame()', 'capture_single_hwnd_frame()', 'evaluate_pixel_anchor()', 'evaluate_burst_winrt()', 'match_emblem_crop()', 'read_allowlisted_shm()'],
  },
  {
    filePath: 'scripts/audit-safety.mjs',
    layer: 'Rust Sidecars & Scripts',
    plainPurpose: 'Static security scanner banning memory reading, hooks, unsafe shells, eval, innerHTML XSS, raw 0.0.0.0 binds, and Discord token/Quest APIs.',
    functions: ['runSafetyAudit()', 'checkOfficialShmFile()'],
  },
];
