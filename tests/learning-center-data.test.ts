import { describe, expect, it } from 'vitest';
import {
  ARCHITECTURE_FLOW_STAGES,
  BRIDGE_VS_STUB_COMPARISON,
  CLUSTER_DOT_LEGEND,
  DISCORD_CHANGE_PLAYBOOK,
  FEATURE_GUIDE_CARDS,
  KNOWLEDGE_SOURCES,
  SHORTCUT_CHEAT_SHEET,
} from '../src/renderer/features/learning/learningGuideData';
import { FUNCTION_ENCYCLOPEDIA } from '../src/renderer/features/learning/functionEncyclopediaData';

describe('Learning Center structured reference data', () => {
  it('documents all 5 detection dots/modes (Green, Blue-Indigo, Yellow-Amber, Cyan, Manual/None)', () => {
    expect(CLUSTER_DOT_LEGEND).toHaveLength(5);
    const ids = CLUSTER_DOT_LEGEND.map((c) => c.id);
    expect(ids).toEqual(['A', 'B', 'C', 'D', 'manual']);
    for (const item of CLUSTER_DOT_LEGEND) {
      expect(item.dotColorLabel.length).toBeGreaterThan(2);
      expect(item.plainSummary.length).toBeGreaterThan(20);
      expect(item.requirements.length).toBeGreaterThan(0);
    }
  });

  it('covers Stage Composer, Advanced RPC/Links/Timers, Flow Timeline, Console Bridge, and Stub', () => {
    const joined = FEATURE_GUIDE_CARDS.map((c) => `${c.id} ${c.title} ${c.howItWorks}`).join(' ');
    expect(joined).toContain('Advanced RPC');
    expect(joined).toContain('Flow Timeline');
    expect(joined).toContain('Console Bridge');
    expect(joined).toContain('Local Process Stub');
    expect(joined).toContain('7-Level Priority Arbitrator');
    expect(BRIDGE_VS_STUB_COMPARISON.length).toBeGreaterThanOrEqual(3);
    expect(ARCHITECTURE_FLOW_STAGES.length).toBeGreaterThanOrEqual(5);
    expect(SHORTCUT_CHEAT_SHEET.length).toBeGreaterThanOrEqual(10);
  });

  it('covers every major backend, detector, V4, Electron, UI, and Rust sidecar file in Function Encyclopedia', () => {
    const paths = FUNCTION_ENCYCLOPEDIA.map((e) => e.filePath);
    const required = [
      'src/discord/ipc-framing.ts',
      'src/discord/pipe-discovery.ts',
      'src/discord/ipc-client.ts',
      'src/discord/payload-sanitizer.ts',
      'src/core/presence-manager.ts',
      'src/core/priority-arbitrator.ts',
      'src/core/console-bridge-server.ts',
      'src/core/console-snippet-generator.ts',
      'src/core/stub-coordinator.ts',
      'src/core/stub-process-manager.ts',
      'src/v4/fusion-orchestrator.ts',
      'src/v4/prestige-gate.ts',
      'electron/main/index.ts',
      'electron/preload.ts',
      'sidecar/presence-stub/src/main.rs',
      'sidecar/presence-vision-sidecar/src/main.rs',
    ];
    for (const req of required) {
      expect(paths).toContain(req);
    }
    for (const entry of FUNCTION_ENCYCLOPEDIA) {
      expect(entry.functions.length).toBeGreaterThan(0);
      expect(entry.plainPurpose.length).toBeGreaterThan(15);
    }
  });

  it('documents knowledge sources and Discord change repair playbooks with exact file paths', () => {
    expect(KNOWLEDGE_SOURCES.length).toBeGreaterThanOrEqual(5);
    expect(DISCORD_CHANGE_PLAYBOOK.length).toBeGreaterThanOrEqual(6);
    for (const row of DISCORD_CHANGE_PLAYBOOK) {
      expect(row.filesToEdit.length).toBeGreaterThan(0);
      expect(row.verifyCommand).toContain('pnpm');
    }
  });
});
