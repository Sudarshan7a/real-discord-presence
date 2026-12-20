import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';
import type { FocusSignal } from '../../v4/audio/schemas';

export function generateValveGsiConfig(port = 3713, authToken = 'gpe_local_token'): string {
  return `"GamePresenceEmulator Integration"
{
  "uri" "http://127.0.0.1:${port}/gsi"
  "timeout" "5.0"
  "buffer" "0.1"
  "throttle" "0.5"
  "heartbeat" "30.0"
  "auth"
  {
    "token" "${authToken}"
  }
  "data"
  {
    "provider" "1"
    "map" "1"
    "round" "1"
    "player_id" "1"
    "player_state" "1"
    "player_match_stats" "1"
    "hero" "1"
  }
}
`;
}

export function installValveGsiConfig(cfgDir: string, port = 3713): string {
  fs.mkdirSync(cfgDir, { recursive: true });
  const target = path.join(cfgDir, 'gamestate_integration_gpe.cfg');
  fs.writeFileSync(target, generateValveGsiConfig(port), 'utf8');
  return target;
}

function normalizeCs2Map(raw?: string): string {
  if (!raw) return 'Mirage';
  const cleaned = raw.replace(/^de_/, '').replace(/^cs_/, '');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function normalizeDotaHero(raw?: string): string {
  if (!raw) return 'Invoker';
  return raw
    .replace(/^npc_dota_hero_/, '')
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export class ValveGsiDetector implements DetectorPlugin {
  public readonly id = 'cluster-a-valve-gsi';
  public readonly cluster = 'A_LOCAL_API' as const;
  public readonly gameIds = ['counter-strike-2', 'dota-2'];

  private server: http.Server | null = null;
  private boundPort = 0;
  private readonly latestStates = new Map<string, DetectedGameState>();
  private onFocusSignal?: (signal: FocusSignal) => void;

  constructor(private readonly port = 3713, onFocusSignal?: (signal: FocusSignal) => void) {
    this.onFocusSignal = onFocusSignal;
  }

  public setFocusSignalListener(listener?: (signal: FocusSignal) => void): void {
    this.onFocusSignal = listener;
  }

  public get listeningPort(): number {
    return this.boundPort;
  }

  public async start(): Promise<number> {
    if (this.server) return this.boundPort;
    const srv = http.createServer((req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405).end();
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      req.on('data', (c: Buffer) => {
        total += c.length;
        if (total <= 262_144) chunks.push(c);
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
          this.ingestPayload(body);
          res.writeHead(200).end('ok');
        } catch {
          res.writeHead(400).end('invalid json');
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      srv.once('error', reject);
      srv.listen(this.port, '127.0.0.1', () => {
        const addr = srv.address();
        this.boundPort = typeof addr === 'object' && addr ? addr.port : this.port;
        this.server = srv;
        resolve();
      });
    });
    return this.boundPort;
  }

  public ingestPayload(payload: Record<string, unknown>): DetectedGameState | null {
    const provider = (payload.provider as Record<string, unknown> | undefined) ?? {};
    const appid = Number(provider.appid);
    const now = Date.now();

    if (appid === 730) {
      const map = (payload.map as Record<string, unknown> | undefined) ?? {};
      const ct = (map.team_ct as Record<string, unknown> | undefined) ?? {};
      const t = (map.team_t as Record<string, unknown> | undefined) ?? {};
      const player = (payload.player as Record<string, unknown> | undefined) ?? {};
      const stats = (player.match_stats as Record<string, unknown> | undefined) ?? {};
      const mode = String(map.mode ?? 'competitive').toLowerCase();
      const activityId = mode.includes('wingman')
        ? 'wingman'
        : mode.includes('deathmatch')
          ? 'deathmatch'
          : 'premier';

      const state: DetectedGameState = {
        gameId: 'counter-strike-2',
        cluster: 'A_LOCAL_API',
        priority: 'DETECTOR_TIER_A',
        activityId,
        slots: {
          map: normalizeCs2Map(typeof map.name === 'string' ? map.name : undefined),
          score: `${Number(ct.score ?? 0)} - ${Number(t.score ?? 0)}`,
          side: typeof player.team === 'string' ? player.team : 'CT',
          kda: `${Number(stats.kills ?? 0)}/${Number(stats.deaths ?? 0)}/${Number(stats.assists ?? 0)}`,
        },
        confidence: 1,
        detectedAt: now,
        sourceLabel: 'Valve GSI (CS2)',
      };
      this.latestStates.set('counter-strike-2', state);
      this.emitCs2ClutchSignal(payload, player, now);
      return state;
    }

    if (appid === 570) {
      const hero = (payload.hero as Record<string, unknown> | undefined) ?? {};
      const map = (payload.map as Record<string, unknown> | undefined) ?? {};
      const player = (payload.player as Record<string, unknown> | undefined) ?? {};
      const gameState = String(map.game_state ?? '');
      const phase = gameState.includes('HERO_SELECTION')
        ? 'Hero Pick'
        : gameState.includes('PRE_GAME')
          ? 'Laning'
          : 'Mid Game';

      const state: DetectedGameState = {
        gameId: 'dota-2',
        cluster: 'A_LOCAL_API',
        priority: 'DETECTOR_TIER_A',
        activityId: 'ranked-all-pick',
        slots: {
          mode: 'Ranked All Pick',
          hero: normalizeDotaHero(typeof hero.name === 'string' ? hero.name : undefined),
          kda: `${Number(player.kills ?? 0)}/${Number(player.deaths ?? 0)}/${Number(player.assists ?? 0)}`,
          phase,
        },
        confidence: 1,
        detectedAt: now,
        sourceLabel: 'Valve GSI (Dota 2)',
      };
      this.latestStates.set('dota-2', state);
      return state;
    }

    return null;
  }

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    const cached = this.latestStates.get(pack.gameId);
    if (!cached) return null;
    if (Date.now() - cached.detectedAt > 60_000) return null;
    return cached;
  }

  public async dispose(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  private emitCs2ClutchSignal(
    payload: Record<string, unknown>,
    player: Record<string, unknown>,
    now: number
  ): void {
    if (!this.onFocusSignal) return;
    const allPlayers = payload.allplayers as Record<string, Record<string, unknown>> | undefined;
    const myTeam = typeof player.team === 'string' ? player.team.toUpperCase() : null;
    if (!allPlayers || (myTeam !== 'CT' && myTeam !== 'T')) return;

    let allyAlive = 0;
    let enemyAlive = 0;
    for (const entry of Object.values(allPlayers)) {
      const team = typeof entry?.team === 'string' ? entry.team.toUpperCase() : '';
      const pState = entry?.state as Record<string, unknown> | undefined;
      const health = Number(pState?.health ?? 0);
      if (health <= 0) continue;
      if (team === myTeam) allyAlive += 1;
      else if (team === 'CT' || team === 'T') enemyAlive += 1;
    }

    this.onFocusSignal({
      source: 'C1',
      packId: 'counter-strike-2',
      kind: 'clutch',
      allyAlive,
      enemyAlive,
      focused: true,
      tsMs: now,
    });
  }
}
