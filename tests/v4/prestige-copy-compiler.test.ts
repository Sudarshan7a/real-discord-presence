import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CompiledCatalogSchema } from '../../src/shared/dossier-schema';
import { normalizeSavedGameToV4 } from '../../src/shared/saved-game-schema';
import { PrestigeCopyCompiler } from '../../src/v4/prestige-copy-compiler';

describe('Phase V4-09: PrestigeCopyCompiler & 63-Game Template Bounds', () => {
  it('renders valid bounded Discord payloads for all 63 dossiers under prestige=true and prestige=false', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'src', 'generated', 'v4-dossiers.json'), 'utf8')
    );
    const catalog = CompiledCatalogSchema.parse(raw);
    expect(catalog.totalDossiers).toBe(63);

    const compiler = new PrestigeCopyCompiler();
    for (const dossier of catalog.dossiers) {
      for (const promoted of [true, false]) {
        const payload = compiler.compile({
          dossier,
          fused: {
            packId: dossier.packId,
            mode: 'Competitive',
            fields: {},
            fieldProvenance: {},
            activeChannels: [dossier.channels[0]!],
            updatedAtMs: 1_000_000,
          },
          verdict: {
            promoted,
            suppressed: !promoted,
            gateId: dossier.prestigeGates[0]?.id ?? null,
            label: promoted ? (dossier.prestigeGates[0]?.label ?? 'Top Tier') : null,
            reason: 'test',
            sanitizedFields: promoted
              ? {
                  map: 'Ascent',
                  score: '13-11',
                  lobbyAvgRank: 'Immortal 2',
                  rankTier: 'Immortal 2',
                  partySize: 2,
                  maxPartySize: 5,
                }
              : {
                  map: 'Ascent',
                  score: '13-11',
                  partySize: 2,
                  maxPartySize: 5,
                },
          },
          nowMs: 1_000_000,
        });

        expect(payload.details!.length).toBeGreaterThanOrEqual(2);
        expect(payload.details!.length).toBeLessThanOrEqual(128);
        expect(payload.state!.length).toBeGreaterThanOrEqual(2);
        expect(payload.state!.length).toBeLessThanOrEqual(128);
        expect(payload.details).not.toMatch(/·\s*·/);
        expect(payload.state).not.toMatch(/·\s*·/);
        expect(payload.details!.endsWith('·')).toBe(false);
        expect(payload.state!.endsWith('·')).toBe(false);

        if (dossier.soloLocked) {
          expect(payload.party).toBeUndefined();
        } else {
          expect(payload.party?.size).toEqual([2, 5]);
        }
      }
    }
  });

  it('clamps >128 char inputs, strips HTML/control chars, and preserves timestamps within same mode', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'src', 'generated', 'v4-dossiers.json'), 'utf8')
    );
    const catalog = CompiledCatalogSchema.parse(raw);
    const valorant = catalog.dossiers.find((d) => d.packId === 'valorant')!;
    const compiler = new PrestigeCopyCompiler();

    const p1 = compiler.compile({
      dossier: valorant,
      fused: { packId: 'valorant', mode: 'Competitive', fields: {}, fieldProvenance: {}, activeChannels: ['C1'], updatedAtMs: 1_000_000 },
      verdict: {
        promoted: true,
        suppressed: false,
        gateId: 'ascendant-plus',
        label: 'Ascendant+',
        reason: 'ok',
        sanitizedFields: { map: `<script>${'A'.repeat(160)}</script>`, score: '8-6' },
      },
      nowMs: 1_000_000,
    });
    expect(p1.details!.length).toBeLessThanOrEqual(128);
    expect(p1.details).not.toContain('<script>');
    expect(p1.timestamps?.start).toBe(1000);

    // Sub-state update inside same mode preserves start timestamp
    const p2 = compiler.compile({
      dossier: valorant,
      fused: { packId: 'valorant', mode: 'Competitive', fields: {}, fieldProvenance: {}, activeChannels: ['C1'], updatedAtMs: 1_120_000 },
      verdict: {
        promoted: true,
        suppressed: false,
        gateId: 'ascendant-plus',
        label: 'Ascendant+',
        reason: 'ok',
        sanitizedFields: { map: 'Ascent', score: '10-7' },
      },
      nowMs: 1_120_000,
    });
    expect(p2.timestamps?.start).toBe(1000);
  });

  it('normalizes V3 SavedGame entries backward-compatibly to V4', () => {
    const v3Game = {
      id: 'valorant',
      clientId: '700136079562375258',
      name: 'VALORANT',
      source: 'catalog',
      presets: [{ id: 'comp', label: 'Competitive', details: 'Competitive', state: 'In Match' }],
    };
    const v4 = normalizeSavedGameToV4(v3Game);
    expect(v4.schemaVersion).toBe(4);
    expect(v4.prestigeMode).toBe('strict');
    expect(v4.v4Overrides.stubEnabled).toBe(false);
  });
});
