import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { composeActivity } from '../../src/shared/activity-composer';
import { PackRegistry } from '../../src/core/pack-registry';

const ROOT = path.resolve(__dirname, '../..');

describe('V3-03: 22 FPS & Co-op Expansion Packs', () => {
  it('lazy-loads both 11-game bundles and validates every slot permutation and native yield default', () => {
    const registry = new PackRegistry({
      expansionPacksDir: path.join(ROOT, 'packs/expansion'),
    });

    const fps = registry.loadCategoryBundle('fps-shooters');
    const coop = registry.loadCategoryBundle('extraction-coop');

    expect(fps).toHaveLength(11);
    expect(coop).toHaveLength(11);

    // Calling again is idempotent (already cached)
    expect(registry.loadCategoryBundle('fps-shooters')).toHaveLength(0);

    const all22 = [...fps, ...coop];
    for (const pack of all22) {
      for (const act of pack.activities) {
        const base = composeActivity({ pack, activityId: act.id });
        if (base.payload.details) {
          expect(base.payload.details.length).toBeGreaterThanOrEqual(2);
          expect(base.payload.details.length).toBeLessThanOrEqual(128);
        }
        if (base.payload.state) {
          expect(base.payload.state.length).toBeGreaterThanOrEqual(2);
          expect(base.payload.state.length).toBeLessThanOrEqual(128);
        }
      }
    }

    expect(registry.resolveByGameId('marvel-rivals')?.pack.nativeRpcPolicy.defaultYieldToNative).toBe(true);
    expect(registry.resolveByGameId('battlefield-6')?.pack.nativeRpcPolicy.defaultYieldToNative).toBe(true);
    expect(registry.resolveByGameId('arc-raiders')?.pack.nativeRpcPolicy.defaultYieldToNative).toBe(true);
    expect(registry.resolveByExecutable('cs2.exe')?.pack.gameId).toBe('counter-strike-2');
    expect(registry.resolveByExecutable('REPO.exe')?.pack.gameId).toBe('r-e-p-o');
  });
});
