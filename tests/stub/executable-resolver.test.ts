import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CompiledCatalogSchema } from '../../src/shared/dossier-schema';
import {
  resolveStubExecutable,
  sanitizeExecutableRelativePath,
  tokenizeStubArguments,
} from '../../src/games/executable-resolver';

describe('Phase S0: Catalog Executable Intelligence & Classifier', () => {
  it('rejects path traversal, drive letters, UNC paths, and non-exe payloads deterministically', () => {
    expect(sanitizeExecutableRelativePath('../../Windows/System32/cmd.exe')).toBeNull();
    expect(sanitizeExecutableRelativePath('C:\\bad.exe')).toBeNull();
    expect(sanitizeExecutableRelativePath('foo\\..\\bar.exe')).toBeNull();
    expect(sanitizeExecutableRelativePath('\\\\server\\share\\game.exe')).toBeNull();
    expect(sanitizeExecutableRelativePath('readme.txt')).toBeNull();

    expect(sanitizeExecutableRelativePath('>bin\\win64\\Game.exe')).toBe('bin/win64/Game.exe');
    expect(sanitizeExecutableRelativePath('/Game-Win64.exe')).toBe('Game-Win64.exe');
  });

  it('tokenizes quoted CLI arguments safely without shell interpolation', () => {
    expect(tokenizeStubArguments('--game "Cyberpunk 2077" -dx12')).toEqual([
      '--game',
      'Cyberpunk 2077',
      '-dx12',
    ]);
    expect(tokenizeStubArguments(null)).toEqual([]);
  });

  it('classifies tier1_direct, tier2_path_or_args, tier4_ipc_only, and tier5_anticheat_guarded', () => {
    const t1 = resolveStubExecutable({
      titleOrPackId: 'balatro',
      executables: [
        { name: 'Balatro.app', os: 'darwin', is_launcher: false },
        { name: 'launcher.exe', os: 'win32', is_launcher: true },
        { name: 'Balatro.exe', os: 'win32', is_launcher: false },
      ],
    });
    expect(t1.tier).toBe('tier1_direct');
    expect(t1.relativePath).toBe('Balatro.exe');

    const t2 = resolveStubExecutable({
      titleOrPackId: 'cyberpunk-2077',
      executables: [{ name: 'bin/x64/Cyberpunk2077.exe', os: 'win32', is_launcher: false, arguments: '--launcher-skip' }],
    });
    expect(t2.tier).toBe('tier2_path_or_args');
    expect(t2.parsedArgs).toEqual(['--launcher-skip']);

    const t4 = resolveStubExecutable({
      titleOrPackId: 'grand-theft-auto-vi',
      executables: [],
    });
    expect(t4.tier).toBe('tier4_ipc_only');
    expect(t4.relativePath).toBeNull();

    const t5 = resolveStubExecutable({
      titleOrPackId: 'valorant',
      executables: [{ name: 'VALORANT-Win64-Shipping.exe', os: 'win32', is_launcher: false }],
    });
    expect(t5.tier).toBe('tier5_anticheat_guarded');
    expect(t5.guardedAntiCheatServices).toContain('vgc');
  });

  it('classifies all 63 compiled V4 dossiers without errors', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'src', 'generated', 'v4-dossiers.json'), 'utf8')
    );
    const catalog = CompiledCatalogSchema.parse(raw);
    expect(catalog.totalDossiers).toBe(63);

    for (const dossier of catalog.dossiers) {
      const resolved = resolveStubExecutable({
        titleOrPackId: dossier.packId,
        fallbackExeNames: dossier.processNames,
      });
      expect(resolved.tier).not.toBe('tier4_ipc_only');
      expect(resolved.relativePath).toBeTruthy();
    }
  });
});
