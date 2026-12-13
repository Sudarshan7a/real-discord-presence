import https from 'node:https';
import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';

interface RiotAllGameData {
  activePlayer?: { summonerName?: string; riotIdGameName?: string };
  allPlayers?: Array<{
    summonerName?: string;
    riotIdGameName?: string;
    championName?: string;
    scores?: { kills?: number; deaths?: number; assists?: number };
  }>;
  gameData?: { gameMode?: string; gameTime?: number };
}

function formatClock(seconds = 0): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class LolLiveClientDetector implements DetectorPlugin {
  public readonly id = 'cluster-a-lol-live-client';
  public readonly cluster = 'A_LOCAL_API' as const;
  public readonly gameIds = ['league-of-legends'];

  // Scoped strictly to local Riot Live Client TLS endpoint; never disables TLS globally
  private readonly localAgent = new https.Agent({ rejectUnauthorized: false });

  constructor(
    private readonly endpointUrl = 'https://127.0.0.1:2999/liveclientdata/allgamedata'
  ) {}

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    if (pack.gameId !== 'league-of-legends') return null;
    const data = await this.fetchJson();
    if (!data?.gameData) return null;

    const activeName =
      data.activePlayer?.summonerName ?? data.activePlayer?.riotIdGameName ?? '';
    const me = data.allPlayers?.find(
      (p) => p.summonerName === activeName || p.riotIdGameName === activeName
    ) ?? data.allPlayers?.[0];

    const rawMode = String(data.gameData.gameMode ?? 'CLASSIC').toUpperCase();
    const queue = rawMode === 'ARAM' ? 'ARAM' : 'Ranked Solo/Duo';
    const k = me?.scores?.kills ?? 0;
    const d = me?.scores?.deaths ?? 0;
    const a = me?.scores?.assists ?? 0;

    return {
      gameId: 'league-of-legends',
      cluster: 'A_LOCAL_API',
      priority: 'DETECTOR_TIER_A',
      activityId: 'summoners-rift',
      slots: {
        queue,
        champion: me?.championName ?? 'Ahri',
        kda: `${k}/${d}/${a}`,
        gameTime: formatClock(data.gameData.gameTime),
      },
      confidence: 1,
      detectedAt: Date.now(),
      sourceLabel: 'Riot Live Client API',
    };
  }

  private fetchJson(): Promise<RiotAllGameData | null> {
    return new Promise((resolve) => {
      const target = new URL(this.endpointUrl);
      if (target.hostname !== '127.0.0.1' && target.hostname !== 'localhost') {
        resolve(null);
        return;
      }

      const req = https.request(
        {
          hostname: target.hostname,
          port: Number(target.port || 2999),
          path: target.pathname + target.search,
          method: 'GET',
          agent: this.localAgent,
          timeout: 1500,
        },
        (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            resolve(null);
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            try {
              resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as RiotAllGameData);
            } catch {
              resolve(null);
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
      req.on('error', () => resolve(null));
      req.end();
    });
  }

  public dispose(): void {
    this.localAgent.destroy();
  }
}
