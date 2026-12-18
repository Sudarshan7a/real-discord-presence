export {
  DISCORD_CHANGE_PLAYBOOK,
  KNOWLEDGE_SOURCES,
  type DiscordChangePlaybookItem,
  type KnowledgeSourceItem,
} from './learningMaintenanceData';

export interface ClusterDotGuideItem {
  id: 'A' | 'B' | 'C' | 'D' | 'manual';
  name: string;
  dotColorLabel: string;
  dotCssClass: string;
  cardPill: string;
  plainSummary: string;
  howItDetects: string;
  requirements: string[];
  exampleGames: string[];
}

export interface FeatureGuideCard {
  id: string;
  title: string;
  badge: string;
  plainSummary: string;
  howItWorks: string;
  stepsToUse: string[];
  targetAction?: 'stage' | 'flows' | 'roi-studio' | 'inspector' | 'settings' | 'wizard-gsi' | 'tour';
  targetActionLabel?: string;
}

export interface BridgeVsStubRow {
  aspect: string;
  ipcOnly: string;
  processStub: string;
  consoleBridge: string;
}

export interface ArchitectureStage {
  step: number;
  id: string;
  title: string;
  files: string;
  plainExplanation: string;
  technicalDetail: string;
}

export interface ShortcutRow {
  keys: string;
  action: string;
  where: string;
}

export const CLUSTER_DOT_LEGEND: ReadonlyArray<ClusterDotGuideItem> = [
  {
    id: 'A',
    name: 'Cluster A · Official Local API',
    dotColorLabel: 'Green Dot',
    dotCssClass: 'bg-cluster-a',
    cardPill: 'API',
    plainSummary:
      'Highest automatic accuracy (confidence 1.00). Reads official localhost telemetry that the game itself broadcasts on 127.0.0.1.',
    howItDetects:
      'Listens to Valve GSI HTTP POST (:3713), polls Riot League Live Client HTTPS (:2999), polls War Thunder local HTTP (:8111, excluding map_obj.json), or listens for Forza/BeamNG UDP telemetry (:8001 / :4444).',
    requirements: [
      'Game must be running on the same Windows PC.',
      'CS2/Dota 2: run the 1-Click Valve GSI Setup Wizard once.',
      'Forza MS Store/UWP: run the CheckNetIsolation loopback command in the Wizard.',
    ],
    exampleGames: ['Counter-Strike 2', 'Dota 2', 'League of Legends', 'War Thunder', 'Forza Horizon 6', 'BeamNG.drive'],
  },
  {
    id: 'B',
    name: 'Cluster B · Read-Only Log Tail',
    dotColorLabel: 'Blue-Indigo Dot',
    dotCssClass: 'bg-cluster-b',
    cardPill: 'LOG',
    plainSummary:
      'Watches the game’s own plain-text log file in non-locking read-only mode and reacts to new lines within ~2 seconds.',
    howItDetects:
      'LogTailEngine opens the newest log file with read-only ("r"), starts up to 64 KB from the end, merges rapid bursts over 2,000 ms, and matches regex rules (plus BloxstrapRPC JSON for Roblox).',
    requirements: [
      'Game must write its normal Player.log / Client.txt / EE.log / Roblox logs on disk.',
      'Never locks the file so the game can write and rotate logs safely.',
    ],
    exampleGames: ['Roblox', 'Path of Exile 2', 'Escape from Tarkov', 'Warframe', 'Lethal Company', 'Phasmophobia'],
  },
  {
    id: 'C',
    name: 'Cluster C · Window Title & Mod Bridge',
    dotColorLabel: 'Yellow-Amber Dot',
    dotCssClass: 'bg-cluster-c',
    cardPill: 'MOD',
    plainSummary:
      'Reads the game window titlebar, authorized JSON mod status files, or CitizenFX logs — masking raw server IPs before publishing.',
    howItDetects:
      'Polls in order: ModBridgeWatcher (%APPDATA%\\game-presence-emulator\\bridges\\*.json, max 64 KB), CfxLogDetector (FiveM/RedM, strips IPv4/IPv6), and WindowTitleDetector.',
    requirements: [
      'Window title mode works automatically while the game window exists.',
      'Mod bridge mode works when an optional mod writes a tiny JSON file into bridges/.',
    ],
    exampleGames: ['Minecraft', 'GTA V (FiveM)', 'World of Warcraft', 'Stardew Valley', 'Cyberpunk 2077', 'Rocket League'],
  },
  {
    id: 'D',
    name: 'Cluster D · Passive Vision OCR & Emblems',
    dotColorLabel: 'Cyan Dot',
    dotCssClass: 'bg-cluster-d',
    cardPill: 'OCR',
    plainSummary:
      'For games with no local API or log details: captures focused frames using official Windows Graphics Capture and reads HUD text/emblems.',
    howItDetects:
      'Only spawns presence-vision-sidecar.exe when a Cluster D game is running AND focused (0 MB idle RAM). Uses 64-bit dHash pre-filter, HSV color anchors, WinRT OCR, and 2-tick Arbitrator hysteresis.',
    requirements: [
      'Run the game in Borderless Windowed mode (not exclusive fullscreen).',
      'Optional sidecar binary present; customize HUD boxes anytime in Vision ROI Studio (Ctrl+3).',
    ],
    exampleGames: ['VALORANT', 'Genshin Impact', 'Wuthering Waves', 'Zenless Zone Zero', 'Honkai: Star Rail', 'Fortnite'],
  },
  {
    id: 'manual',
    name: 'Manual Flow & 25k Discord Catalog',
    dotColorLabel: 'No Dot (Sidebar) / Gray Dot (Header)',
    dotCssClass: 'bg-muted-foreground',
    cardPill: 'MANUAL',
    plainSummary:
      'Games without automatic telemetry detectors. You control every line directly in Stage Composer or automate transitions with Flow Timeline.',
    howItDetects:
      'Uses curated E_MANUAL_FLOW packs, 12 Universal Genre Archetypes, your Custom App ID profiles, or any of the 19,000–25,000+ games synced from Discord’s catalog.',
    requirements: [
      'Discord Desktop must be open on Windows (not browser-only).',
      'Discord Activity Privacy ("Share your detected activity") ON and status not Invisible.',
    ],
    exampleGames: ['Any Discord Catalog title', 'Custom Developer Portal apps', 'Solo / Story single-player presets'],
  },
];

