import type { LearnTabId, WorkspaceView } from '@/store/useShellStore';

export interface TourStep {
  id: string;
  title: string;
  summary: string;
  targetSelector: string;
  requiredWorkspace: WorkspaceView;
  ensurePanel?: 'sidebar' | 'preview';
  learnTab?: LearnTabId;
  prerequisites: string[];
  howToUse: string[];
}

export const TOUR_STEPS: ReadonlyArray<TourStep> = [
  {
    id: 'sidebar-dots',
    title: '1. Game Library & Colored Dots',
    summary:
      'Pick from 61+ flagship packs, 12 archetypes, or 19,000+ Discord catalog games. Dot colors tell you which live detector runs automatically: Green = Local API (Cluster A), Blue-Indigo = Log Tail (Cluster B), Yellow = Window/Mod (Cluster C), Cyan = Vision OCR (Cluster D), and No Dot = Manual / Flow.',
    targetSelector: '[data-tour="sidebar"]',
    requiredWorkspace: 'stage',
    ensurePanel: 'sidebar',
    learnTab: 'guide',
    prerequisites: [
      'Wait a few seconds on first launch for the 19k+ Discord catalog sync (curated flagship games work immediately offline).',
    ],
    howToUse: [
      'Use All / Flagship / Live Auto / Pinned chips to filter.',
      'Click any game to stage it, or Shift+Enter / double-click in Grid view (Ctrl+G) to push immediately.',
    ],
  },
  {
    id: 'stage-composer',
    title: '2. Stage Composer, Pillars & Solo-Lock',
    summary:
      'Compose rich status lines without writing JSON. Choose a Category tab, select an Activity Card (Flex, LFG, Discovery, Drama, Vibe), toggle Modifier Pills, and verify Party Size (auto-locked to 1/1 when Solo-Required rules apply).',
    targetSelector: '[data-tour="stage"]',
    requiredWorkspace: 'stage',
    learnTab: 'guide',
    prerequisites: [
      'Discord Desktop must be open on Windows (not web browser).',
      'In Discord User Settings -> Activity Privacy, turn ON "Share your detected activity".',
      'Ensure your Discord profile status is Online, Idle, or DND (never Invisible).',
    ],
    howToUse: [
      'Select an Activity Card and click Modifier Pills to populate {{slot}} placeholders.',
      'Watch the details X/128 and state X/128 counters, then click Apply Presence (Ctrl+Enter).',
    ],
  },
  {
    id: 'bridge-and-stub',
    title: '3. Console Bridge ("The Bridge") & History Stub',
    summary:
      'Raw Discord IPC shows your Rich Presence card but never updates "Last played" History or Registered Games. Here you have two optional tools: Engine B Console Bridge (ws://127.0.0.1 for instant <50ms switching across 100% of games) and Engine A Process Stub (107 KB zero-CPU stub with a 02:00 eligibility timer).',
    targetSelector: '[data-tour="stub-bridge"]',
    requiredWorkspace: 'stage',
    learnTab: 'under-the-hood',
    prerequisites: [
      'For Console Bridge: quit Discord once, add "DANGEROUS_ENABLE_DEVTOOLS_ONLY_ENABLE_IF_YOU_KNOW_WHAT_YOURE_DOING": true to %APPDATA%\\discord\\settings.json, then reopen Discord.',
      'For Process Stub: keep anti-cheat safe — never expect stub spawning while Vanguard/ACE/FACEIT runs (it safely yields to IPC-only).',
    ],
    howToUse: [
      'For Bridge: click "Copy Console Bridge Snippet", press Ctrl+Shift+I in Discord -> Console, paste & hit Enter.',
      'For Stub: toggle "Sync Last Played History", apply presence, and run past 02:00.',
    ],
  },
  {
    id: 'advanced-rpc',
    title: '4. Advanced RPC, Links & Timers',
    summary:
      'Expand this drawer to set status_display_type (0=Game Name, 1=State, 2=Details in member list), clickable https:// links, animated WebP/AVIF/GIF artwork, up to 2 Custom Buttons, and Session / Activity / Countdown timers.',
    targetSelector: '[data-tour="advanced-rpc"]',
    requiredWorkspace: 'stage',
    learnTab: 'guide',
    prerequisites: [
      'All URLs and custom image overrides must use strict https:// (or an app portal asset key).',
      'Remember: Discord intentionally hides clickable Custom Buttons on your own profile preview — friends see them!',
    ],
    howToUse: [
      'Click "Advanced RPC, Links & Timers" to expand controls.',
      'Configure status_display_type, links, buttons, or Countdown minutes, then click Apply Presence.',
    ],
  },
  {
    id: 'live-preview',
    title: '5. Dual Live Discord Preview & Timers',
    summary:
      'Inspect both the compact Member List Row and full Profile Activity Card across Discord Ash, Dark, and Onyx themes before or after pushing live. Below the card you see Session Timer, Activity Timer, and the 15.5s IPC Coalescer.',
    targetSelector: '[data-tour="preview"]',
    requiredWorkspace: 'stage',
    ensurePanel: 'preview',
    learnTab: 'guide',
    prerequisites: [
      'None — Staged Draft previews update locally in real time without touching Discord.',
    ],
    howToUse: [
      'Switch Ash / Dark / Onyx at the top-right to check contrast.',
      'Toggle Staged Draft vs Live on Discord whenever you have unapplied edits.',
    ],
  },
  {
    id: 'flow-timeline',
    title: '6. State Flow Timeline (Auto-Step & ±20% Jitter)',
    summary:
      'Automate realistic multi-stage sessions (e.g. Queue -> Match -> Post-Match). Drag cards to reorder, toggle Loop, enable ±20% human-like duration jitter, and optionally auto-increment numeric slots (Floor 12-1 -> 12-2) on every cycle.',
    targetSelector: '[data-tour="flow-timeline"]',
    requiredWorkspace: 'flows',
    learnTab: 'guide',
    prerequisites: [
      'Ensure your target game has at least 2 steps (add one from Stage via "Add to Flow" or click "+ Add Step").',
    ],
    howToUse: [
      'Click the edit icon on a step card to set Base Minutes, ±20% Jitter, and autoStep.',
      'Drag handles to reorder, then click Start Flow.',
    ],
  },
  {
    id: 'detection-hud',
    title: '7. Bottom HUD, 7-Level Arbitrator & Signal Inspector',
    summary:
      'See who owns your Discord status right now. Click the left Arbitrator pill to inspect all 7 priority levels, toggle Manual Lock (Ctrl+Shift+L) or Yield Native (Ctrl+Shift+Y), check Vision Sidecar idle RAM (0 MB), or open the V4 Live Signal Inspector (Ctrl+Shift+I).',
    targetSelector: '[data-tour="detection-bar"]',
    requiredWorkspace: 'stage',
    learnTab: 'under-the-hood',
    prerequisites: [
      'Run Discord Desktop and Presence Studio at the same standard Windows user level (avoid "Elevation Mismatch").',
    ],
    howToUse: [
      'Click the left cluster badge to open the 7-Level Arbitrator stack.',
      'Turn on Manual Lock when you do not want automatic game detectors overriding your custom text.',
    ],
  },
  {
    id: 'vision-roi',
    title: '8. Vision ROI Calibration Studio (Cluster D)',
    summary:
      'For Cluster D games (VALORANT, Genshin, WuWa, ZZZ, HSR), draw or adjust HUD OCR regions on a live WGC frame or offline PNG, test dHash + HSV + WinRT OCR results live, and save overrides to %APPDATA%\\packs.',
    targetSelector: '[data-tour="roi-studio"]',
    requiredWorkspace: 'roi-studio',
    learnTab: 'under-the-hood',
    prerequisites: [
      'Run Cluster D games in Borderless Windowed mode (Windows Graphics Capture cannot grab exclusive fullscreen).',
      'Optional presence-vision-sidecar.exe must be present for live WGC capture / PNG replay.',
    ],
    howToUse: [
      'Click "Capture Live Frame" or "Load Screenshot" (PNG), draw a box, enter an OCR regex, and click "Save Override".',
    ],
  },
  {
    id: 'command-palette',
    title: '9. Command Palette (Ctrl+K) & Companion Mini-Mode',
    summary:
      'Jump anywhere in milliseconds using scopes: > for Actions, @ for Live Auto games, / for Current Game activities, or compound queries like "genshin dire". Press Shift+Enter to instant-apply, or pop out the 360×210 Companion Mini-Mode (Ctrl+Shift+M).',
    targetSelector: '[data-tour="command-palette"]',
    requiredWorkspace: 'stage',
    learnTab: 'guide',
    prerequisites: [
      'Works from any pane inside Presence Studio, even while typing in inputs.',
    ],
    howToUse: [
      'Press Ctrl+K, type > to run actions or @ to filter Live Auto games, and press Shift+Enter to apply immediately.',
    ],
  },
  {
    id: 'learning-center',
    title: '10. Learning Center, Wizards & Discord Update Playbook',
    summary:
      'Open Learn (Ctrl+4) anytime for plain-English guides, under-the-hood binary packet diagrams, the searchable Every Function Encyclopedia, Setup Wizards (Valve GSI / Forza UWP / Health), and the exact "What If Discord Changes?" repair matrix.',
    targetSelector: '[data-tour="learn-button"]',
    requiredWorkspace: 'stage',
    learnTab: 'discord-changes',
    prerequisites: [
      'Click "Open Learning Center" anytime if Discord updates or a detector needs calibration.',
    ],
    howToUse: [
      'Use the 4 tabs inside Learn: How to Use, Under the Hood, Every Function, and Sources & Discord Changes.',
    ],
  },
];
