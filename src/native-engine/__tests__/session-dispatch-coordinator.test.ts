import { describe, expect, it, vi } from 'vitest';
import {
  EngineBAssetTokenResolver,
  sanitizeWireAssets,
  type DiscordWireActivity,
} from '../activity-asset-sanitizer';
import {
  SessionDispatchCoordinator,
  type EngineBDispatchTransport,
  type IpcDispatchTransport,
} from '../session-dispatch-coordinator';

describe('activity-asset-sanitizer', () => {
  it('strips Discord CDN app-icons URLs, SVGs, and unuploaded keys while keeping valid external URLs', () => {
    expect(
      sanitizeWireAssets({
        large_image: 'https://cdn.discordapp.com/app-icons/356875221078245376/abc.png',
        large_text: 'VALORANT',
      }),
    ).toBeUndefined();

    expect(
      sanitizeWireAssets({
        large_image: 'https://example.com/icon.svg',
        large_text: 'SVG blocked',
      }),
    ).toBeUndefined();

    expect(
      sanitizeWireAssets({
        large_image: 'custom_unuploaded_key',
        large_text: 'Should strip under official App ID',
      }),
    ).toBeUndefined();

    expect(
      sanitizeWireAssets(
        {
          large_image: 'https://assets.example.com/maps/ascent.webp',
          large_text: 'Ascent',
          small_image: 'x', // ignored because unuploaded
          small_text: 'a',  // too short (< 2 chars)
        },
        { allowUploadedAssetKeys: false },
      ),
    ).toEqual({
      large_image: 'https://assets.example.com/maps/ascent.webp',
      large_text: 'Ascent',
    });
  });

  it('memoizes ApplicationAssetUtils.fetchAssetIds and omits failed external URLs', async () => {
    const fetchAssetIds = vi
      .fn()
      .mockResolvedValueOnce(['mp:external/resolved-hash-1'])
      .mockRejectedValueOnce(new Error('network fail'));

    const resolver = new EngineBAssetTokenResolver(fetchAssetIds);

    const first = await resolver.resolveForLocalActivityUpdate('356875221078245376', {
      large_image: 'https://assets.example.com/maps/ascent.png',
      large_text: 'Ascent',
    });
    const second = await resolver.resolveForLocalActivityUpdate('356875221078245376', {
      large_image: 'https://assets.example.com/maps/ascent.png',
      large_text: 'Ascent',
    });

    expect(first).toEqual({
      large_image: 'mp:external/resolved-hash-1',
      large_text: 'Ascent',
    });
    expect(second).toEqual(first);
    expect(fetchAssetIds).toHaveBeenCalledTimes(1);

    // Failed fetch omits broken asset instead of leaking raw https:// URL
    const failed = await resolver.resolveForLocalActivityUpdate('356875221078245376', {
      large_image: 'https://assets.example.com/maps/broken.png',
      large_text: 'Broken',
    });
    expect(failed).toBeUndefined();
  });
});