export const FEATURE_GUIDE_CARDS: ReadonlyArray<FeatureGuideCard> = [
  {
    id: 'stage-composer',
    title: 'Stage Composer, Pillars, Modifiers & Solo-Lock',
    badge: 'Core UI',
    plainSummary:
      'Pick a preset card (Endgame, Story, Farming, Co-op, Chill), customize pill modifiers, and click Apply Presence.',
    howItWorks:
      'Templates interpolate {{slot}} tokens into Details and State, enforce Discord’s 128-character limit, warn if you type a raw IPv4 address, and lock Party Size to 1/1 whenever a Solo-Required modifier (like Fearless V) is selected.',
    stepsToUse: [
      'Select any game from the left sidebar or press Ctrl+K.',
      'Filter activities by category tab, pick an Activity Card, and toggle Modifier Pills.',
      'Watch the right-side Discord Preview update live, then click Apply Presence (Ctrl+Enter).',
    ],
    targetAction: 'stage',
    targetActionLabel: 'Open Stage',
  },
  {
    id: 'advanced-rpc',
    title: 'Advanced RPC, Links & Timers',
    badge: 'Stage Drawer',
    plainSummary:
      'Expand "Advanced RPC, Links & Timers" below Party Size to unlock modern Discord Rich Presence fields.',
    howItWorks:
      'Sets status_display_type (0=Game Name, 1=State, 2=Details in friends’ member list), strict https:// clickable links on Details/State/Artwork, animated WebP/AVIF/GIF artwork overrides, up to 2 Custom Buttons (note: Discord hides clickable buttons from your own preview — friends see them!), and Session/Activity/Countdown timers.',
    stepsToUse: [
      'Click "Advanced RPC, Links & Timers" inside Stage Composer.',
      'Choose what appears next to "Playing" (0, 1, or 2), add https:// URLs or up to 2 buttons.',
      'Pick Session, Activity, or Countdown timer, then click Apply Presence (Ctrl+Enter).',
    ],
    targetAction: 'stage',
    targetActionLabel: 'Try in Stage',
  },
  {
    id: 'flow-timeline',
    title: 'State Flow Timeline (Auto-Step & Jitter ±20%)',
    badge: 'Automation',
    plainSummary:
      'Build a multi-step session playlist (e.g. Queue -> In Match -> Victory) that rotates automatically while you play.',
    howItWorks:
      'Drag steps horizontally to reorder them. Each step holds an activity, base duration, optional ±20% human-like timing jitter, and an optional autoStep counter (e.g. incrementing Floor 12-1 -> 12-2 automatically on each cycle).',
    stepsToUse: [
      'Switch to Flow Timeline (top-right toggle or Ctrl+2).',
      'Click + Add Step (or "Add to Flow" from Stage) and click the edit icon on any step to set minutes, ±20% jitter, or autoStep.',
      'Toggle Loop if desired and click Start Flow.',
    ],
    targetAction: 'flows',
    targetActionLabel: 'Open Flow Timeline',
  },
  {
    id: 'console-bridge',
    title: 'Console Bridge ("The Bridge" — Engine B)',
    badge: 'ws://127.0.0.1',
    plainSummary:
      'Links Presence Studio directly to Discord Desktop’s internal store over localhost WebSocket for <50ms switching and Registered Games.',
    howItWorks:
      'Normal RPC pipes show a Rich Presence card but do not tell Discord’s RunningGameStore a game is running. Engine B binds a token-protected WebSocket on 127.0.0.1:23210 (fallback 43210); pasting the generated snippet into Discord DevTools patches RunningGameStore’s 6 getters and dispatches Flux events cleanly (undoable via window.__gpeBridgeStop()).',
    stepsToUse: [
      'One-time Discord setup: Quit Discord, set DANGEROUS_ENABLE_DEVTOOLS... to true in %APPDATA%\\discord\\settings.json, reopen Discord.',
      'Click "Copy Console Bridge Snippet" inside the Stage card, press Ctrl+Shift+I in Discord -> Console, paste & press Enter.',
      'Badge turns green ("Console Bridge: Connected"); all game switches become instant!',
    ],
    targetAction: 'stage',
    targetActionLabel: 'See Bridge Controls',
  },
  {
    id: 'history-stub',
    title: 'Local Process Stub ("Last Played" History — Engine A)',
    badge: 'Opt-In Rust',
    plainSummary:
      'Stages a tiny 107 KB zero-CPU headless executable matching Discord’s Win32 process list so manual sessions record "Last played" history.',
    howItWorks:
      'Disabled by default. When turned on, StubSafetyPolicy blocks unsafe launches if the real game is running, if UAC elevation mismatches, or if kernel anti-cheat (Vanguard, ACE, FACEIT, BattlEye, EAC) is active. Otherwise StubProcessManager stages presence-stub.exe under %LOCALAPPDATA%\\game-presence-emulator\\stubs\\, binds its PID to SET_ACTIVITY, and tracks the 02:00 (120s) eligibility timer.',
    stepsToUse: [
      'Toggle "Sync Last Played History" inside Stage Composer (under the Bridge bar).',
      'Apply Presence and keep it running past the 02:00 countdown for Discord to commit Activity History.',
      'If multiple executables exist, pick an Executable Variant or Clear Stub Cache anytime.',
    ],
    targetAction: 'stage',
    targetActionLabel: 'Check Stub Controls',
  },
  {
    id: 'arbitrator-hud',
    title: '7-Level Priority Arbitrator, Manual Lock & Yield Native',
    badge: 'Bottom HUD',
    plainSummary:
      'Decides who controls your status when manual clicks, native game RPC, and live detectors all compete.',
    howItWorks:
      'Priority order: 1. Manual Lock > 2. Native Yield > 3. Cluster A > 4. Cluster B > 5. Cluster C > 6. Cluster D > 7. Session Flow Fallback. Alt-tabbing out holds your state for a 90s Grace TTL; IPC updates coalesce on a 15s window; Manual Lock freezes your stage and offers incoming detections as a toast.',
    stepsToUse: [
      'Click the left Arbitrator pill in the bottom bar to inspect all 7 layers live.',
      'Use Manual Lock (Ctrl+Shift+L) to freeze custom copy while detectors still suggest updates.',
      'Use Yield Native (Ctrl+Shift+Y) whenever a game has its own Discord RPC or Quest tracking you want to prioritize.',
    ],
    targetAction: 'tour',
    targetActionLabel: 'Highlight in Tour',
  },
  {
    id: 'v4-inspector-roi',
    title: 'V4 Live Signal Inspector, Prestige Gate & ROI Studio',
    badge: 'V4 + Vision',
    plainSummary:
      'Inspect live C1-C6 signals, filter out low-rank clutter via Prestige Gate, and visually calibrate Cluster D OCR boxes.',
    howItWorks:
      'The V4 pipeline fuses signals across 6 weighted channels (C1 1.00 down to C6 0.70), applies 3s dwell hysteresis, filters ranks via PrestigeGate (strict/balanced/off across 13 ranked ladders), and lets you draw/test ROI boxes on live WGC captures or offline PNG screenshots.',
    stepsToUse: [
      'Press Ctrl+Shift+I (or click Inspector in the bottom bar) to inspect C1-C6 events and toggle Prestige Gate.',
      'Press Ctrl+3 to open Vision ROI Calibration Studio, load a screenshot or grab a frame, draw an ROI box, and Save Override to %APPDATA%\\packs.',
    ],
    targetAction: 'inspector',
    targetActionLabel: 'Toggle Inspector',
  },
];

