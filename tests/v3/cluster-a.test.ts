import { execFileSync } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PackRegistry } from '../../src/core/pack-registry';
import {
  createClusterADetectors,
  LolLiveClientDetector,
  UdpTelemetryDetector,
  ValveGsiDetector,
  WarThunderDetector,
} from '../../src/detectors/cluster-a';
import { installValveGsiConfig } from '../../src/detectors/cluster-a/valve-gsi-detector';

const ROOT = path.resolve(__dirname, '../..');
const tempDirs: string[] = [];
const cleanups: Array<() => Promise<void> | void> = [];

function loadAllPacks() {
  const registry = new PackRegistry({
    curatedPacksDir: path.join(ROOT, 'packs/core'),
    expansionPacksDir: path.join(ROOT, 'packs/expansion'),
  });
  registry.loadCategoryBundle('fps-shooters');
  registry.loadCategoryBundle('moba-strategy');
  registry.loadCategoryBundle('crime-racing-sports');
  return registry;
}

afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
  for (const d of tempDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('Phase V3-05: Cluster A Local APIs (6 Games)', () => {
  it('parses CS2 & Dota 2 Valve GSI HTTP POST payloads and writes .cfg helper', async () => {
    const registry = loadAllPacks();
    const detector = new ValveGsiDetector(0);
    const port = await detector.start();
    cleanups.push(() => detector.dispose());

    const postJson = (body: unknown) =>
      new Promise<void>((resolve, reject) => {
        const raw = JSON.stringify(body);
        const req = http.request(
          { hostname: '127.0.0.1', port, path: '/gsi', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } },
          (res) => {
            res.resume();
            resolve();
          }
        );
        req.on('error', reject);
        req.end(raw);
      });

    await postJson({
      provider: { appid: 730 },
      map: { name: 'de_mirage', mode: 'competitive', team_ct: { score: 10 }, team_t: { score: 8 } },
      player: { team: 'CT', match_stats: { kills: 18, deaths: 11, assists: 4 } },
    });
    const cs2 = await detector.poll(registry.resolveByGameId('counter-strike-2')!.pack);
    expect(cs2?.slots.map).toBe('Mirage');
    expect(cs2?.slots.score).toBe('10 - 8');

    await postJson({
      provider: { appid: 570 },
      hero: { name: 'npc_dota_hero_crystal_maiden' },
      map: { game_state: 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS' },
      player: { kills: 3, deaths: 2, assists: 19 },
    });
    const dota = await detector.poll(registry.resolveByGameId('dota-2')!.pack);
    expect(dota?.slots.hero).toBe('Crystal Maiden');
    expect(dota?.slots.kda).toBe('3/2/19');

    const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-gsi-'));
    tempDirs.push(cfgDir);
    const cfgPath = installValveGsiConfig(cfgDir, 3713);
    expect(fs.readFileSync(cfgPath, 'utf8')).toContain('http://127.0.0.1:3713/gsi');
  });

  it('polls League of Legends local self-signed HTTPS without touching global TLS settings', async () => {
    const registry = loadAllPacks();
    const certDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-cert-'));
    tempDirs.push(certDir);

    let serverPort = 0;
    let mockAvailable = false;
    try {
      // Generate ephemeral self-signed keypair via openssl if installed, else skip HTTPS socket check gracefully
      execFileSync('openssl', [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', path.join(certDir, 'key.pem'),
        '-out', path.join(certDir, 'cert.pem'),
        '-days', '1', '-subj', '/CN=127.0.0.1',
      ], { stdio: 'ignore' });
      mockAvailable = true;
    } catch {
      mockAvailable = false;
    }

    if (mockAvailable) {
      const server = https.createServer(
        {
          key: fs.readFileSync(path.join(certDir, 'key.pem')),
          cert: fs.readFileSync(path.join(certDir, 'cert.pem')),
        },
        (_req, res) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              activePlayer: { summonerName: 'Tester#NA1' },
              allPlayers: [{ summonerName: 'Tester#NA1', championName: 'Ahri', scores: { kills: 7, deaths: 1, assists: 9 } }],
              gameData: { gameMode: 'CLASSIC', gameTime: 925 },
            })
          );
        }
      );
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      serverPort = (server.address() as { port: number }).port;
      cleanups.push(() => new Promise<void>((r) => server.close(() => r())));

      const lol = new LolLiveClientDetector(`https://127.0.0.1:${serverPort}/liveclientdata/allgamedata`);
      cleanups.push(() => lol.dispose());
      const state = await lol.poll(registry.resolveByGameId('league-of-legends')!.pack);
      expect(state?.slots.champion).toBe('Ahri');
      expect(state?.slots.kda).toBe('7/1/9');
      expect(state?.slots.gameTime).toBe('15:25');
      expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();
    } else {
      const lol = new LolLiveClientDetector('https://127.0.0.1:65432/liveclientdata/allgamedata');
      cleanups.push(() => lol.dispose());
      expect(await lol.poll(registry.resolveByGameId('league-of-legends')!.pack)).toBeNull();
    }
  });

  it('polls War Thunder self telemetry only and strictly avoids /map_obj.json', async () => {
    const registry = loadAllPacks();
    const requestedPaths: string[] = [];
    const server = http.createServer((req, res) => {
      requestedPaths.push(req.url ?? '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url === '/indicators') {
        res.end(JSON.stringify({ valid: true, type: 'F-16C', army: 'air', altitude_hour: 4100 }));
      } else if (req.url === '/state') {
        res.end(JSON.stringify({ valid: true, 'IAS, km/h': 960, 'altitude, m': 4150 }));
      } else {
        res.end(JSON.stringify({ status: 'running' }));
      }
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as { port: number }).port;
    cleanups.push(() => new Promise<void>((r) => server.close(() => r())));

    const wt = new WarThunderDetector(`http://127.0.0.1:${port}`);
    const state = await wt.poll(registry.resolveByGameId('war-thunder')!.pack);
    expect(state?.slots.vehicle).toBe('F-16C');
    expect(state?.slots.telemetry).toContain('ALT 4150m');
    expect(requestedPaths.some((p) => p.includes('map_obj'))).toBe(false);
  });

  it('parses Forza Horizon 6 Data Out and BeamNG OutGauge UDP packets', async () => {
    const registry = loadAllPacks();
    const udp = new UdpTelemetryDetector(0, 0);
    const ports = await udp.start();
    cleanups.push(() => udp.dispose());

    const sender = dgram.createSocket('udp4');
    cleanups.push(() => new Promise<void>((r) => sender.close(() => r())));

    const forzaPkt = Buffer.alloc(312);
    forzaPkt.writeInt32LE(1, 0);
    forzaPkt.writeInt32LE(895, 224); // S1 900
    forzaPkt.writeFloatLE(65, 256); // 234 km/h
    sender.send(forzaPkt, ports.forza, '127.0.0.1');

    const beamPkt = Buffer.alloc(96);
    beamPkt.write('scin', 4, 'ascii');
    beamPkt.writeFloatLE(40, 12); // 144 km/h
    beamPkt.writeFloatLE(5800, 16);
    sender.send(beamPkt, ports.beam, '127.0.0.1');

    await new Promise((r) => setTimeout(r, 80));
    const fh6 = await udp.poll(registry.resolveByGameId('forza-horizon-6')!.pack);
    expect(fh6?.slots.speed).toBe('234 km/h');
    expect(fh6?.slots.carClass).toBe('S1 900');

    const beam = await udp.poll(registry.resolveByGameId('beamng-drive')!.pack);
    expect(beam?.slots.car).toBe('scin');
    expect(beam?.slots.telemetry).toContain('144 km/h');

    const clusterA = createClusterADetectors();
    expect(clusterA.plugins).toHaveLength(4);
  });
});
