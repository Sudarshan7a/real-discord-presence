import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  STARTER10_MANIFEST,
  Starter10ManifestSchema,
  StarterArchetypeSchema,
  isStarterCandidateExcluded,
  normalizeDiscordExclusions,
  sanitizeStarterExePath,
  selectStarter10Candidate,
} from '../../src/shared/starter10-manifest';

function loadCuratedPacksMap(): Map<string, string> {
  const map = new Map<string, string>();
  const root = process.cwd();
  for (const dir of ['packs/core', 'packs/expansion']) {
    const fullDir = path.join(root, dir);
    for (const file of fs.readdirSync(fullDir)) {
      if (!file.endsWith('.json')) continue;
      const raw = JSON.parse(fs.readFileSync(path.join(fullDir, file), 'utf8')) as unknown;
      const items = Array.isArray(raw) ? raw : [raw];
      for (const item of items) {
        if (item && typeof item === 'object' && 'gameId' in item && 'discordAppId' in item) {
          const pack = item as { gameId: string; discordAppId: string };
          map.set(pack.gameId, pack.discordAppId);
        }
      }
    }
  }
  return map;
}

describe('Phase N0: Starter 10 Manifest & Exclusion Rules', () => {
  it('validates 10 unique starter entries with numeric Discord App IDs matching packs', () => {
    const parsed = Starter10ManifestSchema.parse(STARTER10_MANIFEST);
    expect(parsed).toHaveLength(10);

    const packIds = new Set(parsed.map((e) => e.packId));
    const appIds = new Set(parsed.map((e) => e.applicationId));
    const names = new Set(parsed.map((e) => e.name.toLowerCase()));
    const orders = new Set(parsed.map((e) => e.order));

    expect(packIds.size).toBe(10);
    expect(appIds.size).toBe(10);
    expect(names.size).toBe(10);
    expect(orders.size).toBe(10);

    const curatedPacks = loadCuratedPacksMap();
    for (const entry of parsed) {
      expect(entry.applicationId).toMatch(/^[0-9]{17,20}$/);
      expect(curatedPacks.get(entry.packId)).toBe(entry.applicationId);
    }
  });

  it('covers every required 2026 detection archetype across the 10 starter titles', () => {
    const covered = new Set(STARTER10_MANIFEST.map((e) => e.archetype));
    for (const archetype of StarterArchetypeSchema.options) {
      expect(covered.has(archetype)).toBe(true);
    }
  });

  it('rejects traversal paths, launchers, QA/anti-cheat binaries, and Discord exclusions', () => {
    expect(sanitizeStarterExePath('../../Windows/System32/cmd.exe')).toBeNull();
    expect(sanitizeStarterExePath('C:\\Game\\app.exe')).toBeNull();
    expect(sanitizeStarterExePath('\\\\server\\share\\app.exe')).toBeNull();
    expect(sanitizeStarterExePath('readme.txt')).toBeNull();
    expect(sanitizeStarterExePath('>genshin impact game\\genshinimpact.exe')).toBe(
      'genshin impact game/genshinimpact.exe'
    );

    expect(isStarterCandidateExcluded('launcher.exe', true)).toBe(true);
    expect(isStarterCandidateExcluded('Game-test.exe', false)).toBe(true);
    expect(isStarterCandidateExcluded('CrashReporter.exe', false)).toBe(true);
    expect(isStarterCandidateExcluded('EasyAntiCheat_EOS.exe', false)).toBe(true);
    expect(
      isStarterCandidateExcluded('custom/helper.exe', false, ['custom/helper.exe'])
    ).toBe(true);
    expect(
      isStarterCandidateExcluded('bin/qa-build-123.exe', false, ['/qa-build-\\d+\\.exe$/i'])
    ).toBe(true);
    const liveExclusions = normalizeDiscordExclusions({
      executables: ['unitycrashhandler64.exe'],
      patterns: ['vcredist.*\\.exe$'],
    });
    expect(isStarterCandidateExcluded('vcredist_x64.exe', false, liveExclusions)).toBe(true);
    expect(isStarterCandidateExcluded('UnityCrashHandler64.exe', false, liveExclusions)).toBe(true);
    expect(isStarterCandidateExcluded('bin/x64/Cyberpunk2077.exe', false)).toBe(false);
  });

  it('selects clean Win32 non-launcher executables and handles empty-executable 2026 titles', () => {
    const fortnite = selectStarter10Candidate([
      { name: 'FortniteLauncher.exe', os: 'win32', is_launcher: true },
      { name: 'EasyAntiCheat_EOS.exe', os: 'win32', is_launcher: false },
      { name: 'FortniteClient-Win64-Shipping.exe', os: 'win32', is_launcher: false },
      { name: 'Fortnite.app', os: 'darwin', is_launcher: false },
    ]);
    expect(fortnite.win32NonLauncherCount).toBe(2);
    expect(fortnite.selected?.name).toBe('FortniteClient-Win64-Shipping.exe');

    const wuwa = selectStarter10Candidate([
      { name: 'launcher.exe', os: 'win32', is_launcher: true },
      { name: 'client/binaries/win64/client-win64-shipping.exe', os: 'win32', is_launcher: false },
    ]);
    expect(wuwa.win32NonLauncherCount).toBe(1);
    expect(wuwa.selected?.name).toBe('client/binaries/win64/client-win64-shipping.exe');

    const marathon = selectStarter10Candidate([]);
    expect(marathon.win32NonLauncherCount).toBe(0);
    expect(marathon.selected).toBeNull();
  });
});
