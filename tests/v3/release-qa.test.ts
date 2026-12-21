import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PackRegistry } from '../../src/core/pack-registry';
import { PriorityArbitrator } from '../../src/core/priority-arbitrator';

describe('Phase V3-13: Safety Audit, Native Yield & Release QA Matrix', () => {
  it('passes static anti-cheat & Electron security audit (audit-safety.mjs)', () => {
    const out = execFileSync(process.execPath, [path.join(process.cwd(), 'scripts', 'audit-safety.mjs')], {
      encoding: 'utf8',
    });
    expect(out).toContain('Safety audit PASSED');
  });

  it('validates all 61 curated packs + 12 archetypes via PackRegistry', () => {
    const reg = new PackRegistry({
      curatedPacksDir: path.join(process.cwd(), 'packs/core'),
      expansionPacksDir: path.join(process.cwd(), 'packs/expansion'),
      archetypesDir: path.join(process.cwd(), 'packs/archetypes'),
    });
    for (const b of [
      'fps-shooters',
      'extraction-coop',
      'sandbox-social',
      'moba-strategy',
      'rpg-mmo-gacha',
      'crime-racing-sports',
    ]) {
      reg.loadCategoryBundle(b);
    }
    expect(reg.listAllPacks()).toHaveLength(61);
    expect(reg.listArchetypes()).toHaveLength(12);
  });

  it('clears custom IPC cleanly when Yield to Native RPC is enabled on native-RPC games', () => {
    const reg = new PackRegistry({
      curatedPacksDir: path.join(process.cwd(), 'packs/core'),
    });

    for (const gameId of ['valorant', 'fortnite', 'zenless-zone-zero']) {
      const resolved = reg.resolveByGameId(gameId);
      expect(resolved).not.toBeNull();
      const onPublishIpc = vi.fn();
      const onClearIpc = vi.fn();
      const arb = new PriorityArbitrator({ onPublishIpc, onClearIpc });
      arb.attachGame(resolved!.pack);
      arb.setManualActivity(resolved!.pack.activities[0]!.id, {}, false);
      expect(onPublishIpc).toHaveBeenCalled();

      arb.setYieldToNative(true);
      expect(arb.getSnapshot().yieldingToNative).toBe(true);
      expect(arb.getSnapshot().activePriority).toBe('NATIVE_YIELD');
      expect(onClearIpc).toHaveBeenCalled();
    }

    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(pkg.version).toMatch(/^4\.\d+\.\d+$/);
  });
});
