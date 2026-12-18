import dgram from 'node:dgram';
import { describe, expect, it } from 'vitest';
import { C1LoopbackMultiplexer } from '../../src/v4/engines/c1-multiplexer';
import { GsiHttpServer } from '../../src/v4/engines/c1-adapters/gsi-http-server';
import { decodeValorantPresenceBase64, parseLockfileContents } from '../../src/v4/engines/c1-adapters/riot-lockfile';
import { UdpTelemetryListener } from '../../src/v4/engines/c1-adapters/udp-telemetry';
import { C4VisionFsmEngine, normalizeOcrWithDictionary } from '../../src/v4/engines/c4-vision-fsm';
import { TelemetryBus } from '../../src/v4/telemetry-bus';
import { VisionSupervisorV2, type VisionTickEvent } from '../../src/v4/vision-supervisor-v2';

describe('Phase V4-04: C4 Vision FSM & C1 Loopback Multiplexer', () => {
  it('GSI loopback server parses CS2 payloads on 127.0.0.1 into normalized C1 signals', async () => {
    const bus = new TelemetryBus();
    const server = new GsiHttpServer(bus, { port: 0 });
    const port = await server.start();

    try {
      const res = await fetch(`http://127.0.0.1:${port}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: { appid: 730 },
          map: { name: 'de_mirage', mode: 'competitive', phase: 'live', team_ct: { score: 11 }, team_t: { score: 9 } },
          player: { activity: 'playing' },
        }),
      });
      expect(res.status).toBe(200);
      const sig = bus.getActiveSignals('counter-strike-2')[0];
      expect(sig?.channel).toBe('C1');
      expect(sig?.fields['map']).toBe('de_mirage');
      expect(sig?.fields['score']).toBe('11-9');
    } finally {
      await server.stop();
    }
  });

  it('UDP loopback listener parses F1 telemetry on 127.0.0.1', async () => {
    const bus = new TelemetryBus();
    const udp = new UdpTelemetryListener(bus, { packId: 'f1-25', port: 0, protocol: 'f1' });
    const port = await udp.start();

    try {
      const packet = Buffer.alloc(48);
      packet.writeUInt16LE(2025, 0);
      packet.writeUInt8(2, 6);
      packet.writeUInt8(3, 32); // position
      packet.writeUInt8(14, 35); // lap

      const client = dgram.createSocket('udp4');
      await new Promise<void>((resolve) => client.send(packet, port, '127.0.0.1', () => resolve()));
      client.close();

      let sig = bus.getActiveSignals('f1-25')[0];
      for (let i = 0; i < 40 && !sig; i++) {
        await new Promise((r) => setTimeout(r, 25));
        sig = bus.getActiveSignals('f1-25')[0];
      }
      expect(sig?.fields['lap']).toBe(14);
      expect(sig?.fields['position']).toBe(3);
    } finally {
      await udp.stop();
    }
  });

  it('Riot lockfile parser and C4 Vision FSM handle noisy OCR & multi-frame debounce', () => {
    const creds = parseLockfileContents('Riot Client:1234:54321:secretpw:https');
    expect(creds?.port).toBe(54321);

    const sampleB64 = Buffer.from(
      JSON.stringify({
        sessionLoopState: 'INGAME',
        queueId: 'competitive',
        matchMap: '/Game/Maps/Ascent/Ascent',
        partyOwnerMatchScoreAllyTeam: 8,
        partyOwnerMatchScoreEnemyTeam: 6,
      })
    ).toString('base64');
    expect(decodeValorantPresenceBase64(sampleB64).score).toBe('8-6');

    expect(normalizeOcrWithDictionary('SpiraI Aby5s', ['Spiral Abyss', 'Imaginarium Theater'], 2)).toBe(
      'Spiral Abyss'
    );

    const bus = new TelemetryBus();
    const fsm = new C4VisionFsmEngine(
      'genshin-impact',
      {
        initialState: 'menu',
        dictionary: ['Spiral Abyss', 'Floor 12-3'],
        states: [
          { id: 'loading', toState: 'loading', requiredAnchors: ['loading_banner'], minConsecutiveTicks: 2 },
          { id: 'abyss', toState: 'in_match', requiredAnchors: ['abyss_timer'], requiredOcr: { header: 'Spiral Abyss' }, minConsecutiveTicks: 2 },
        ],
      },
      bus
    );

    const makeTick = (anchors: Record<string, boolean>, ocrText = '', ts = 1000): VisionTickEvent => ({
      v: 2,
      event: 'vision_tick',
      packId: 'genshin-impact',
      tsMs: ts,
      frameWidth: 1920,
      frameHeight: 1080,
      anchors,
      ocr: ocrText ? { header: { text: ocrText, confidence: 0.9 } } : {},
      emblems: {},
    });

    // Single tick shouldn't transition yet (minConsecutiveTicks: 2)
    expect(fsm.processTick(makeTick({ loading_banner: true }, '', 1000)).state).toBe('menu');
    // Second consecutive tick transitions menu -> loading
    expect(fsm.processTick(makeTick({ loading_banner: true }, '', 2000)).state).toBe('loading');
    // Two ticks in abyss with noisy OCR transition loading -> in_match
    expect(fsm.processTick(makeTick({ abyss_timer: true }, 'SpiraI Aby5s', 3000)).state).toBe('loading');
    const finalRes = fsm.processTick(makeTick({ abyss_timer: true }, 'SpiraI Aby5s', 4000));
    expect(finalRes.state).toBe('in_match');
    expect(finalRes.fields['header']).toBe('Spiral Abyss');

    expect(
      VisionSupervisorV2.requiresSidecar({
        schemaVersion: 4,
        packId: 'cs2',
        appId: '123456789012345678',
        title: 'CS2',
        category: 'competitive',
        processNames: ['cs2.exe'],
        channels: ['C1'],
        prestigeGates: [],
        soloLocked: false,
      })
    ).toBe(false);

    const mux = new C1LoopbackMultiplexer(bus);
    mux.handleShmSample('iracing', { v: 2, event: 'shm_sample', shmName: 'Local\\IRSDKMemMapFileName', fields: { status: '1' } });
    expect(bus.getActiveSignals('iracing')[0]?.channel).toBe('C1');
  });
});
