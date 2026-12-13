import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import type { DetectedGameState, DetectorPlugin, GameActivityPack } from '../../shared/pack-schema';

function mapForzaClass(pi: number): string {
  if (pi >= 999) return 'X 999';
  if (pi >= 901) return 'S2 998';
  if (pi >= 801) return 'S1 900';
  if (pi >= 701) return 'A800';
  return 'B700';
}

export function parseForzaDataOutPacket(buf: Buffer): {
  isRaceOn: boolean;
  speedKmh: number;
  carClass: string;
} | null {
  if (buf.length < 260) return null;
  const isRaceOn = buf.readInt32LE(0) === 1;
  const pi = buf.readInt32LE(224);
  const speedMs = buf.readFloatLE(256);
  const speedKmh = Math.max(0, Math.round(Math.abs(speedMs) * 3.6));
  return {
    isRaceOn,
    speedKmh,
    carClass: mapForzaClass(pi),
  };
}

export function parseOutGaugePacket(buf: Buffer): {
  car: string;
  speedKmh: number;
  rpm: number;
} | null {
  if (buf.length < 24) return null;
  const carRaw = buf.subarray(4, 8).toString('ascii').replace(/\0/g, '').trim();
  const speedMs = buf.readFloatLE(12);
  const rpm = Math.max(0, Math.round(buf.readFloatLE(16)));
  return {
    car: carRaw || 'BeamNG',
    speedKmh: Math.max(0, Math.round(Math.abs(speedMs) * 3.6)),
    rpm,
  };
}

export function checkForzaUwpLoopbackHelper(): Promise<{ available: boolean; commandHint: string }> {
  const commandHint = 'CheckNetIsolation LoopbackExempt -a -n=Microsoft.ForzaHorizon6_8wekyb3d8bbwe';
  if (process.platform !== 'win32') {
    return Promise.resolve({ available: false, commandHint });
  }
  return new Promise((resolve) => {
    execFile('CheckNetIsolation', ['LoopbackExempt', '-s'], { windowsHide: true, timeout: 2500 }, (err, stdout) => {
      resolve({
        available: !err && stdout.toLowerCase().includes('forza'),
        commandHint,
      });
    });
  });
}

export class UdpTelemetryDetector implements DetectorPlugin {
  public readonly id = 'cluster-a-udp-telemetry';
  public readonly cluster = 'A_LOCAL_API' as const;
  public readonly gameIds = ['forza-horizon-6', 'beamng-drive'];

  private forzaSocket: dgram.Socket | null = null;
  private beamSocket: dgram.Socket | null = null;
  private forzaBoundPort = 0;
  private beamBoundPort = 0;
  private readonly latest = new Map<string, DetectedGameState>();

  constructor(
    private readonly forzaPort = 8001,
    private readonly beamPort = 4444
  ) {}

  public get ports(): { forza: number; beam: number } {
    return { forza: this.forzaBoundPort, beam: this.beamBoundPort };
  }

  public async start(): Promise<{ forza: number; beam: number }> {
    if (!this.forzaSocket) {
      this.forzaSocket = dgram.createSocket('udp4');
      this.forzaSocket.on('message', (msg) => {
        const parsed = parseForzaDataOutPacket(msg);
        if (!parsed) return;
        this.latest.set('forza-horizon-6', {
          gameId: 'forza-horizon-6',
          cluster: 'A_LOCAL_API',
          priority: 'DETECTOR_TIER_A',
          activityId: 'japan-horizon',
          slots: {
            mode: parsed.isRaceOn ? 'Horizon Open' : 'Freeroam Cruise',
            region: 'Tokyo Expressway',
            speed: `${parsed.speedKmh} km/h`,
            carClass: parsed.carClass,
          },
          confidence: 1,
          detectedAt: Date.now(),
          sourceLabel: 'Forza Data Out UDP',
        });
      });
      this.forzaBoundPort = await this.bindLoopback(this.forzaSocket, this.forzaPort);
    }

    if (!this.beamSocket) {
      this.beamSocket = dgram.createSocket('udp4');
      this.beamSocket.on('message', (msg) => {
        const parsed = parseOutGaugePacket(msg);
        if (!parsed) return;
        this.latest.set('beamng-drive', {
          gameId: 'beamng-drive',
          cluster: 'A_LOCAL_API',
          priority: 'DETECTOR_TIER_A',
          activityId: 'freeroam-telemetry',
          slots: {
            car: parsed.car,
            map: 'West Coast, USA',
            telemetry: `${parsed.speedKmh} km/h · ${parsed.rpm} RPM`,
          },
          confidence: 1,
          detectedAt: Date.now(),
          sourceLabel: 'BeamNG OutGauge UDP',
        });
      });
      this.beamBoundPort = await this.bindLoopback(this.beamSocket, this.beamPort);
    }

    return this.ports;
  }

  public async poll(pack: GameActivityPack): Promise<DetectedGameState | null> {
    const hit = this.latest.get(pack.gameId);
    if (!hit) return null;
    if (Date.now() - hit.detectedAt > 30_000) return null;
    return hit;
  }

  public async dispose(): Promise<void> {
    await Promise.all([
      this.closeSocket(this.forzaSocket),
      this.closeSocket(this.beamSocket),
    ]);
    this.forzaSocket = null;
    this.beamSocket = null;
  }

  private bindLoopback(socket: dgram.Socket, port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.bind(port, '127.0.0.1', () => {
        socket.unref();
        resolve(socket.address().port);
      });
    });
  }

  private closeSocket(socket: dgram.Socket | null): Promise<void> {
    if (!socket) return Promise.resolve();
    return new Promise((resolve) => socket.close(() => resolve()));
  }
}
