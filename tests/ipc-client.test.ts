import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HardenedDiscordIpc } from '../src/discord/ipc-client';

const activeServers: Array<{ server: net.Server; sockets: Set<net.Socket> }> = [];

function makeTestPipePath(id: string, index: number): string {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\gpe-test-${process.pid}-${id}-${index}`;
  }
  return path.join(os.tmpdir(), `gpe-test-${process.pid}-${id}-${index}.sock`);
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
    onCloseDelayMsByClientId?: Record<string, number>;
    onConnection?: (clientId: string, socket: net.Socket) => void;
  } = {}
): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<net.Socket>();
    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));

      let buf = Buffer.alloc(0);
      let currentClientId = '';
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
          };
          buf = buf.subarray(8 + len);

          if (opcode === 0) {
            currentClientId = body.client_id ?? '';
            options.onConnection?.(currentClientId, socket);
            const delay = options.handshakeDelayMsByClientId?.[currentClientId] ?? 0;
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
            if (delay > 0) {
              setTimeout(sendReady, delay);
            } else {
              sendReady();
            }
          } else if (opcode === 1 && body.cmd === 'SET_ACTIVITY') {
            socket.write(
              encodeFrame(1, {
                cmd: 'SET_ACTIVITY',
                nonce: body.nonce,
                data: {},
              })
            );
          } else if (opcode === 2) {
            const closeDelay = options.onCloseDelayMsByClientId?.[currentClientId] ?? 0;
            if (closeDelay > 0) {
              setTimeout(() => socket.end(), closeDelay);
            } else {
              socket.end();
            }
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

describe('HardenedDiscordIpc', () => {
  it('does not let a previous socket close event corrupt a new connection before READY', async () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const pipe0 = makeTestPipePath(id, 0);

    const client1 = '1555078804370890823';
    const client2 = '1247227126416146462';

    await startMockDiscordServer(pipe0, {
      handshakeDelayMsByClientId: {
        [client2]: 30,
      },
    });

    const ipc = new HardenedDiscordIpc();
    (ipc as unknown as { getPipePath: (i: number) => string }).getPipePath = (i: number) =>
      makeTestPipePath(id, i);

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
    const pipe0 = makeTestPipePath(id, 0);
    const client1 = '1555078804370890823';

    let serverSocket: net.Socket | null = null;
    await startMockDiscordServer(pipe0, {
      onConnection: (_cid, sock) => {
        serverSocket = sock;
      },
    });

    const ipc = new HardenedDiscordIpc();
    (ipc as unknown as { getPipePath: (i: number) => string }).getPipePath = (i: number) =>
      makeTestPipePath(id, i);

    const disconnected = new Promise<void>((resolve) => {
      ipc.once('disconnected', () => resolve());
    });

    try {
      await ipc.connect(client1);
      expect(ipc.connected).toBe(true);

      serverSocket!.destroy();
      await disconnected;
      expect(ipc.connected).toBe(false);
    } finally {
      await ipc.disconnect();
    }
  });
});