export const BRIDGE_VS_STUB_COMPARISON: ReadonlyArray<BridgeVsStubRow> = [
  {
    aspect: 'Shows Live Rich Presence Card',
    ipcOnly: 'Yes (via named pipe SET_ACTIVITY)',
    processStub: 'Yes (with args.pid bound to stub)',
    consoleBridge: 'Yes (via Flux LOCAL_ACTIVITY_UPDATE)',
  },
  {
    aspect: 'Turns Discord Registered Games Green / "Last Played"',
    ipcOnly: 'No (Discord IPC never writes RunningGameStore)',
    processStub: 'Yes on supported Win32 signatures after 02:00',
    consoleBridge: 'Yes for 100% of games instantaneously (<50 ms)',
  },
  {
    aspect: 'Works with Kernel Anti-Cheat (VALORANT Vanguard) or Empty Exes (Marathon)',
    ipcOnly: 'Yes (IPC only)',
    processStub: 'Safely blocked by StubSafetyPolicy (falls back to IPC)',
    consoleBridge: 'Yes (pure browser store state inside Discord Desktop)',
  },
  {
    aspect: 'Rate-Limit / Switching Latency',
    ipcOnly: '15.5s IPC trailing coalescer',
    processStub: '15.5s IPC coalescer + ~500 ms process spawn',
    consoleBridge: 'Instant (<50 ms, bypasses 15.5s pipe coalescer)',
  },
  {
    aspect: 'Setup Required',
    ipcOnly: 'None — just Discord Desktop running',
    processStub: 'Flip 1 switch in Stage Composer',
    consoleBridge: 'Enable DevTools once in Discord settings.json & paste snippet',
  },
];

