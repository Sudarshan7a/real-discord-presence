import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PresenceManager } from '../src/core/presence-manager';
import { LibraryStore } from '../src/games/library-store';

const tempDirs: string[] = [];
const activeServers: Array<{ server: net.Server; sockets: Set<net.Socket> }> = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-pm-'));
  tempDirs.push(dir);
  return dir;
}

function makeTestPipePath(id: string, index: number): string {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\gpe-pm-${process.pid}-${id}-${index}`;
  }
  return path.join(os.tmpdir(), `gpe-pm-${process.pid}-${id}-${index}.sock`);
}

function encodeFrame(opcode: number, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

function startMockDiscordServer(
  pipePath: string,
  options: {
    handshakeDelayMsByClientId?: Record<string, number>;
    clearDelayMs?: number;
  } = {}
): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<net.Socket>();
    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));

      let buf = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 8) {
          const opcode = buf.readUInt32LE(0);
          const len = buf.readUInt32LE(4);
          if (buf.length < 8 + len) break;
          const body = JSON.parse(buf.subarray(8, 8 + len).toString('utf8')) as {
            cmd?: string;
            nonce?: string;
            client_id?: string;
            args?: { activity?: unknown };
          };
          buf = buf.subarray(8 + len);

          if (opcode === 0) {
            const delay = (body.client_id && options.handshakeDelayMsByClientId?.[body.client_id]) ?? 0;
            const sendReady = () => {
              if (!socket.destroyed) {
                socket.write(
                  encodeFrame(1, {
                    cmd: 'DISPATCH',
                    evt: 'READY',
                    data: { user: { username: 'tester' } },
                  })
                );
              }
            };
            if (delay > 0) setTimeout(sendReady, delay);
            else sendReady();
          } else if (opcode === 1 && body.cmd === 'SET_ACTIVITY') {
            const isClear = body.args?.activity === null;
            const delay = isClear ? (options.clearDelayMs ?? 0) : 0;
            const sendAck = () => {
              if (!socket.destroyed) {
                socket.write(
                  encodeFrame(1, {
                    cmd: 'SET_ACTIVITY',
                    nonce: body.nonce,
                    data: {},
                  })
                );
              }
            };
            if (delay > 0) setTimeout(sendAck, delay);
            else sendAck();
          } else if (opcode === 2) {
            socket.end();
          }
        }
      });
    });

    server.on('error', reject);
    server.listen(pipePath, () => {
      activeServers.push({ server, sockets });
      resolve(server);
    });
  });
}

afterEach(async () => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
  await Promise.all(
    activeServers.splice(0).map(
      ({ server, sockets }) =>
        new Promise<void>((resolve) => {
          for (const s of sockets) s.destroy();
          server.close(() => resolve());
        })
    )
  );
});

describe('PresenceManager', () => {
  it('handles overlapping turnOff followed immediately by turnOn without clobbering the new session', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const pipe0 = makeTestPipePath(id, 0);
    await startMockDiscordServer(pipe0, { clearDelayMs: 30 });

    const store = new LibraryStore(makeTempDir());
    const game = store.addCustomGame({
      name: 'Petit Planet',
      clientId: '1555078804370890823',
      details: 'Exploring',
      state: 'Online',
    });

    const manager = new PresenceManager(store);
    (manager as unknown as { ipc: { getPipePath: (i: number) => string } }).ipc.getPipePath = (i: number) =>
      makeTestPipePath(id, i);

    try {
      await manager.turnOn({ gameId: game.id });
      expect(manager.getSnapshot().status).toBe('active');

      const offPromise = manager.turnOff();
      const onPromise = manager.turnOn({ gameId: game.id });
      await Promise.all([offPromise, onPromise]);

      const snap = manager.getSnapshot();
      expect(snap.status).toBe('active');
      expect(snap.activeGameId).toBe(game.id);
      expect(manager.getLogs().some((l) => l.level === 'error')).toBe(false);
    } finally {
      await manager.turnOff();
    }
  });

  it('switches directly between two games with different App IDs without SOCKET_CLOSED', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const pipe0 = makeTestPipePath(id, 0);
    const petitId = '1555078804370890823';
    const wuwaId = '1247227126416146462';

    await startMockDiscordServer(pipe0, {
      handshakeDelayMsByClientId: {
        [wuwaId]: 30,
      },
    });

    const store = new LibraryStore(makeTempDir());
    const petit = store.addCustomGame({
      name: 'Petit Planet',
      clientId: petitId,
      details: 'Exploring',
      state: 'Online',
    });
    const wuwa = store.addCustomGame({
      name: 'Wuthering Waves',
      clientId: wuwaId,
      details: 'Solaris-3',
      state: 'Exploring',
    });

    const manager = new PresenceManager(store);
    (manager as unknown as { ipc: { getPipePath: (i: number) => string } }).ipc.getPipePath = (i: number) =>
      makeTestPipePath(id, i);

    try {
      await manager.turnOn({ gameId: petit.id });
      const switched = await manager.turnOn({ gameId: wuwa.id });

      expect(switched.status).toBe('active');
      expect(switched.activeGameId).toBe(wuwa.id);
      expect(manager.getLogs().some((l) => l.level === 'error')).toBe(false);
    } finally {
      await manager.turnOff();
    }
  });
});
