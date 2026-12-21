import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import http, { type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';

export const BRIDGE_ID = 'game-presence-emulator';
export const DEFAULT_BRIDGE_PORTS: readonly number[] = [23210, 43210];
export const ALLOWED_DISCORD_ORIGINS = new Set([
  'https://discord.com',
  'https://ptb.discord.com',
  'https://canary.discord.com',
]);

export interface BridgeGamePayload {
  applicationId: string;
  name: string;
  exeName: string;
  exePath: string;
  steamAppId: string | null;
}

export type BridgeWireMessage =
  | {
      bridgeId: typeof BRIDGE_ID;
      type: 'SET_STATE';
      pid: number;
      startedAtMs: number;
      game: BridgeGamePayload;
      activity: Record<string, unknown> | null;
    }
  | {
      bridgeId: typeof BRIDGE_ID;
      type: 'CLEAR';
      pid: number;
      game: null;
      activity: null;
    };

export interface BridgeConnectionStatus {
  running: boolean;
  connected: boolean;
  clientCount: number;
  port: number | null;
  token: string;
}

export interface BridgePriorityConfigWire {
  priorityMode: 'merged' | 'top_priority' | 'exclusive';
  suppressedAppNames: readonly string[];
  priorityKeepaliveMs: number;
}

export interface ConsoleBridgeServerOptions {
  ports?: readonly number[];
  token?: string;
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isLoopbackAddr(addr: string | undefined): boolean {
  return addr === '127.0.0.1' || addr === '::ffff:127.0.0.1' || addr === '::1';
}

export class ConsoleBridgeServer extends EventEmitter {
  private readonly ports: readonly number[];
  private readonly token: string;
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private activePort: number | null = null;
  private readonly clients = new Set<WebSocket>();
  private lastPayload: BridgeWireMessage | null = null;
  private lastPriorityConfig: BridgePriorityConfigWire | null = null;
  private latestHookStatus: unknown = null;
  private lastRegisteredGamesResult: unknown = null;
  private voiceCapable = false;

  constructor(opts: ConsoleBridgeServerOptions = {}) {
    super();
    this.ports = opts.ports && opts.ports.length > 0 ? opts.ports : DEFAULT_BRIDGE_PORTS;
    this.token = opts.token && opts.token.length > 0 ? opts.token : crypto.randomBytes(24).toString('hex');
  }

  public isConnected(): boolean {
    return this.clients.size > 0;
  }

  public isVoiceCapable(): boolean {
    return this.clients.size > 0 && this.voiceCapable;
  }

  public sendRawJson(payload: object): void {
    const raw = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(raw);
        } catch {
          // Ignore send errors on closing sockets
        }
      }
    }
  }

  public setPriorityConfig(config: BridgePriorityConfigWire): void {
    this.lastPriorityConfig = {
      priorityMode: config.priorityMode,
      suppressedAppNames: [...config.suppressedAppNames],
      priorityKeepaliveMs: config.priorityKeepaliveMs,
    };
    this.sendRawJson({
      bridgeId: BRIDGE_ID,
      type: 'SET_PRIORITY_CONFIG',
      priority: this.lastPriorityConfig,
    });
  }

  public getPriorityConfig(): BridgePriorityConfigWire | null {
    return this.lastPriorityConfig ? { ...this.lastPriorityConfig } : null;
  }

  public getHookStatus(): unknown {
    return this.latestHookStatus;
  }

  public getLastRegisteredGamesResult(): unknown {
    return this.lastRegisteredGamesResult;
  }

  public getStatus(): BridgeConnectionStatus {
    return {
      running: this.httpServer !== null && this.activePort !== null,
      connected: this.clients.size > 0,
      clientCount: this.clients.size,
      port: this.activePort,
      token: this.token,
    };
  }

  public async start(): Promise<{ port: number; token: string }> {
    if (this.httpServer && this.activePort !== null) {
      return { port: this.activePort, token: this.token };
    }

    let lastError: unknown = new Error('No candidate port available for ConsoleBridgeServer');
    for (const candidatePort of this.ports) {
      try {
        const boundPort = await this.listenOnPort(candidatePort);
        this.activePort = boundPort;
        this.emitStatus();
        return { port: boundPort, token: this.token };
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        lastError = err;
        if (code !== 'EADDRINUSE' && code !== 'EACCES') {
          throw err;
        }
      }
    }
    throw lastError;
  }

  public publishState(msg: Omit<Extract<BridgeWireMessage, { type: 'SET_STATE' }>, 'bridgeId'>): void {
    const wire: BridgeWireMessage = { bridgeId: BRIDGE_ID, ...msg };
    this.lastPayload = wire;
    this.broadcast(wire);
  }

  public clearState(pid: number): void {
    this.lastPayload = null;
    this.broadcast({ bridgeId: BRIDGE_ID, type: 'CLEAR', pid, game: null, activity: null });
  }

  public async stop(): Promise<void> {
    this.lastPayload = null;
    for (const ws of this.clients) {
      try { ws.close(1000, 'Bridge shutting down'); } catch { ws.terminate(); }
    }
    this.clients.clear();

    const wss = this.wss;
    const srv = this.httpServer;
    this.wss = null;
    this.httpServer = null;
    this.activePort = null;

    if (wss) {
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    }
    if (srv) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    this.emitStatus();
  }

  private listenOnPort(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((_req, res) => {
        res.writeHead(404);
        res.end();
      });
      const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

      const onError = (err: Error) => {
        server.removeAllListeners();
        wss.close();
        reject(err);
      };

      server.once('error', onError);
      server.on('upgrade', (req, socket, head) => {
        this.handleUpgrade(req, socket, head, wss);
      });

      wss.on('connection', (ws) => {
        this.clients.add(ws);
        this.emitStatus();
        if (this.lastPayload) {
          try { ws.send(JSON.stringify(this.lastPayload)); } catch { /* ignore */ }
        }
        if (this.lastPriorityConfig) {
          try {
            ws.send(
              JSON.stringify({
                bridgeId: BRIDGE_ID,
                type: 'SET_PRIORITY_CONFIG',
                priority: this.lastPriorityConfig,
              }),
            );
          } catch { /* ignore */ }
        }
        ws.on('message', (data) => {
          const text = typeof data === 'string' ? data : data.toString('utf8');
          this.emit('clientMessage', text);
          try {
            const parsed = JSON.parse(text) as {
              type?: string;
              capable?: boolean;
              payload?: unknown;
            };
            if (parsed.type === 'voice:channelSnapshot' && typeof parsed.capable === 'boolean') {
              this.voiceCapable = parsed.capable;
              this.emitStatus();
            } else if (parsed.type === 'bridge:store_hook_status') {
              this.latestHookStatus = parsed.payload ?? null;
              this.emit('priorityHookStatus', this.latestHookStatus);
            } else if (parsed.type === 'bridge:registered_games_result') {
              this.lastRegisteredGamesResult = parsed.payload ?? null;
              this.emit('registeredGamesResult', this.lastRegisteredGamesResult);
            }
          } catch {
            // Ignore non-JSON inbound frame
          }
        });
        ws.on('close', () => {
          this.clients.delete(ws);
          if (this.clients.size === 0) this.voiceCapable = false;
          this.emitStatus();
        });
        ws.on('error', () => {
          this.clients.delete(ws);
          if (this.clients.size === 0) this.voiceCapable = false;
          this.emitStatus();
        });
      });

      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', onError);
        const addr = server.address();
        const boundPort = addr && typeof addr === 'object' ? addr.port : port;
        this.httpServer = server;
        this.wss = wss;
        resolve(boundPort);
      });
    });
  }

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, wss: WebSocketServer): void {
    const reject403 = () => {
      try { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); } catch { /* ignore */ }
      socket.destroy();
    };

    if (!isLoopbackAddr(req.socket.remoteAddress)) return reject403();
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (!ALLOWED_DISCORD_ORIGINS.has(origin)) return reject403();

    const expectedHost = `127.0.0.1:${this.activePort}`;
    if (req.headers.host !== expectedHost) return reject403();

    let providedToken = '';
    try {
      const parsed = new URL(req.url ?? '/', `http://${expectedHost}`);
      providedToken = parsed.searchParams.get('token') ?? '';
    } catch {
      return reject403();
    }
    if (!timingSafeTokenMatch(providedToken, this.token)) return reject403();

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  }

  private broadcast(msg: BridgeWireMessage): void {
    const raw = JSON.stringify(msg);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try { client.send(raw); } catch { /* ignore */ }
      }
    }
  }

  private emitStatus(): void {
    this.emit('statusChanged', this.getStatus());
  }
}
