import fsp from 'node:fs/promises';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

export interface RiotLockfileCreds {
  name: string;
  pid: number;
  port: number;
  password: string;
  protocol: string;
}

export interface RiotPresencePayload {
  sessionLoopState?: string;
  queueId?: string;
  map?: string;
  partySize?: number;
  maxPartySize?: number;
  playerRank?: string;
  score?: string;
}

export function defaultRiotLockfilePath(localAppData?: string): string {
  const base = localAppData ?? process.env['LOCALAPPDATA'] ?? path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'Riot Games', 'Riot Client', 'Config', 'lockfile');
}

export function parseLockfileContents(raw: string): RiotLockfileCreds | null {
  const parts = raw.trim().split(':');
  if (parts.length < 5) return null;
  const pid = Number(parts[1]);
  const port = Number(parts[2]);
  if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(port) || port <= 0 || port > 65535) {
    return null;
  }
  return {
    name: parts[0] ?? '',
    pid,
    port,
    password: parts[3] ?? '',
    protocol: parts[4] === 'http' ? 'http' : 'https',
  };
}

export async function readRiotLockfileReadOnly(lockfilePath = defaultRiotLockfilePath()): Promise<RiotLockfileCreds | null> {
  let handle: fsp.FileHandle | null = null;
  try {
    handle = await fsp.open(lockfilePath, 'r');
    const buf = await handle.readFile({ encoding: 'utf8' });
    return parseLockfileContents(buf);
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => {});
  }
}

export function fetchLocalRiotEndpoint(
  creds: RiotLockfileCreds,
  endpointPath: string
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
    const auth = Buffer.from(`riot:${creds.password}`).toString('base64');
    // Self-signed loopback Riot Client certificate scoped strictly to this single 127.0.0.1 request
    const agent = new https.Agent({ rejectUnauthorized: false });
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: creds.port,
        path: cleanPath,
        method: 'GET',
        headers: { Authorization: `Basic ${auth}` },
        agent,
        timeout: 2000,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          body += c;
        });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(body));
            } catch {
              resolve(null);
            }
          } else {
            reject(new Error(`Riot local API HTTP ${res.statusCode ?? 0}`));
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Riot local API timeout'));
    });
    req.end();
  });
}

export function decodeValorantPresenceBase64(privateB64: string): RiotPresencePayload {
  try {
    const json = JSON.parse(Buffer.from(privateB64, 'base64').toString('utf8')) as Record<string, unknown>;
    const allyScore = typeof json['partyOwnerMatchScoreAllyTeam'] === 'number' ? json['partyOwnerMatchScoreAllyTeam'] : null;
    const enemyScore = typeof json['partyOwnerMatchScoreEnemyTeam'] === 'number' ? json['partyOwnerMatchScoreEnemyTeam'] : null;
    return {
      sessionLoopState: typeof json['sessionLoopState'] === 'string' ? json['sessionLoopState'] : undefined,
      queueId: typeof json['queueId'] === 'string' ? json['queueId'] : undefined,
      map: typeof json['matchMap'] === 'string' ? json['matchMap'] : undefined,
      partySize: typeof json['partySize'] === 'number' ? json['partySize'] : undefined,
      maxPartySize: typeof json['maxPartySize'] === 'number' ? json['maxPartySize'] : undefined,
      score: allyScore !== null && enemyScore !== null ? `${allyScore}-${enemyScore}` : undefined,
    };
  } catch {
    return {};
  }
}
