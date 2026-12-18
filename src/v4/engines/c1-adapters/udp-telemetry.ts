import dgram from 'node:dgram';
import type { TelemetryBus } from '../../telemetry-bus';

export interface UdpTelemetryListenerOptions {
  packId: string;
  port: number;
  protocol: 'f1' | 'forza' | 'beamng';
}

export function parseSimUdpPacket(
  protocol: 'f1' | 'forza' | 'beamng',
  buf: Buffer
): Record<string, unknown> | null {
  if (protocol === 'f1' && buf.length >= 29) {
    // Codemasters/EA F1 UDP header: packetFormat (u16) at 0, packetId (u8) at 6
    const packetFormat = buf.readUInt16LE(0);
    const packetId = buf.readUInt8(6);
    if (packetFormat < 2020) return null;
    const fields: Record<string, unknown> = {
      mode: 'On Track',
      packetFormat,
      packetId,
    };
    if (packetId === 2 && buf.length >= 44) {
      fields['lap'] = buf.readUInt8(35);
      fields['position'] = buf.readUInt8(32);
    }
    return fields;
  }

  if (protocol === 'forza' && buf.length >= 244) {
    const isRaceOn = buf.readInt32LE(0);
    const carOrdinal = buf.readInt32LE(212);
    return {
      mode: isRaceOn > 0 ? 'Racing' : 'In Menus',
      isRaceOn: isRaceOn > 0,
      carOrdinal,
    };
  }

  if (protocol === 'beamng' && buf.length >= 96) {
    const speedMs = buf.readFloatLE(12);
    const rpm = buf.readFloatLE(16);
    return {
      mode: 'Driving',
      speedKmh: Math.round(speedMs * 3.6),
      rpm: Math.round(rpm),
    };
  }

  return null;
}

export class UdpTelemetryListener {
  private socket: dgram.Socket | null = null;
  private boundPort: number | null = null;

  constructor(
    private readonly bus: TelemetryBus,
    private readonly opts: UdpTelemetryListenerOptions
  ) {}

  public async start(): Promise<number> {
    if (this.socket && this.boundPort !== null) return this.boundPort;
    const sock = dgram.createSocket('udp4');
    this.socket = sock;

    sock.on('message', (msg, rinfo) => {
      if (rinfo.address !== '127.0.0.1') return;
      const fields = parseSimUdpPacket(this.opts.protocol, msg);
      if (fields) {
        this.bus.publish({
          packId: this.opts.packId,
          channel: 'C1',
          tsMs: Date.now(),
          ttlMs: 10_000,
          source: `c1-udp-${this.opts.protocol}`,
          fields,
        });
      }
    });

    await new Promise<void>((resolve, reject) => {
      sock.once('error', reject);
      sock.bind(this.opts.port, '127.0.0.1', () => {
        this.boundPort = sock.address().port;
        resolve();
      });
    });

    return this.boundPort!;
  }

  public async stop(): Promise<void> {
    if (!this.socket) return;
    const sock = this.socket;
    this.socket = null;
    this.boundPort = null;
    await new Promise<void>((resolve) => sock.close(() => resolve()));
  }
}
