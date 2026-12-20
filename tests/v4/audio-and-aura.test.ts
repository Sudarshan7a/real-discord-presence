import { describe, expect, it, vi } from 'vitest';
import {
  buildVoiceApplyBatchMessage,
  buildVoiceRestoreAllMessage,
  parseVoiceChannelSnapshot,
} from '../../electron/main/bridge/voice-bridge-protocol';
import { ValveGsiDetector } from '../../src/detectors/cluster-a/valve-gsi-detector';
import { GameDossierSchema } from '../../src/shared/dossier-schema';
import {
  BUILTIN_VIBE_PACKS,
  isValidAnimatedAssetUrl,
  resolveVibeAssetUrl,
} from '../../src/shared/vibe-packs';
import { AudioAutomationCoordinator } from '../../src/v4/audio/audio-automation-coordinator';
import type { FocusSignal } from '../../src/v4/audio/schemas';
import type { WasapiSidecarClient } from '../../src/v4/audio/wasapi-sidecar-client';
import { PrestigeCopyCompiler } from '../../src/v4/prestige-copy-compiler';

describe('Phase 3: Discord Max-Aura, C1 Clutch, Bridge Voice & 3-Tier Audio Routing', () => {
  it('emits CS2 C1 clutch FocusSignal from Valve GSI allplayers payload at 0% GPU cost', () => {
    const emitted: FocusSignal[] = [];
    const detector = new ValveGsiDetector(0, (sig) => emitted.push(sig));
    detector.ingestPayload({
      provider: { appid: 730 },
      map: { name: 'de_mirage', mode: 'competitive', team_ct: { score: 11 }, team_t: { score: 10 } },
      player: { team: 'CT', match_stats: { kills: 20, deaths: 12, assists: 4 } },
      allplayers: {
        p1: { team: 'CT', state: { health: 64 } },
        p2: { team: 'CT', state: { health: 0 } },
        e1: { team: 'T', state: { health: 100 } },
        e2: { team: 'T', state: { health: 42 } },
        e3: { team: 'T', state: { health: 12 } },
      },
    });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({
      source: 'C1',
      packId: 'counter-strike-2',
      kind: 'clutch',
      allyAlive: 1,
      enemyAlive: 3,
    });
  });

  it('routes Tier 1 bridge VIP pass-through + Spotify-only WASAPI ducking', () => {
    const duck = vi.fn().mockReturnValue(true);
    const restoreAll = vi.fn().mockReturnValue(true);
    const fakeWasapi = {
      isRunning: () => false,
      getLastError: () => null,
      duck,
      restoreAll,
      stop: vi.fn(),
      querySmtc: vi.fn(),
    } as unknown as WasapiSidecarClient;
    const sendVoiceBatch = vi.fn();
    const sendVoiceRestoreAll = vi.fn();

    const coord = new AudioAutomationCoordinator({
      wasapiClient: fakeWasapi,
      bridgePort: {
        isConnected: () => true,
        isVoiceCapable: () => true,
        sendVoiceBatch,
        sendVoiceRestoreAll,
      },
    });

    coord.updateFocusConfig({ enabled: true, clutchHoldMs: 0 });
    coord.setParticipants([
      { userId: '10', displayName: 'IGL', position: 0, role: 'igl', baseVolume: 1 },
      { userId: '20', displayName: 'Flanker', position: 0.9, role: 'default', baseVolume: 1 },
    ]);

    coord.ingestFocusSignal({ source: 'C1', packId: 'counter-strike-2', kind: 'clutch', allyAlive: 1, enemyAlive: 3, focused: true, tsMs: 0 });
    coord.ingestFocusSignal({ source: 'C1', packId: 'counter-strike-2', kind: 'clutch', allyAlive: 1, enemyAlive: 3, focused: true, tsMs: 500 });

    // Tier 1 handles Discord VIP pass-through -> WASAPI ducks Spotify only
    expect(duck).toHaveBeenCalledWith({ 'spotify.exe': 0.1 }, 250);
    expect(sendVoiceBatch).toHaveBeenCalledTimes(1);

    const msg = buildVoiceApplyBatchMessage([{ userId: '10', pan: { left: 1, right: 0.5 }, volume: 0.75 }]);
    expect(msg.commands).toHaveLength(2);
    expect(msg.commands[0]?.op).toBe('AUDIO_SET_LOCAL_PAN');
    expect(buildVoiceRestoreAllMessage().type).toBe('voice:restoreAll');
    expect(
      parseVoiceChannelSnapshot(JSON.stringify({ type: 'voice:channelSnapshot', capable: true, participants: [{ userId: '1', displayName: 'Ada' }] }))?.participants
    ).toHaveLength(1);
  });

  it('compiles 2025/2026 Rich Presence fields, COMPETING type, URLs, countdowns, and SMTC lobby blend', () => {
    const dossier = GameDossierSchema.parse({
      schemaVersion: 4,
      packId: 'valorant',
      appId: '700136079562375258',
      title: 'VALORANT',
      category: 'flagship',
      processNames: ['VALORANT-Win64-Shipping.exe'],
      channels: ['C1', 'C4'],
      templates: {
        details: '{{mode}} · {{map}}',
        state: '{{rankTier}}',
        statusDisplayType: 2,
        largeImage: 'https://cdn.example.com/valorant-art.webp',
        largeUrl: 'https://tracker.gg/valorant',
        smallImage: 'https://cdn.example.com/valorant-badge.webp',
        smallUrl: 'https://tracker.gg/valorant/profile',
      },
      c6: { profileUrl: 'https://akasha.cv/profile/123' },
    });

    const compiler = new PrestigeCopyCompiler();
    const rankedPayload = compiler.compile({
      dossier,
      nowMs: 1_700_000_000_000,
      fused: {
        packId: 'valorant',
        mode: 'Ranked Match',
        fields: { map: 'Ascent', rankTier: 'Immortal 3', remainingSec: 45 },
        fieldProvenance: {},
        activeChannels: ['C4'],
        updatedAtMs: 1_700_000_000_000,
      },
      verdict: {
        promoted: true,
        suppressed: false,
        gateId: 'g1',
        reason: 'verified',
        label: 'Immortal 3',
        sanitizedFields: { map: 'Ascent', rankTier: 'Immortal 3', remainingSec: 45 },
      },
    });

    expect(rankedPayload.type).toBe(5);
    expect(rankedPayload.status_display_type).toBe(2);
    expect(rankedPayload.state_url).toBe('https://akasha.cv/profile/123');
    expect(rankedPayload.assets?.large_image).toBe('https://cdn.example.com/valorant-art.webp');
    expect(rankedPayload.assets?.small_image).toBe('https://cdn.example.com/valorant-badge.webp');
    expect(rankedPayload.assets?.large_url).toBe('https://tracker.gg/valorant');
    expect(rankedPayload.assets?.small_url).toBe('https://tracker.gg/valorant/profile');
    expect(rankedPayload.timestamps?.end).toBe(1_700_000_045);

    const lobbyPayload = compiler.compile({
      dossier,
      nowMs: 1_700_000_000_000,
      smtcTrack: {
        title: 'Die For You',
        artist: 'VALORANT',
        positionMs: 30_000,
        durationMs: 210_000,
        playbackStatus: 'playing',
      },
      fused: {
        packId: 'valorant',
        mode: 'Lobby Queue',
        fields: {},
        fieldProvenance: {},
        activeChannels: ['C1'],
        updatedAtMs: 1_700_000_000_000,
      },
      verdict: {
        promoted: false,
        suppressed: false,
        gateId: null,
        reason: 'lobby',
        label: '',
        sanitizedFields: {},
      },
    });
    expect(lobbyPayload.state).toContain('Die For You');
    expect(lobbyPayload.timestamps?.end).toBe(1_700_000_180);

    expect(isValidAnimatedAssetUrl('https://example.com/aura.webp')).toBe(true);
    expect(isValidAnimatedAssetUrl('http://example.com/aura.gif')).toBe(false);
    expect(isValidAnimatedAssetUrl('https://example.com/aura.exe')).toBe(false);
    const companion = BUILTIN_VIBE_PACKS[0]!;
    expect(
      resolveVibeAssetUrl({ ...companion, hypedAssetUrl: 'https://example.com/hyped.gif' }, 'hyped')
    ).toBe('https://example.com/hyped.gif');
    expect(resolveVibeAssetUrl(companion, 'idle')).toBeUndefined();
  });
});
