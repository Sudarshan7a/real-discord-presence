import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import { DiscordIpcError } from '../shared/errors';
import type { IpcTraceEntry, SanitizedActivityPayload } from '../shared/types';
import {
  decodeDiscordFrames,
  DiscordIpcMessage,
  DiscordOpCode,
  encodeDiscordFrame,
  getDefaultDiscordPipePath,
} from './ipc-framing';

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export interface DiscordIpcOptions {
  pipePathResolver?: (index: number) => string;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
}

const MAX_TRACE_ENTRIES = 25;

export class HardenedDiscordIpc extends EventEmitter {
  private socket: net.Socket | null = null;
  private connectedClientId: string | null = null;
  private activePipeIndex = -1;
  private isReady = false;
  private pending = new Map<string, PendingRequest>();
  private pingTimer: NodeJS.Timeout | null = null;
  private connectionEpoch = 0;
  private readonly traceBuffer: IpcTraceEntry[] = [];
  private readonly handshakeTimeoutMs: number;
  private readonly requestTimeoutMs: number;
  private readonly pipePathResolver?: (index: number) => string;

  constructor(options: DiscordIpcOptions = {}) {
    super();
    this.pipePathResolver = options.pipePathResolver;
    this.handshakeTimeoutMs = options.handshakeTimeoutMs ?? 4500;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 4000;
  }

  public get connected(): boolean {
    return this.isReady && this.socket !== null && !this.socket.destroyed;
  }

  public get clientId(): string | null {
    return this.connectedClientId;
  }

  public get pipeIndex(): number {
    return this.activePipeIndex;
  }

  public getTrace(): IpcTraceEntry[] {
    return [...this.traceBuffer];
  }

  public async connect(
    clientId: string,
    preferredPipeIndex?: number | null,
    options: { strictPreferred?: boolean } = {}
  ): Promise<{ username?: string; pipeIndex: number }> {
    if (!/^\d{17,20}$/.test(clientId)) {
      throw new DiscordIpcError('INVALID_CLIENT_ID', `Invalid Discord Application ID: "${clientId}"`);
    }

    const hasPreferred =
      typeof preferredPipeIndex === 'number' &&
      Number.isInteger(preferredPipeIndex) &&
      preferredPipeIndex >= 0 &&
      preferredPipeIndex <= 9;

    if (
      this.connected &&
      this.connectedClientId === clientId &&
      (!hasPreferred || this.activePipeIndex === preferredPipeIndex)
    ) {
      return { pipeIndex: this.activePipeIndex };
    }

    const epoch = ++this.connectionEpoch;
    await this.closeCurrentSocket();

    if (epoch !== this.connectionEpoch) {
      throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
    }

    const candidates: number[] = hasPreferred
      ? options.strictPreferred
        ? [preferredPipeIndex]
        : [preferredPipeIndex, ...Array.from({ length: 10 }, (_, i) => i).filter((i) => i !== preferredPipeIndex)]
      : Array.from({ length: 10 }, (_, i) => i);

    let sawAccessDenied = false;
    let rejectedErr: DiscordIpcError | null = null;

    for (const index of candidates) {
      if (epoch !== this.connectionEpoch) {
        throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
      }

      const pipePath = this.getPipePath(index);
      try {
        const user = await this.tryConnectPipe(pipePath, clientId, epoch);
        if (epoch !== this.connectionEpoch) {
          await this.closeCurrentSocket();
          throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
        }
        this.connectedClientId = clientId;
        this.activePipeIndex = index;
        this.startKeepalive();
        return { username: user?.username, pipeIndex: index };
      } catch (err: unknown) {
        if (epoch !== this.connectionEpoch) {
          throw new DiscordIpcError('SOCKET_CLOSED', 'IPC connection superseded.');
        }
        if (err instanceof DiscordIpcError && err.code === 'RPC_REJECTED') {
          rejectedErr = err;
          break;
        }
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'EACCES' || code === 'EPERM') {
          sawAccessDenied = true;
        }
      }
    }

    if (rejectedErr) {
      throw rejectedErr;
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

  protected getPipePath(index: number): string {
    return this.pipePathResolver ? this.pipePathResolver(index) : getDefaultDiscordPipePath(index);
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
      }, this.handshakeTimeoutMs);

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
          this.writeFrame(DiscordOpCode.HANDSHAKE, { v: 1, client_id: clientId });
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
    let rxBuffer: Buffer = Buffer.alloc(0);

    socket.on('data', (chunk: Buffer) => {
      if (this.socket !== socket) return;
      rxBuffer = Buffer.concat([rxBuffer, chunk]);

      rxBuffer = decodeDiscordFrames(rxBuffer, (opcode, msg) => {
        this.recordTrace('in', opcode, msg);

        if (opcode === DiscordOpCode.PING) {
          try {
            this.writeFrame(DiscordOpCode.PONG, msg);
          } catch {
            socket.destroy();
          }
          return;
        }

        if (opcode === DiscordOpCode.CLOSE) {
          const reason = msg.message ?? 'Discord closed the IPC connection.';
          if (!handshaken) {
            onHandshakeErr(new DiscordIpcError('RPC_REJECTED', reason));
          }
          socket.destroy();
          return;
        }

        if (opcode === DiscordOpCode.FRAME) {
          if (!handshaken && msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            handshaken = true;
            onReady(msg.data);
            return;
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
      });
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

  public async setActivity(
    activity: SanitizedActivityPayload | null,
    options?: { pid?: number }
  ): Promise<number> {
    if (!this.connected) {
      throw new DiscordIpcError('SOCKET_CLOSED', 'Not connected to Discord.');
    }

    const startedAt = Date.now();
    const nonce = crypto.randomUUID();
    const pid = options?.pid && Number.isInteger(options.pid) && options.pid > 0 ? options.pid : process.pid;

    const response = await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new DiscordIpcError('HANDSHAKE_TIMEOUT', 'Discord did not acknowledge activity update.'));
      }, this.requestTimeoutMs);

      this.pending.set(nonce, { resolve, reject, timer });

      try {
        this.writeFrame(DiscordOpCode.FRAME, {
          cmd: 'SET_ACTIVITY',
          args: { pid, activity },
          nonce,
        });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(nonce);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    // Discord echoes the accepted activity (including its rejected/proxied assets)
    // in the SET_ACTIVITY reply; surface it so dropped images are never silent.
    this.emit('activityResponse', { sent: activity, response });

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
        this.writeFrame(DiscordOpCode.CLOSE, {});
      } catch {
        // Ignore write error on dead pipe
      }
    }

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
          this.writeFrame(DiscordOpCode.PING, { t: Date.now() });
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

  private writeFrame(opcode: DiscordOpCode, payload: unknown): void {
    if (!this.socket || this.socket.destroyed) {
      throw new DiscordIpcError('SOCKET_CLOSED', 'IPC socket unavailable.');
    }
    this.recordTrace('out', opcode, payload);
    this.socket.write(encodeDiscordFrame(opcode, payload));
  }

  private recordTrace(direction: 'out' | 'in', opcode: number, payload: unknown): void {
    const obj = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : null;
    this.traceBuffer.push({
      at: Date.now(),
      direction,
      opcode,
      cmd: typeof obj?.cmd === 'string' ? obj.cmd : undefined,
      evt: typeof obj?.evt === 'string' ? obj.evt : undefined,
      nonce: typeof obj?.nonce === 'string' ? obj.nonce : undefined,
      payload,
    });
    if (this.traceBuffer.length > MAX_TRACE_ENTRIES) {
      this.traceBuffer.splice(0, this.traceBuffer.length - MAX_TRACE_ENTRIES);
    }
  }
}
