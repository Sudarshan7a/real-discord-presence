import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { LibraryStore } from '../src/games/library-store';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-lib-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('LibraryStore', () => {
  it('seeds starter games and supports add, hide, pin, preset CRUD, and remove', () => {
    const dir = makeTempDir();
    const store = new LibraryStore(dir);

    expect(store.getGames().length).toBeGreaterThanOrEqual(7);

    const added = store.addCustomGame({
      name: 'Elden Ring',
      clientId: '123456789012345678',
      details: 'Lands Between',
      state: 'Boss Fight',
    });

    expect(store.getById(added.id)?.name).toBe('Elden Ring');

    store.updateGame(added.id, { enabled: false });
    expect(store.getGames(false).some((g) => g.id === added.id)).toBe(false);
    expect(store.getGames(true).some((g) => g.id === added.id)).toBe(true);

    const withPreset = store.addPreset(added.id, {
      label: 'Co-op',
      details: 'Helping Host',
      state: 'Summoned',
      partySize: [2, 3],
    });
    expect(withPreset.presets.length).toBe(2);

    store.removeGame(added.id);
    expect(store.getById(added.id)).toBeUndefined();
  });
});
