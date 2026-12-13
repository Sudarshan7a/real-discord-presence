import type { DetectorPlugin } from '../../shared/pack-schema';
import { LolLiveClientDetector } from './lol-live-client-detector';
import { UdpTelemetryDetector } from './udp-telemetry-detector';
import { ValveGsiDetector } from './valve-gsi-detector';
import { WarThunderDetector } from './war-thunder-detector';

export {
  LolLiveClientDetector,
  UdpTelemetryDetector,
  ValveGsiDetector,
  WarThunderDetector,
};

export interface ClusterARegistry {
  plugins: DetectorPlugin[];
  valveGsi: ValveGsiDetector;
  lolLiveClient: LolLiveClientDetector;
  warThunder: WarThunderDetector;
  udpTelemetry: UdpTelemetryDetector;
  startAll(): Promise<void>;
  disposeAll(): Promise<void>;
}

export function createClusterADetectors(): ClusterARegistry {
  const valveGsi = new ValveGsiDetector(3713);
  const lolLiveClient = new LolLiveClientDetector();
  const warThunder = new WarThunderDetector();
  const udpTelemetry = new UdpTelemetryDetector(8001, 4444);

  const plugins: DetectorPlugin[] = [valveGsi, lolLiveClient, warThunder, udpTelemetry];

  return {
    plugins,
    valveGsi,
    lolLiveClient,
    warThunder,
    udpTelemetry,
    async startAll() {
      await Promise.all([valveGsi.start().catch(() => 0), udpTelemetry.start().catch(() => ({ forza: 0, beam: 0 }))]);
    },
    async disposeAll() {
      await Promise.all([valveGsi.dispose(), lolLiveClient.dispose(), udpTelemetry.dispose()]);
    },
  };
}
