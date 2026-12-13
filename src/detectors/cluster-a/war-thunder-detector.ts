import http from 'node:http';
import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';

interface WtIndicators {
  valid?: boolean;
  type?: string;
  army?: string;
  altitude_hour?: number;
}

interface WtState {
  valid?: boolean;
  'IAS, km/h'?: number;
  'altitude, m'?: number;
  'M'?: number;
}

interface WtMission {
  status?: string;
}

const ALLOWED_WT_PATHS = new Set(['/indicators', '/state', '/mission.json']);

export class WarThunderDetector implements DetectorPlugin {
  public readonly id = 'cluster-a-war-thunder';
  public readonly cluster = 'A_LOCAL_API' as const;
  public readonly gameIds = ['war-thunder'];

  constructor(private readonly baseUrl = 'http://127.0.0.1:8111') {}

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    if (pack.gameId !== 'war-thunder') return null;

    const [indicators, state, mission] = await Promise.all([
      this.fetchSelfJson<WtIndicators>('/indicators'),
      this.fetchSelfJson<WtState>('/state'),
      this.fetchSelfJson<WtMission>('/mission.json'),
    ]);

    if (!indicators?.valid && !state?.valid) return null;

    const vehicle = indicators?.type?.trim() || 'Combat Vehicle';
    const isAir = indicators?.army === 'air' || typeof state?.['IAS, km/h'] === 'number';
    const mode = isAir ? 'Air RB' : 'Ground RB';

    const alt = Math.round(state?.['altitude, m'] ?? indicators?.altitude_hour ?? 0);
    const ias = Math.round(state?.['IAS, km/h'] ?? 0);
    const telemetry = isAir ? `ALT ${alt}m · ${ias} km/h` : 'Ground Sortie';
    const statusTag = mission?.status === 'running' ? telemetry : 'Mission Briefing';

    return {
      gameId: 'war-thunder',
      cluster: 'A_LOCAL_API',
      priority: 'DETECTOR_TIER_A',
      activityId: 'sortie',
      slots: {
        vehicle,
        mode,
        telemetry: statusTag,
      },
      confidence: 1,
      detectedAt: Date.now(),
      sourceLabel: 'War Thunder Local Telemetry',
    };
  }

  private fetchSelfJson<T>(endpointPath: string): Promise<T | null> {
    // Hard invariant: allowlist-only self-telemetry endpoints (no tactical map feeds)
    if (!ALLOWED_WT_PATHS.has(endpointPath)) {
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      const url = new URL(endpointPath, this.baseUrl);
      if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
        resolve(null);
        return;
      }

      const req = http.get(url, { timeout: 1000 }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(null);
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as T);
          } catch {
            resolve(null);
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
      req.on('error', () => resolve(null));
    });
  }
}
