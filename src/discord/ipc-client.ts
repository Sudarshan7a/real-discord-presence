import net from 'node:net';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { DiscordIpcError } from '../shared/errors';
import { SanitizedActivityPayload } from '../shared/types';

enum OpCode {
  HANDSHAKE = 0,
  FRAME = 1,
  CLOSE = 2,
  PING = 3,
  PONG = 4,
}

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface DiscordIpcMessage {
  cmd?: string;
  evt?: string;
  nonce?: string;
  message?: string;
  data?: {
    user?: { username?: string };
    message?: string;
    code?: number;
  };
}

export class HardenedDiscordIpc extends EventEmitter {
  private socket: net.Socket | null = null;
  private connectedClientId: string | null = null;
  private activePipeIndex = -1;
  private isReady = false;
  private pending = new Map<string, PendingRequest>();
  private pingTimer: NodeJS.Timeout | null = null;
  private connectionEpoch = 0;

  public get connected(): boolean {
    return this.isReady && this.socket !== null && !this.socket.destroyed;
  }

  public get clientId(): string | null {
    return this.connectedClientId;
  }

  public get pipeIndex(): number {
    return this.activePipeIndex;
  }

  public async connect(clientId: string): Promise<{ username?: string; pipeIndex: number }> {
    if (!/^\d{17,20}$/.test(clientId)) {
      throw new DiscordIpcError('INVALID_CLIENT_ID', `Invalid Discord Application ID: "${clientId}"`);
    }

    if (this.connected && this.connectedClientId === clientId) {
      return { pipeIndex: this.activePipeIndex };
    }

    const epoch = ++this.connectionEpoch;
    await this.closeCurrentSocket();

    if (epoch !== this.connectionEpoch) {
      throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
    }

    let sawAccessDenied = false;

    for (let i = 0; i < 10; i++) {
      if (epoch !== this.connectionEpoch) {
        throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
      }

      const pipePath = this.getPipePath(i);
      try {
        const user = await this.tryConnectPipe(pipePath, clientId, epoch);
        if (epoch !== this.connectionEpoch) {
          await this.closeCurrentSocket();
          throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
        }
        this.connectedClientId = clientId;
        this.activePipeIndex = i;
        this.startKeepalive();
        return { username: user?.username, pipeIndex: i };
      } catch (err: unknown) {
        if (epoch !== this.connectionEpoch) {
          throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
        }
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'EACCES' || code === 'EPERM') {
          sawAccessDenied = true;
        }
      }
    }

    if (sawAccessDenied) {
      throw new DiscordIpcError(
        'ADMIN_PERMISSION_MISMATCH',
        'Discord is running as Administrator. Restart Discord normally or run this launcher as Administrator.'
      );
    }