export const ARCHITECTURE_FLOW_STAGES: ReadonlyArray<ArchitectureStage> = [
  {
    step: 1,
    id: 'process-watch',
    title: 'Read-Only OS Process & Focus Watcher',
    files: 'src/core/process-watcher.ts · src/core/pack-registry.ts',
    plainExplanation:
      'Every 3 seconds, checks visible Windows apps & which window is focused (no memory reading!), matching against User > Curated > Archetype packs.',
    technicalDetail:
      'Runs PowerShell GetForegroundWindow + Get-Process, ignores our own stub PID, probes discord-ipc-0..9 for UIPI elevationMismatch, and attaches matched packs.',
  },
  {
    step: 2,
    id: 'clusters',
    title: 'Detection Clusters A/B/C/D (and V4 C1–C6)',
    files: 'src/detectors/cluster-{a,b,c,d}/ · src/v4/engines/',
    plainExplanation:
      'Reads official localhost APIs, non-locking log tails, window titles/mod JSON, or focused WGC vision frames — emitting normalized activity + slot states.',
    technicalDetail:
      'V4 FusionOrchestrator weights C1(1.00) > C5(0.92) > C2(0.85) > C3(0.80) > C4(0.75) > C6(0.70) and filters ranks through PrestigeGate + PrestigeCopyCompiler.',
  },
  {
    step: 3,
    id: 'arbitrator',
    title: '7-Level Priority Arbitrator',
    files: 'src/core/priority-arbitrator.ts · src/shared/activity-composer.ts',
    plainExplanation:
      'Picks the highest-trust state (Manual Lock > Native Yield > A > B > C > D > Fallback), debounces noisy updates, and composes 128-char safe copy.',
    technicalDetail:
      'Applies Tier-D 2-tick hysteresis, Tier-B 2s burst merge, 90s alt-tab grace TTL, Solo-Locked party suppression, and 15s trailing IPC coalescing.',
  },
  {
    step: 4,
    id: 'presence-mgr',
    title: 'PresenceManager & Automation',
    files: 'src/core/presence-manager.ts · src/core/privacy-guard.ts · src/core/stub-coordinator.ts',
    plainExplanation:
      'Serializes all updates through an async opQueue, runs Quiet Hours, Windows Idle AFK, Real-Game Conflict Pause, and coordinates Stub or Bridge.',
    technicalDetail:
      'Routes to NativeBridgeTransport (Engine B) if Console Bridge is connected; otherwise connects HardenedDiscordIpc over named pipes with optional bound stub PID.',
  },
  {
    step: 5,
    id: 'discord-wire',
    title: 'Binary Named-Pipe IPC or Loopback WebSocket',
    files: 'src/discord/ipc-client.ts · src/discord/ipc-framing.ts · src/core/console-bridge-server.ts',
    plainExplanation:
      'Sanitizes every field, packs an 8-byte binary header + JSON, and sends SET_ACTIVITY directly to Discord Desktop on \\\\.\\pipe\\discord-ipc-0..9.',
    technicalDetail:
      'Opcodes: 0 HANDSHAKE, 1 FRAME, 2 CLOSE, 3 PING, 4 PONG. 30s keepalive, UUID nonce tracking, exponential reconnect backoff, and strict 127.0.0.1 WS upgrade security.',
  },
  {
    step: 6,
    id: 'electron-ui',
    title: 'Typed Preload Bridge & React Presence Studio',
    files: 'src/shared/ipc-contract.ts · electron/preload.ts · src/renderer/',
    plainExplanation:
      'Sandboxed React UI talks to Electron Main strictly through a typed allowlist (window.presenceApi), rendering virtualized 19k+ games at 60fps.',
    technicalDetail:
      'contextIsolation: true, nodeIntegration: false, sandbox: true, strict CSP, Base UI primitives, Zustand stores, and @tanstack/react-virtual.',
  },
];

