import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileDossiersFromDir } from '../../scripts/compile-dossiers';
import { runSafetyAudit } from '../../scripts/audit-safety.mjs';
import { DossierRegistry } from '../../src/core/dossier-registry';
import { GameDossierSchema } from '../../src/shared/dossier-schema';

const tmpDirs: string[] = [];

function makeTmpDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase V4-00: Safety Contract v4 & Dossier Compiler', () => {
  it('validates a well-formed dossier and indexes by packId, appId, and normalized process name', () => {
    const dir = makeTmpDir('v4-dossiers-');
    const outFile = path.join(dir, 'out', 'v4-dossiers.json');

    fs.writeFileSync(
      path.join(dir, 'valorant.json'),
      JSON.stringify({
        schemaVersion: 4,
        packId: 'valorant',
        appId: '700136079562375258',
        title: 'VALORANT',
        category: 'flagship',
        processNames: ['VALORANT-Win64-Shipping.exe'],
        channels: ['C1', 'C4'],
        prestigeGates: [
          {
            id: 'ascendant-plus',
            minRankTier: 'Ascendant 1',
            suppressBelowThreshold: true,
            label: 'Ascendant+',
          },
        ],
        c1: { endpoint: 'https://127.0.0.1:2999/chat/v4/presences' },
        reaNotes: 'Offline lockfile port + presence JSON inspection.',
      }),
      'utf8'
    );

    const catalog = compileDossiersFromDir(dir, outFile);
    expect(catalog.totalDossiers).toBe(1);
    expect(fs.existsSync(outFile)).toBe(true);

    const reg = DossierRegistry.fromCompiledFile(outFile);
    expect(reg.getByPackId('valorant')?.title).toBe('VALORANT');
    expect(reg.getFirstByAppId('700136079562375258')?.packId).toBe('valorant');
    expect(reg.findByProcessName('valorant-win64-shipping.exe')[0]?.packId).toBe('valorant');
  });

  it('rejects duplicate packId, invalid appId, missing processNames, and non-loopback C1 URLs', () => {
    const dir = makeTmpDir('v4-dup-');
    const base = {
      schemaVersion: 4,
      packId: 'test-game',
      appId: '123456789012345678',
      title: 'Test Game',
      category: 'competitive',
      processNames: ['test.exe'],
      channels: ['C1'],
    };

    fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify(base), 'utf8');
    fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify(base), 'utf8');
    expect(() => compileDossiersFromDir(dir)).toThrow(/Duplicate packId/i);

    const badAppId = GameDossierSchema.safeParse({ ...base, appId: 'not-numeric' });
    expect(badAppId.success).toBe(false);

    const emptyProc = GameDossierSchema.safeParse({ ...base, processNames: [] });
    expect(emptyProc.success).toBe(false);

    const badC1 = GameDossierSchema.safeParse({
      ...base,
      c1: { endpoint: 'https://api.example.com/telemetry' },
    });
    expect(badC1.success).toBe(false);

    const badShm = GameDossierSchema.safeParse({
      ...base,
      c1: { shmName: 'UnauthorizedGameMemory' },
    });
    expect(badShm.success).toBe(false);
  });

  it('detects synthetic banned Win32 memory calls and non-allowlisted OpenFileMappingW in audit-safety', () => {
    const fakeRoot = makeTmpDir('v4-safety-neg-');
    fs.mkdirSync(path.join(fakeRoot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(fakeRoot, 'sidecar', 'presence-vision-sidecar', 'src'), {
      recursive: true,
    });

    fs.writeFileSync(
      path.join(fakeRoot, 'src', 'bad.ts'),
      'export const x = ReadProcessMemory(0, 0, 0);\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(fakeRoot, 'sidecar', 'presence-vision-sidecar', 'src', 'bad.rs'),
      'unsafe { OpenFileMappingW(0, 0, ptr); }\n',
      'utf8'
    );

    const res = runSafetyAudit(fakeRoot);
    expect(res.findings.length).toBe(2);
    expect(res.findings.some((f) => f.rule.includes('ReadProcessMemory'))).toBe(true);
    expect(res.findings.some((f) => f.rule.includes('official_shm.rs'))).toBe(true);

    const repoAudit = runSafetyAudit(process.cwd());
    expect(repoAudit.findings).toEqual([]);
  });
});
