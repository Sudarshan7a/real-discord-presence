import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HardenedDiscordIpc } from '../src/discord/ipc-client';
import { DiscordOpCode, encodeDiscordFrame } from '../src/discord/ipc-framing';
import { discoverDiscordPipes } from '../src/discord/pipe-discovery';
import { DiscordIpcError } from '../src/shared/errors';
import { MockDiscordIpcServer } from './mock-discord-ipc';

const activeServers: MockDiscordIpcServer[] = [];

function makeTestPipePath(id: string, index: number): string {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\gpe-test-${process.pid}-${id}-${index}`;
  }
  return path.join(os.tmpdir(), `gpe-test-${process.pid}-${id}-${index}.sock`);
}

afterEach(async () => {
  await Promise.all(activeServers.splice(0).map((s) => s.stop()));
});

describe('HardenedDiscordIpc', () => {
  it('connects, reassembles chunked frames, ACKs SET_ACTIVITY, and records trace', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      splitChunks: true,
      username: 'MockUser',
    });
    await server.start();
    activeServers.push(server);

    const ipc = new HardenedDiscordIpc({
      pipePathResolver: (i) => makeTestPipePath(id, i),
    });

    try {
      const info = await ipc.connect('1555078804370890823');
      expect(info).toEqual({ username: 'MockUser', pipeIndex: 0 });

      const ackMs = await ipc.setActivity({
        type: 2,
        status_display_type: 2,
        details: 'Listening to OST',
        details_url: 'https://example.com',
      });
      expect(ackMs).toBeTypeOf('number');

      const trace = ipc.getTrace();
      expect(trace.some((t) => t.direction === 'out' && t.cmd === 'SET_ACTIVITY')).toBe(true);
      expect(trace.some((t) => t.direction === 'in' && t.evt === 'READY')).toBe(true);
    } finally {
      await ipc.disconnect();
    }
  });

  it('rejects SET_ACTIVITY when Discord returns an ERROR frame', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      simulateSetActivityError: { code: 4000, message: 'Invalid payload' },
    });
    await server.start();
    activeServers.push(server);

    const ipc = new HardenedDiscordIpc({
      pipePathResolver: (i) => makeTestPipePath(id, i),
    });

    try {
      await ipc.connect('1555078804370890823');
      await expect(ipc.setActivity({ type: 0, details: 'Bad' })).rejects.toMatchObject({
        code: 'RPC_REJECTED',
      });
    } finally {
      await ipc.disconnect();
    }
  });

  it('responds to PING with PONG and times out stalled requests', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let serverSocket: net.Socket | null = null;
    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      onConnection: (_cid, sock) => {
        serverSocket = sock;
      },
    });
    await server.start();
    activeServers.push(server);

    const ipc = new HardenedDiscordIpc({
      pipePathResolver: (i) => makeTestPipePath(id, i),
      requestTimeoutMs: 80,
    });

    try {
      await ipc.connect('1555078804370890823');
      const pongPromise = new Promise<void>((resolve) => {
        let buf = Buffer.alloc(0);
        serverSocket!.on('data', (chunk) => {
          buf = Buffer.concat([buf, chunk]);
          while (buf.length >= 8) {
            const opcode = buf.readUInt32LE(0);
            const len = buf.readUInt32LE(4);
            if (buf.length < 8 + len) break;
            buf = buf.subarray(8 + len);
            if (opcode === DiscordOpCode.PONG) resolve();
          }
        });
      });

      serverSocket!.write(encodeDiscordFrame(DiscordOpCode.PING, { t: 123 }));
      await pongPromise;

      // Replace server with silent socket behavior by ignoring subsequent frames
      serverSocket!.removeAllListeners('data');
      await expect(ipc.setActivity({ type: 0, details: 'Will timeout' })).rejects.toBeInstanceOf(
        DiscordIpcError
      );
    } finally {
      await ipc.disconnect();
    }
  });

  it('prefers pinned pipe index and supports multi-pipe discovery', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const s0 = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      username: 'StableUser',
      userId: '10',
    });
    const s2 = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 2),
      username: 'CanaryUser',
      userId: '20',
    });
    await Promise.all([s0.start(), s2.start()]);
    activeServers.push(s0, s2);

    const resolver = (i: number) => makeTestPipePath(id, i);
    const pipes = await discoverDiscordPipes('1555078804370890823', { pipePathResolver: resolver });
    expect(pipes).toEqual([
      { pipeIndex: 0, status: 'available', username: 'StableUser', userId: '10' },
      { pipeIndex: 2, status: 'available', username: 'CanaryUser', userId: '20' },
    ]);

    const ipc = new HardenedDiscordIpc({ pipePathResolver: resolver });
    try {
      const info = await ipc.connect('1555078804370890823', 2);
      expect(info.pipeIndex).toBe(2);
      expect(info.username).toBe('CanaryUser');
    } finally {
      await ipc.disconnect();
    }
  });

  it('does not let a previous socket close event corrupt a new connection before READY', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const client1 = '1555078804370890823';
    const client2 = '1247227126416146462';

    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      handshakeDelayMsByClientId: { [client2]: 30 },
    });
    await server.start();
    activeServers.push(server);

    const ipc = new HardenedDiscordIpc({
      pipePathResolver: (i) => makeTestPipePath(id, i),
    });

    let disconnectedEvents = 0;
    ipc.on('disconnected', () => {
      disconnectedEvents++;
    });

    try {
      await ipc.connect(client1);
      await ipc.setActivity({ type: 0, details: 'In Lobby' });

      await ipc.connect(client2);
      await expect(ipc.setActivity({ type: 0, details: 'Exploring' })).resolves.toBeTypeOf('number');
      expect(disconnectedEvents).toBe(0);
    } finally {
      await ipc.disconnect();
    }
  });

  it('emits disconnected when the active socket drops unexpectedly after READY', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let serverSocket: net.Socket | null = null;
    const server = new MockDiscordIpcServer({
      pipePath: makeTestPipePath(id, 0),
      onConnection: (_cid, sock) => {
        serverSocket = sock;
      },
    });
    await server.start();
    activeServers.push(server);

    const ipc = new HardenedDiscordIpc({
      pipePathResolver: (i) => makeTestPipePath(id, i),
    });

    const disconnected = new Promise<void>((resolve) => {
      ipc.once('disconnected', () => resolve());
    });

    try {
      await ipc.connect('1555078804370890823');
      expect(ipc.connected).toBe(true);

      serverSocket!.destroy();
      await disconnected;
      expect(ipc.connected).toBe(false);
    } finally {
      await ipc.disconnect();
    }
  });
});
