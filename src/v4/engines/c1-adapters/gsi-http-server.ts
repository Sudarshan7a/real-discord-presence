import http from 'node:http';
import type { TelemetryBus } from '../../telemetry-bus';

export interface GsiServerOptions {
  port: number;
  packIdResolver?: (payload: Record<string, unknown>) => string;
}

const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function parseValveGsiPayload(
  payload: Record<string, unknown>
): { packId: string; fields: Record<string, unknown> } | null {
  const provider = payload['provider'] as Record<string, unknown> | undefined;
  const appId = Number(provider?.['appid'] ?? 0);
  const mapObj = payload['map'] as Record<string, unknown> | undefined;
  const playerObj = payload['player'] as Record<string, unknown> | undefined;

  if (appId === 730 || (mapObj && ('phase' in mapObj || 'team_ct' in mapObj))) {
    const ct = (mapObj?.['team_ct'] as Record<string, unknown> | undefined)?.['score'];
    const t = (mapObj?.['team_t'] as Record<string, unknown> | undefined)?.['score'];
    const score = typeof ct === 'number' && typeof t === 'number' ? `${ct}-${t}` : undefined;
    return {
      packId: 'counter-strike-2',
      fields: {
        mode: typeof mapObj?.['mode'] === 'string' ? mapObj['mode'] : 'Competitive',
        map: typeof mapObj?.['name'] === 'string' ? mapObj['name'] : undefined,
        phase: typeof mapObj?.['phase'] === 'string' ? mapObj['phase'] : undefined,
        score,
        activity: typeof playerObj?.['activity'] === 'string' ? playerObj['activity'] : undefined,
      },
    };
  }

  if (appId === 570 || (mapObj && ('game_state' in mapObj || 'clock_time' in mapObj))) {
    const hero = payload['hero'] as Record<string, unknown> | undefined;
    return {
      packId: 'dota-2',
      fields: {
        mode: typeof mapObj?.['game_state'] === 'string' ? mapObj['game_state'] : 'In Match',
        hero: typeof hero?.['name'] === 'string' ? hero['name'] : undefined,
        clockTime: typeof mapObj?.['clock_time'] === 'number' ? mapObj['clock_time'] : undefined,
      },
    };
  }

  return null;
}

export class GsiHttpServer {
  private server: http.Server | null = null;
  private boundPort: number | null = null;

  constructor(
    private readonly bus: TelemetryBus,
    private readonly opts: GsiServerOptions
  ) {}

  public async start(): Promise<number> {
    if (this.server && this.boundPort !== null) return this.boundPort;

    this.server = http.createServer((req, res) => {
      const remote = req.socket.remoteAddress ?? '';
      if (!LOOPBACK_ADDRS.has(remote)) {
        res.statusCode = 403;
        res.end('Forbidden: loopback only');
        return;
      }
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end('Method Not Allowed');
        return;
      }

      let body = '';
      let aborted = false;
      req.setEncoding('utf8');
      req.on('data', (chunk: string) => {
        body += chunk;
        if (body.length > 256 * 1024) {
          aborted = true;
          res.statusCode = 413;
          res.end('Payload Too Large');
          req.destroy();
        }
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          const normalized = parseValveGsiPayload(parsed);
          if (normalized) {
            const packId = this.opts.packIdResolver ? this.opts.packIdResolver(parsed) : normalized.packId;
            this.bus.publish({
              packId,
              channel: 'C1',
              tsMs: Date.now(),
              ttlMs: 15_000,
              source: 'c1-valve-gsi',
              fields: normalized.fields,
            });
          }
          res.statusCode = 200;
          res.end('ok');
        } catch {
          res.statusCode = 400;
          res.end('Invalid JSON');
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(this.opts.port, '127.0.0.1', () => {
        const addr = this.server!.address();
        this.boundPort = typeof addr === 'object' && addr ? addr.port : this.opts.port;
        resolve();
      });
    });

    return this.boundPort!;
  }

  public async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    this.boundPort = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}
