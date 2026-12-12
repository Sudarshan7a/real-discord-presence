import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DiscordOpCode, encodeDiscordFrame } from '../src/discord/ipc-framing';

export interface MockDiscordServerOptions {
  pipePath?: string;
  username?: string;
  userId?: string;
  splitChunks?: boolean;
  simulateSetActivityError?: { code?: number; message?: string } | null;
  handshakeDelayMsByClientId?: Record<string, number>;
  clearDelayMs?: number;
  onCloseDelayMsByClientId?: Record<string, number>;
  ignoreRequests?: boolean;
  onConnection?: (clientId: string, socket: net.Socket) => void;
}

export class MockDiscordIpcServer {
  public readonly pipePath: string;
  public readonly receivedActivities: unknown[] = [];
  public readonly receivedHandshakes: string[] = [];
  public pingCount = 0;
  private server: net.Server | null = null;
  private readonly sockets = new Set<net.Socket>();
  private readonly options: MockDiscordServerOptions;

  constructor(options: MockDiscordServerOptions = {}) {
    this.options = options;
    const id = crypto.randomUUID();
    this.pipePath =
      options.pipePath ??
      (process.platform === 'win32'
        ? `\\\\.\\pipe\\gpe-mock-${id}`
        : path.join(os.tmpdir(), `gpe-mock-${id}.sock`));
  }

  public start(): Promise<string> {
    return new Promise((resolve, reject) => {
      const server = net.createServer((socket) => {
        this.sockets.add(socket);
        socket.on('close', () => this.sockets.delete(socket));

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
              args?: { activity?: unknown };
            };
            buf = buf.subarray(8 + len);

            if (this.options.ignoreRequests && opcode !== DiscordOpCode.HANDSHAKE) {
              continue;
            }

            if (opcode === DiscordOpCode.HANDSHAKE) {
              currentClientId = body.client_id ?? '';
              this.receivedHandshakes.push(currentClientId);
              this.options.onConnection?.(currentClientId, socket);
              if (this.options.ignoreRequests) continue;

              const delay = this.options.handshakeDelayMsByClientId?.[currentClientId] ?? 0;
              const sendReady = () => {
                if (socket.destroyed) return;
                this.writePayload(socket, DiscordOpCode.FRAME, {
                  cmd: 'DISPATCH',
                  evt: 'READY',
                  data: {
                    user: {
                      id: this.options.userId ?? '1',
                      username: this.options.username ?? 'MockUser',
                    },
                  },
                });
              };
              if (delay > 0) setTimeout(sendReady, delay);
              else sendReady();
            } else if (opcode === DiscordOpCode.FRAME && body.cmd === 'SET_ACTIVITY') {
              this.receivedActivities.push(body.args?.activity ?? null);
              const isClear = body.args?.activity === null;
              const delay = isClear ? (this.options.clearDelayMs ?? 0) : 0;

              const sendReply = () => {
                if (socket.destroyed) return;
                if (this.options.simulateSetActivityError) {
                  this.writePayload(socket, DiscordOpCode.FRAME, {
                    cmd: 'SET_ACTIVITY',
                    evt: 'ERROR',
                    nonce: body.nonce,
                    data: {
                      code: this.options.simulateSetActivityError.code ?? 4000,
                      message:
                        this.options.simulateSetActivityError.message ?? 'Simulated RPC error',
                    },
                  });
                } else {
                  this.writePayload(socket, DiscordOpCode.FRAME, {
                    cmd: 'SET_ACTIVITY',
                    nonce: body.nonce,
                    data: {},
                  });
                }
              };

              if (delay > 0) setTimeout(sendReply, delay);
              else sendReply();
            } else if (opcode === DiscordOpCode.PING) {
              this.pingCount++;
              this.writePayload(socket, DiscordOpCode.PONG, body);
            } else if (opcode === DiscordOpCode.CLOSE) {
              const closeDelay = this.options.onCloseDelayMsByClientId?.[currentClientId] ?? 0;
              if (closeDelay > 0) setTimeout(() => socket.end(), closeDelay);
              else socket.end();
            }
          }
        });
      });

      server.on('error', reject);
      server.listen(this.pipePath, () => {
        this.server = server;
        resolve(this.pipePath);
      });
    });
  }

  public async stop(): Promise<void> {
    for (const socket of this.sockets) {
      socket.destroy();
    }
    this.sockets.clear();
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  private writePayload(socket: net.Socket, opcode: DiscordOpCode, payload: unknown): void {
    const frame = encodeDiscordFrame(opcode, payload);
    if (this.options.splitChunks && frame.length > 10) {
      const splitAt = Math.floor(frame.length / 2);
      socket.write(frame.subarray(0, splitAt));
      setTimeout(() => {
        if (!socket.destroyed) socket.write(frame.subarray(splitAt));
      }, 5);
    } else {
      socket.write(frame);
    }
  }
}