export const SHORTCUT_CHEAT_SHEET: ReadonlyArray<ShortcutRow> = [
  { keys: 'Ctrl + K', action: 'Open Command Palette (>, @, / scopes)', where: 'Global (inside app)' },
  { keys: 'Ctrl + Enter', action: 'Apply / Force Sync Presence Now', where: 'Stage & Global' },
  { keys: 'Ctrl + 1 / 2 / 3 / 4', action: 'Switch Stage / Flow / ROI Studio / Learning Center', where: 'Workspace' },
  { keys: 'Ctrl + B', action: 'Toggle Left Game Library Sidebar', where: 'Studio Shell' },
  { keys: 'Ctrl + I', action: 'Toggle Right Live Discord Preview', where: 'Studio Shell' },
  { keys: 'Ctrl + G', action: 'Toggle Sidebar List vs Cover-Art Grid', where: 'Library' },
  { keys: 'Ctrl + Shift + I', action: 'Toggle V4 Live Signal Inspector Drawer', where: 'App' },
  { keys: 'Ctrl + Shift + L', action: 'Toggle Manual Lock (freeze custom RPC)', where: 'Presence' },
  { keys: 'Ctrl + Shift + Y', action: 'Toggle Yield to Native Discord RPC', where: 'Presence' },
  { keys: 'Ctrl + Shift + M', action: 'Pop Out / Restore Companion Mini-Mode (360×210)', where: 'Window' },
  { keys: 'Ctrl + Shift + T', action: 'Cycle Studio Theme (Obsidian / Pure OLED / Slate)', where: 'Appearance' },
  { keys: 'Ctrl + Shift + R', action: 'Hot-Reload User Packs from %APPDATA%', where: 'Packs' },
  { keys: 'Ctrl + Shift + Backspace', action: 'Clear Active Presence', where: 'Presence' },
];