describe('SessionDispatchCoordinator', () => {
  const baseActivity: DiscordWireActivity = {
    application_id: '356875221078245376',
    name: 'VALORANT',
    type: 0,
    details: 'Competitive — Ascent',
    state: '8 - 6',
    assets: {
      large_image: 'https://cdn.discordapp.com/app-icons/356875221078245376/hash.png',
      large_text: 'VALORANT',
    },
  };

  it('prefers Engine B PID over Engine A and Electron, sanitizes assets, and hash-gates repeats', async () => {
    const ipc: IpcDispatchTransport = {
      isConnected: () => true,
      setActivity: vi.fn().mockResolvedValue({ ok: true, returnedAssets: null }),
      clearActivity: vi.fn().mockResolvedValue(undefined),
    };
    const engineB: EngineBDispatchTransport = {
      isConnected: () => true,
      getSyntheticPid: () => 915001,
      dispatchLocalActivityUpdate: vi.fn().mockResolvedValue(undefined),
      clearLocalActivity: vi.fn().mockResolvedValue(undefined),
    };
    const diagnostics = vi.fn();

    const coordinator = new SessionDispatchCoordinator({
      ipc,
      engineB,
      engineA: { getActiveStubPid: () => 4242 },
      electronPid: 1111,
      onDiagnostics: diagnostics,
    });

    const first = await coordinator.dispatchActivity(baseActivity);
    expect(first.dispatched).toBe(true);
    expect(first.transportUsed).toBe('ipc');
    expect(first.pidSource).toBe('engine-b');
    expect(first.pid).toBe(915001);

    // Engine B must NOT overwrite valid IPC presence with LOCAL_ACTIVITY_UPDATE
    expect(engineB.dispatchLocalActivityUpdate).not.toHaveBeenCalled();

    // CDN app-icons URL must be omitted so Discord renders official catalog icon live
    const sentActivity = vi.mocked(ipc.setActivity).mock.calls[0]?.[1];
    expect(sentActivity?.assets).toBeUndefined();

    // Identical second call is hash-gated
    const repeat = await coordinator.dispatchActivity(baseActivity);
    expect(repeat.dispatched).toBe(false);
    expect(repeat.skippedReason).toBe('unchanged_hash');
    expect(ipc.setActivity).toHaveBeenCalledTimes(1);
    expect(diagnostics).toHaveBeenCalledTimes(1);
  });

  it('falls back to Engine A stub PID when Engine B disconnects and clears old PID cleanly', async () => {
    let engineBConnected = true;
    const ipc: IpcDispatchTransport = {
      isConnected: () => true,
      setActivity: vi.fn().mockResolvedValue({ ok: true, returnedAssets: null }),
      clearActivity: vi.fn().mockResolvedValue(undefined),
    };
    const engineB: EngineBDispatchTransport = {
      isConnected: () => engineBConnected,
      getSyntheticPid: () => (engineBConnected ? 915001 : null),
      dispatchLocalActivityUpdate: vi.fn().mockResolvedValue(undefined),
      clearLocalActivity: vi.fn().mockResolvedValue(undefined),
    };

    const coordinator = new SessionDispatchCoordinator({
      ipc,
      engineB,
      engineA: { getActiveStubPid: () => 4242 },
      electronPid: 1111,
    });

    await coordinator.dispatchActivity(baseActivity);
    engineBConnected = false;

    const handoff = await coordinator.dispatchActivity(baseActivity);
    expect(handoff.dispatched).toBe(true);
    expect(handoff.pidSource).toBe('engine-a');
    expect(handoff.pid).toBe(4242);
    expect(ipc.clearActivity).toHaveBeenCalledWith(915001);
    expect(ipc.setActivity).toHaveBeenLastCalledWith(4242, expect.any(Object));
  });

  it('uses Engine B LOCAL_ACTIVITY_UPDATE fallback only when IPC is disconnected', async () => {
    const ipc: IpcDispatchTransport = {
      isConnected: () => false,
      setActivity: vi.fn(),
      clearActivity: vi.fn(),
    };
    const engineB: EngineBDispatchTransport = {
      isConnected: () => true,
      getSyntheticPid: () => 915001,
      dispatchLocalActivityUpdate: vi.fn().mockResolvedValue(undefined),
      clearLocalActivity: vi.fn().mockResolvedValue(undefined),
    };

    const coordinator = new SessionDispatchCoordinator({
      ipc,
      engineB,
      engineA: { getActiveStubPid: () => null },
      electronPid: 1111,
    });

    const res = await coordinator.dispatchActivity(baseActivity);
    expect(res.dispatched).toBe(true);
    expect(res.transportUsed).toBe('engine-b');
    expect(engineB.dispatchLocalActivityUpdate).toHaveBeenCalledWith(
      915001,
      expect.objectContaining({ application_id: '356875221078245376' }),
    );
  });
});
