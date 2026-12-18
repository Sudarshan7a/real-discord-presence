import type { GameDossier } from '../../shared/dossier-schema';
import type { TelemetryBus } from '../telemetry-bus';
import type { ShmSampleEvent } from '../vision-supervisor-v2';
import { GsiHttpServer } from './c1-adapters/gsi-http-server';
import {
  decodeValorantPresenceBase64,
  fetchLocalRiotEndpoint,
  readRiotLockfileReadOnly,
} from './c1-adapters/riot-lockfile';
import { UdpTelemetryListener } from './c1-adapters/udp-telemetry';

export class C1LoopbackMultiplexer {
  private gsiServer: GsiHttpServer | null = null;
  private udpListeners = new Map<string, UdpTelemetryListener>();
  private pollTimers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly bus: TelemetryBus) {}

  public async attachDossier(dossier: GameDossier): Promise<void> {
    if (!dossier.channels.includes('C1') || !dossier.c1) return;
    const kind = String(dossier.c1['kind'] ?? '');

    if (kind === 'valve_gsi' && !this.gsiServer) {
      const port = typeof dossier.c1['port'] === 'number' ? dossier.c1['port'] : 3001;
      this.gsiServer = new GsiHttpServer(this.bus, { port });
      await this.gsiServer.start().catch(() => {});
    } else if ((kind === 'f1_udp' || kind === 'forza_udp' || kind === 'beamng_udp') && !this.udpListeners.has(dossier.packId)) {
      const port = typeof dossier.c1['port'] === 'number' ? dossier.c1['port'] : 20777;
      const protocol = kind === 'f1_udp' ? 'f1' : kind === 'forza_udp' ? 'forza' : 'beamng';
      const listener = new UdpTelemetryListener(this.bus, { packId: dossier.packId, port, protocol });
      this.udpListeners.set(dossier.packId, listener);
      await listener.start().catch(() => {});
    } else if (kind === 'riot_lockfile' && !this.pollTimers.has(dossier.packId)) {
      const timer = setInterval(() => {
        void this.pollRiotLockfile(dossier.packId);
      }, 3000);
      timer.unref();
      this.pollTimers.set(dossier.packId, timer);
    } else if (kind === 'sc2_local' && !this.pollTimers.has(dossier.packId)) {
      const port = typeof dossier.c1['port'] === 'number' ? dossier.c1['port'] : 6119;
      const timer = setInterval(() => {
        void this.pollSc2Local(dossier.packId, port);
      }, 3000);
      timer.unref();
      this.pollTimers.set(dossier.packId, timer);
    }
  }

  public handleShmSample(packId: string, sample: ShmSampleEvent): void {
    this.bus.publish({
      packId,
      channel: 'C1',
      tsMs: Date.now(),
      ttlMs: 10_000,
      source: `c1-shm:${sample.shmName}`,
      fields: {
        mode: 'Active Session',
        ...sample.fields,
      },
    });
  }

  public async pollRiotLockfile(packId: string, lockfilePath?: string): Promise<boolean> {
    const creds = await readRiotLockfileReadOnly(lockfilePath);
    if (!creds) return false;
    try {
      const raw = (await fetchLocalRiotEndpoint(creds, '/chat/v4/presences')) as {
        presences?: Array<{ product?: string; private?: string }>;
      };
      const entry = raw?.presences?.find((p) => p.product === 'valorant' || p.product === 'league_of_legends');
      if (!entry?.private) return false;
      const decoded = decodeValorantPresenceBase64(entry.private);
      this.bus.publish({
        packId,
        channel: 'C1',
        tsMs: Date.now(),
        ttlMs: 15_000,
        source: 'c1-riot-lockfile',
        fields: {
          mode: decoded.sessionLoopState === 'INGAME' ? 'Competitive' : 'In Menus',
          ...decoded,
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  public async pollSc2Local(packId: string, port = 6119): Promise<boolean> {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/game`);
      if (!res.ok) return false;
      const json = (await res.json()) as { isReplay?: boolean; displayTime?: number; players?: Array<{ result?: string }> };
      this.bus.publish({
        packId,
        channel: 'C1',
        tsMs: Date.now(),
        ttlMs: 15_000,
        source: 'c1-sc2-local',
        fields: {
          mode: json.isReplay ? 'Watching Replay' : 'Ladder Match',
          displayTime: json.displayTime ?? 0,
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  public async stopAll(): Promise<void> {
    for (const timer of this.pollTimers.values()) {
      clearInterval(timer);
    }
    this.pollTimers.clear();

    for (const udp of this.udpListeners.values()) {
      await udp.stop().catch(() => {});
    }
    this.udpListeners.clear();

    if (this.gsiServer) {
      await this.gsiServer.stop().catch(() => {});
      this.gsiServer = null;
    }
  }
}
