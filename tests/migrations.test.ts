import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StructuredLogger } from '../src/core/logger';
import { LibraryStore } from '../src/games/library-store';
import { SavedGameSchema } from '../src/games/schema';
import { CURRENT_LIBRARY_SCHEMA_VERSION, readAndMigrateLibrary } from '../src/storage/migrations';
import type { SavedGame } from '../src/shared/types';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-mig-'));
  tempDirs.push(dir);
  return dir;
}

function makeSampleGame(overrides: Partial<SavedGame> = {}): SavedGame {
  return {
    id: 'wuthering-waves',
    clientId: '124123456789012345',
    name: 'Wuthering Waves',
    iconUrl: null,
    source: 'catalog',
    enabled: true,
    pinned: true,
    presets: [
      {
        id: 'default',
        label: 'Default',
        details: 'Exploring Solaris-3',
        state: 'In Game',
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Storage V1 -> V2 migrations and recovery', () => {
  it('backs up V1 bare array to library.v1.bak.json and migrates to V2 envelope', () => {
    const dir = makeTempDir();
    const libraryPath = path.join(dir, 'library.json');
    const v1Games = [makeSampleGame()];
    const rawV1 = JSON.stringify(v1Games, null, 2);
    fs.writeFileSync(libraryPath, rawV1, 'utf8');

    const store = new LibraryStore(dir);
    expect(store.getGames()).toHaveLength(1);
    expect(store.getById('wuthering-waves')?.name).toBe('Wuthering Waves');

    const v1BackupPath = path.join(dir, 'library.v1.bak.json');
    expect(fs.existsSync(v1BackupPath)).toBe(true);
    expect(fs.readFileSync(v1BackupPath, 'utf8')).toBe(rawV1);

    const migrated = JSON.parse(fs.readFileSync(libraryPath, 'utf8')) as {
      schemaVersion: number;
      updatedAt: number;
      data: SavedGame[];
    };
    expect(migrated.schemaVersion).toBe(CURRENT_LIBRARY_SCHEMA_VERSION);
    expect(typeof migrated.updatedAt).toBe('number');
    expect(migrated.data).toHaveLength(1);
    expect(migrated.data[0]?.id).toBe('wuthering-waves');
  });

  it('does not overwrite an existing library.v1.bak.json file', () => {
    const dir = makeTempDir();
    const libraryPath = path.join(dir, 'library.json');
    const v1BackupPath = path.join(dir, 'library.v1.bak.json');

    fs.writeFileSync(v1BackupPath, JSON.stringify([makeSampleGame({ name: 'Original Backup' })]), 'utf8');
    fs.writeFileSync(libraryPath, JSON.stringify([makeSampleGame({ name: 'Current V1' })]), 'utf8');

    const migrated = readAndMigrateLibrary(libraryPath, SavedGameSchema);
    expect(migrated?.[0]?.name).toBe('Current V1');

    const preservedBackup = JSON.parse(fs.readFileSync(v1BackupPath, 'utf8')) as SavedGame[];
    expect(preservedBackup[0]?.name).toBe('Original Backup');
  });

  it('preserves corrupt library.json and recovers from .bak', () => {
    const dir = makeTempDir();
    const libraryPath = path.join(dir, 'library.json');
    const bakPath = `${libraryPath}.bak`;

    fs.writeFileSync(libraryPath, '{ invalid json !!!', 'utf8');
    fs.writeFileSync(
      bakPath,
      JSON.stringify({
        schemaVersion: 2,
        updatedAt: 1000,
        data: [makeSampleGame({ id: 'recovered-game', name: 'Recovered Game' })],
      }),
      'utf8'
    );

    const store = new LibraryStore(dir);
    expect(store.getById('recovered-game')?.name).toBe('Recovered Game');

    const corruptFiles = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith('library.corrupt-') && name.endsWith('.json'));
    expect(corruptFiles.length).toBe(1);
    expect(fs.readFileSync(path.join(dir, corruptFiles[0]!), 'utf8')).toBe('{ invalid json !!!');
  });

  it('recovers from library.v1.bak.json when primary and .bak are corrupt', () => {
    const dir = makeTempDir();
    const libraryPath = path.join(dir, 'library.json');
    const bakPath = `${libraryPath}.bak`;
    const v1BackupPath = path.join(dir, 'library.v1.bak.json');

    fs.writeFileSync(libraryPath, JSON.stringify({ schemaVersion: 2, data: 'not-an-array' }), 'utf8');
    fs.writeFileSync(bakPath, 'broken', 'utf8');
    fs.writeFileSync(
      v1BackupPath,
      JSON.stringify([makeSampleGame({ id: 'v1-rescued', name: 'V1 Rescued' })]),
      'utf8'
    );

    const store = new LibraryStore(dir);
    expect(store.getById('v1-rescued')?.name).toBe('V1 Rescued');

    const corruptFiles = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith('library.corrupt-') && name.endsWith('.json'));
    expect(corruptFiles.length).toBe(1);
  });

  it('preserves corrupt file even when no backups exist and falls back to starter games', () => {
    const dir = makeTempDir();
    const libraryPath = path.join(dir, 'library.json');
    fs.writeFileSync(libraryPath, 'not valid json', 'utf8');

    const store = new LibraryStore(dir);
    expect(store.getGames().length).toBeGreaterThanOrEqual(7);

    const corruptFiles = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith('library.corrupt-') && name.endsWith('.json'));
    expect(corruptFiles.length).toBe(1);
  });
});

describe('StructuredLogger', () => {
  it('retains a 100-entry ring buffer and rotates app.log to app.prev.log on size cap', () => {
    const dir = makeTempDir();
    const logger = new StructuredLogger(dir, { maxFileBytes: 400 });

    for (let i = 0; i < 120; i++) {
      logger.info('test', `entry-${i}`, { idx: i });
    }

    const entries = logger.getEntries();
    expect(entries).toHaveLength(100);
    expect(entries[0]?.message).toBe('entry-20');
    expect(entries[99]?.message).toBe('entry-119');

    const logPath = logger.getLogPath();
    const prevPath = path.join(dir, 'logs', 'app.prev.log');
    expect(fs.existsSync(logPath)).toBe(true);
    expect(fs.existsSync(prevPath)).toBe(true);

    const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n');
    expect(lines.length).toBeGreaterThan(0);
    const lastParsed = JSON.parse(lines[lines.length - 1]!) as { scope: string; message: string };
    expect(lastParsed.scope).toBe('test');
    expect(lastParsed.message).toBe('entry-119');
  });
});