    throw new DiscordIpcError(
      'DISCORD_NOT_RUNNING',
      'Discord Desktop was not detected. Open the Discord desktop app (not browser) and try again.'
    );
  }

  private getPipePath(index: number): string {
    if (process.platform === 'win32') {
      return `\\\\.\\pipe\\discord-ipc-${index}`;
    }
    const base =
      process.env.XDG_RUNTIME_DIR ??
      process.env.TMPDIR ??
      process.env.TMP ??
      process.env.TEMP ??
      '/tmp';
    return `${base}/discord-ipc-${index}`;
  }

  private tryConnectPipe(
    pipePath: string,
    clientId: string,
    epoch: number
  ): Promise<{ username?: string } | undefined> {
    return new Promise((resolve, reject) => {
      const socket = net.connect(pipePath);
      let settled = false;

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (this.socket === socket) {
          this.cleanupSocketState();
        }
        socket.destroy();
        reject(err);
      };

      const timeout = setTimeout(() => {
        finishReject(new DiscordIpcError('HANDSHAKE_TIMEOUT', `Timed out waiting for Discord on ${pipePath}`));
      }, 1500);

      const onPreConnectError = (err: Error) => finishReject(err);
      socket.once('error', onPreConnectError);

      socket.once('connect', () => {
        socket.removeListener('error', onPreConnectError);
        if (epoch !== this.connectionEpoch) {
          finishReject(new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.'));
          return;
        }

        this.socket = socket;

        this.attachListeners(
          socket,
          (readyData) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            if (this.socket !== socket || epoch !== this.connectionEpoch) {
              socket.destroy();
              reject(new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.'));
              return;
            }
            this.isReady = true;
            resolve(readyData?.user);
          },
          (err) => finishReject(err)
        );

        try {
          this.writeFrame(OpCode.HANDSHAKE, { v: 1, client_id: clientId });
        } catch (err) {
          finishReject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });
  }

  private attachListeners(
    socket: net.Socket,
    onReady: (data: DiscordIpcMessage['data']) => void,
    onHandshakeErr: (err: Error) => void
  ): void {
    let handshaken = false;
    let rxBuffer = Buffer.alloc(0);

    socket.on('data', (chunk: Buffer) => {
      if (this.socket !== socket) return;
      rxBuffer = Buffer.concat([rxBuffer, chunk]);

      while (rxBuffer.length >= 8) {
        const opcode = rxBuffer.readUInt32LE(0);
        const len = rxBuffer.readUInt32LE(4);
        if (rxBuffer.length < 8 + len) break;

        const bodyText = rxBuffer.subarray(8, 8 + len).toString('utf8');
        rxBuffer = rxBuffer.subarray(8 + len);

        let msg: DiscordIpcMessage;
        try {
          msg = JSON.parse(bodyText) as DiscordIpcMessage;
        } catch {
          continue;
        }

        if (opcode === OpCode.PING) {
          try {
            this.writeFrame(OpCode.PONG, msg);
          } catch {
            socket.destroy();
          }
          continue;
        }

        if (opcode === OpCode.CLOSE) {
          const reason = msg.message ?? 'Discord closed the IPC connection.';
          if (!handshaken) {
            onHandshakeErr(new DiscordIpcError('RPC_REJECTED', reason));
          }
          socket.destroy();
          return;
        }

        if (opcode === OpCode.FRAME) {
          if (!handshaken && msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            handshaken = true;
            onReady(msg.data);
            continue;
          }

          if (msg.nonce && this.pending.has(msg.nonce)) {
            const req = this.pending.get(msg.nonce)!;
            clearTimeout(req.timer);
            this.pending.delete(msg.nonce);

            if (msg.evt === 'ERROR') {
              req.reject(
                new DiscordIpcError(
                  'RPC_REJECTED',
                  msg.data?.message ?? `Discord RPC error (${msg.data?.code ?? 'unknown'})`
                )
              );
            } else {
              req.resolve(msg.data);
            }
          }
        }
      }
    });

    socket.on('close', () => {
      if (!handshaken) {
        onHandshakeErr(new DiscordIpcError('SOCKET_CLOSED', 'IPC connection closed during handshake.'));
      }
      if (this.socket !== socket) return;
      const wasReady = this.isReady;
      this.cleanupSocketState();
      if (wasReady) this.emit('disconnected');
    });

    socket.on('error', (err) => {
      if (!handshaken) {
        onHandshakeErr(err);
      } else if (this.socket === socket) {
        this.emit('error', err);
      }
    });
  }

  public async setActivity(activity: SanitizedActivityPayload | null): Promise<number> {
    if (!this.connected) {
      throw new DiscordIpcError('SOCKET_CLOSED', 'Not connected to Discord.');
    }

    const startedAt = Date.now();
    const nonce = crypto.randomUUID();

    await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new DiscordIpcError('HANDSHAKE_TIMEOUT', 'Discord did not acknowledge activity update.'));
      }, 4000);

      this.pending.set(nonce, { resolve, reject, timer });

      try {
        this.writeFrame(OpCode.FRAME, {
          cmd: 'SET_ACTIVITY',
          args: { pid: process.pid, activity },
          nonce,
        });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(nonce);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return Date.now() - startedAt;
  }

  public async disconnect(): Promise<void> {
    this.connectionEpoch++;
    await this.closeCurrentSocket();
  }

  private async closeCurrentSocket(): Promise<void> {
    const sock = this.socket;
    if (sock && !sock.destroyed) {
      try {
        this.writeFrame(OpCode.CLOSE, {});
      } catch {
        // Ignore write error on dead pipe
      }
    }

    // Clear state before destroying so sock's async 'close' never mutates a newer connection
    this.cleanupSocketState();

    if (!sock || sock.destroyed) return;

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        sock.removeListener('close', finish);
        resolve();
      };
      const timer = setTimeout(finish, 100);
      timer.unref();
      sock.once('close', finish);
      sock.destroy();
    });
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.pingTimer = setInterval(() => {
      if (this.connected) {
        try {
          this.writeFrame(OpCode.PING, { t: Date.now() });
        } catch {
          this.socket?.destroy();
        }
      }
    }, 30_000);
    this.pingTimer.unref();
  }

  private stopKeepalive(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private cleanupSocketState(): void {
    this.stopKeepalive();
    this.isReady = false;
    this.socket = null;
    this.connectedClientId = null;
    this.activePipeIndex = -1;

    for (const [, req] of this.pending) {
      clearTimeout(req.timer);
      req.reject(new DiscordIpcError('SOCKET_CLOSED', 'IPC connection closed before reply.'));
    }
    this.pending.clear();
  }

  private writeFrame(opcode: OpCode, payload: unknown): void {
    if (!this.socket || this.socket.destroyed) {
      throw new DiscordIpcError('SOCKET_CLOSED', 'IPC socket unavailable.');
    }
    const json = Buffer.from(JSON.stringify(payload), 'utf8');
    const header = Buffer.alloc(8);
    header.writeUInt32LE(opcode, 0);
    header.writeUInt32LE(json.length, 4);
    this.socket.write(Buffer.concat([header, json]));
  }
}
