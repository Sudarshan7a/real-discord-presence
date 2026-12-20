import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { composeActivity } from '../../src/shared/activity-composer';
import { GameActivityPack, GameActivityPackSchema } from '../../src/shared/pack-schema';

const ROOT = path.resolve(__dirname, '../..');
const CORE_IDS = [
  'genshin-impact',
  'wuthering-waves',
  'where-winds-meet',
  'zenless-zone-zero',
  'fortnite',
  'marathon',
  'stalzone',
  'petit-planet',
  'valorant',
];

function validateAllSlotPermutations(pack: GameActivityPack): void {
  for (const activity of pack.activities) {
    const defaultComposed = composeActivity({ pack, activityId: activity.id });
    if (defaultComposed.payload.details) {
      expect(defaultComposed.payload.details.length).toBeGreaterThanOrEqual(2);
      expect(defaultComposed.payload.details.length).toBeLessThanOrEqual(128);
    }
    if (defaultComposed.payload.state) {
      expect(defaultComposed.payload.state.length).toBeGreaterThanOrEqual(2);
      expect(defaultComposed.payload.state.length).toBeLessThanOrEqual(128);
    }

    for (const [slotId, slot] of Object.entries(activity.slots)) {
      for (const option of slot.options) {
        const res = composeActivity({
          pack,
          activityId: activity.id,
          slotOverrides: { [slotId]: option },
        });
        if (res.payload.details) {
          expect(res.payload.details.length).toBeGreaterThanOrEqual(2);
          expect(res.payload.details.length).toBeLessThanOrEqual(128);
        }
        if (res.payload.state) {
          expect(res.payload.state.length).toBeGreaterThanOrEqual(2);
          expect(res.payload.state.length).toBeLessThanOrEqual(128);
        }
      }
    }
  }
}

describe('V3-02: 12 Universal Archetypes & 9 Core Flagship Packs', () => {
  it('validates all 12 Universal Genre Archetypes and their slot bounds', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'packs/archetypes/universal-archetypes.json'), 'utf8')
    ) as unknown[];
    expect(Array.isArray(raw)).toBe(true);
    expect(raw).toHaveLength(12);

    for (const entry of raw) {
      const pack = GameActivityPackSchema.parse(entry);
      validateAllSlotPermutations(pack);
    }
  });

  it('validates all 9 Core Flagship Packs, slot bounds, and strict late-2026 exclusions', () => {
    const loaded = new Map<string, GameActivityPack>();

    for (const id of CORE_IDS) {
      const filePath = path.join(ROOT, 'packs/core', `${id}.pack.json`);
      expect(fs.existsSync(filePath), `Missing ${filePath}`).toBe(true);
      const pack = GameActivityPackSchema.parse(JSON.parse(fs.readFileSync(filePath, 'utf8')));
      loaded.set(id, pack);
      validateAllSlotPermutations(pack);
    }

    // Strict exclusions
    const fnText = JSON.stringify(loaded.get('fortnite'));
    expect(fnText).not.toMatch(/Ballistic|Festival Battle Stage|Rocket Racing/);

    const zzzText = JSON.stringify(loaded.get('zenless-zone-zero'));
    expect(zzzText).not.toMatch(/Withered Domain/);

    const valText = JSON.stringify(loaded.get('valorant'));
    expect(valText).not.toMatch(/Replication|Snowball Fight|All Random One Site|Knockout/);

    // Genshin solo-lock check
    const genshin = loaded.get('genshin-impact')!;
    const dire = composeActivity({
      pack: genshin,
      activityId: 'stygian-onslaught',
      slotOverrides: { difficulty: 'Dire VI' },
    });
    expect(dire.soloLocked).toBe(true);
    expect(dire.payload.party).toBeUndefined();
  });
});
