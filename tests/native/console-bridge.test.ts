import http from 'node:http';
import vm from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { ConsoleBridgeDriver } from '../../src/core/console-bridge-driver';
import { BRIDGE_ID, ConsoleBridgeServer, type BridgeWireMessage } from '../../src/core/console-bridge-server';
import { generateConsoleBridgeSnippet } from '../../src/core/console-snippet-generator';
import type { GameLaunchDescriptor } from '../../src/shared/native-driver-schema';

const cleanupServers: Array<{ stop: () => Promise<void> }> = [];
const cleanupClients: WebSocket[] = [];
const cleanupHttp: http.Server[] = [];

afterEach(async () => {
  for (const ws of cleanupClients.splice(0)) try { ws.terminate(); } catch { /* ignore */ }
  for (const srv of cleanupServers.splice(0)) await srv.stop().catch(() => {});
  for (const h of cleanupHttp.splice(0)) await new Promise<void>((r) => h.close(() => r()));
});

const bufferedMsgs = new WeakMap<WebSocket, BridgeWireMessage[]>();

function openRawWs(url: string, headers: Record<string, string>): Promise<{ ws?: WebSocket; statusCode?: number }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    const queue: BridgeWireMessage[] = [];
    bufferedMsgs.set(ws, queue);
    ws.on('message', (data) => queue.push(JSON.parse(String(data)) as BridgeWireMessage));
    cleanupClients.push(ws);
    ws.once('open', () => resolve({ ws }));
    ws.once('unexpected-response', (_req, res) => resolve({ statusCode: res.statusCode }));
    ws.once('error', () => {});
  });
}

function nextMessage(ws: WebSocket): Promise<BridgeWireMessage> {
  const queued = bufferedMsgs.get(ws);
  if (queued && queued.length > 0) return Promise.resolve(queued.shift()!);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timed out waiting for WS message')), 2000);
    ws.once('message', (data) => { clearTimeout(t); queued?.shift(); resolve(JSON.parse(String(data)) as BridgeWireMessage); });
  });
}

const GENSHIN: GameLaunchDescriptor = {
  packId: 'genshin-impact', applicationId: '762434991303950386', name: 'Genshin Impact',
  exeName: 'genshinimpact.exe', relativePath: 'genshinimpact.exe', arguments: [],
  steamAppId: null, steamInstallDir: null, antiCheatGuard: 'none',
};

describe('Phase N2: Console Loopback Bridge (Engine B)', () => {
  it('enforces strict Origin, Host, and timing-safe token validation on upgrade', async () => {
    const srv = new ConsoleBridgeServer({ ports: [0] });
    cleanupServers.push(srv);
    const { port, token } = await srv.start();
    const validUrl = `ws://127.0.0.1:${port}/?token=${token}`;

    const badOrigin = await openRawWs(validUrl, { Origin: 'https://evil.example', Host: `127.0.0.1:${port}` });
    expect(badOrigin.statusCode).toBe(403);

    const missingOrigin = await openRawWs(validUrl, { Host: `127.0.0.1:${port}` });
    expect(missingOrigin.statusCode).toBe(403);

    const badHost = await openRawWs(validUrl, { Origin: 'https://discord.com', Host: `localhost:${port}` });
    expect(badHost.statusCode).toBe(403);

    const badToken = await openRawWs(`ws://127.0.0.1:${port}/?token=${'0'.repeat(token.length)}`, {
      Origin: 'https://discord.com',
      Host: `127.0.0.1:${port}`,
    });
    expect(badToken.statusCode).toBe(403);

    const ok = await openRawWs(validUrl, { Origin: 'https://ptb.discord.com', Host: `127.0.0.1:${port}` });
    expect(ok.ws).toBeDefined();
    expect(srv.isConnected()).toBe(true);
  });

  it('falls back to secondary port when primary port is occupied', async () => {
    const blocker = http.createServer();
    cleanupHttp.push(blocker);
    await new Promise<void>((r) => blocker.listen(0, '127.0.0.1', r));
    const occupiedPort = (blocker.address() as { port: number }).port;

    const srv = new ConsoleBridgeServer({ ports: [occupiedPort, 0] });
    cleanupServers.push(srv);
    const started = await srv.start();
    expect(started.port).not.toBe(occupiedPort);
    expect(started.port).toBeGreaterThan(0);
  });

  it('drives SET_STATE, CLEAR, and replays active state to reconnecting Discord clients', async () => {
    const srv = new ConsoleBridgeServer({ ports: [0] });
    cleanupServers.push(srv);
    const { port, token } = await srv.start();
    const driver = new ConsoleBridgeDriver(srv, { virtualPid: 424242 });
    expect(driver.isAvailable()).toBe(false);

    const c1 = await openRawWs(`ws://127.0.0.1:${port}/?token=${token}`, {
      Origin: 'https://discord.com',
      Host: `127.0.0.1:${port}`,
    });
    expect(driver.isAvailable()).toBe(true);

    const p1 = nextMessage(c1.ws!);
    const { pid } = await driver.start(GENSHIN, {
      applicationId: GENSHIN.applicationId,
      type: 0,
      statusDisplayType: 0,
      details: 'Spiral Abyss · Floor 12',
      state: 'In Combat',
    });
    expect(pid).toBe(424242);
    const msg1 = await p1;
    expect(msg1.bridgeId).toBe(BRIDGE_ID);
    expect(msg1.type).toBe('SET_STATE');
    if (msg1.type === 'SET_STATE') {
      expect(msg1.game.applicationId).toBe(GENSHIN.applicationId);
      expect(msg1.activity?.details).toBe('Spiral Abyss · Floor 12');
    }

    // Simulate Discord Ctrl+R reload: new client connects and receives replay immediately
    c1.ws!.close();
    const c2 = await openRawWs(`ws://127.0.0.1:${port}/?token=${token}`, {
      Origin: 'https://canary.discord.com',
      Host: `127.0.0.1:${port}`,
    });
    const replayed = await nextMessage(c2.ws!);
    expect(replayed.type).toBe('SET_STATE');

    const pClear = nextMessage(c2.ws!);
    await driver.stop();
    const cleared = await pClear;
    expect(cleared.type).toBe('CLEAR');
    expect(driver.getStatus().active).toBe(false);
  });

  it('generates a valid 2026 DevTools Console snippet that patches all 6 getters and restores cleanly', () => {
    const snippet = generateConsoleBridgeSnippet({ port: 23210, token: 'abc123token', ports: [23210, 43210] });
    expect(snippet).not.toMatch(/\.Ay\b|\.Bo\b/);
    expect(snippet).toContain('RunningGameStore');
    expect(snippet).toContain('getRunningDiscordApplicationIds');
    expect(snippet).toContain('__gpeBridgeStop');
    expect(() => new vm.Script(snippet)).not.toThrow();

    const dispatches: Array<Record<string, unknown>> = [];
    const origAppIds = new Set<string>(['111']);
    class MinifiedGameStore {
      addChangeListener() {}
      getRunningGames() { return []; }
      getGameForPID() { return null; }
      getRunningDiscordApplicationIds() { return origAppIds; }
    }
    const rgs = new MinifiedGameStore() as MinifiedGameStore & Record<string, () => unknown>;
    const proto = { flushWaitQueue() {} };
    const dispatcher = Object.assign(Object.create(proto), {
      _waitQueue: [],
      register() {},
      dispatch(ev: Record<string, unknown>) { dispatches.push(ev); },
      subscribe() {},
    });

    const intlProxy = new Proxy({}, { get(_t, prop) { return () => `intl:${String(prop)}`; } });
    const poisonExport = Object.defineProperty({}, 'broken', { enumerable: true, get() { throw new Error('getter trap'); } });
    Object.defineProperty(poisonExport, 'Ay', { enumerable: false, value: rgs });
    const secondaryModules: Record<string, { exports: unknown }> = {};
    for (let i = 0; i < 102; i++) secondaryModules[`s${i}`] = { exports: {} };
    const mainReq = Object.assign(() => ({}), {
      c: { m0: { exports: { default: intlProxy } }, m1: { exports: poisonExport }, m2: { exports: { h: dispatcher } } },
    });
    const secReq = Object.assign(() => ({}), { c: secondaryModules });
    let capturedSocket: { onopen?: () => void; onmessage?: (e: { data: string }) => void; close: () => void } | null = null;
    const windowObj: Record<string, unknown> = {
      webpackChunkdiscord_app: {
        push(chunk: unknown[]) { const fn = chunk[2] as (r: unknown) => unknown; fn(mainReq); return fn(secReq); },
        pop() {},
      },
    };
    const ctx = vm.createContext({
      window: windowObj, Set, console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout,
      WebSocket: class MockWs { readyState = 1; constructor() { capturedSocket = this; } close() {} },
    });
    vm.runInContext(snippet, ctx);
    expect(capturedSocket).not.toBeNull();
    capturedSocket!.onmessage?.({
      data: JSON.stringify({
        bridgeId: BRIDGE_ID,
        type: 'SET_STATE',
        pid: 424242,
        startedAtMs: 1000,
        game: { applicationId: '762434991303950386', name: 'Genshin Impact', exeName: 'genshinimpact.exe', exePath: 'C:\\Games\\genshinimpact.exe', steamAppId: null },
        activity: { application_id: '762434991303950386', name: 'Genshin Impact', type: 0, details: 'Abyss' },
      }),
    });

    expect(rgs.getRunningGames()).toHaveLength(1);
    expect(rgs.getGameForPID(424242)).toMatchObject({ id: '762434991303950386' });
    expect(rgs.getVisibleGame()).toMatchObject({ id: '762434991303950386' });
    expect(rgs.getVisibleRunningGames()).toHaveLength(1);
    expect(rgs.getCandidateGames()).toHaveLength(1);
    const ids = rgs.getRunningDiscordApplicationIds();
    expect(ids instanceof Set).toBe(true);
    expect(ids.has('762434991303950386')).toBe(true);
    expect(dispatches.some((d) => d.type === 'RUNNING_GAMES_CHANGE')).toBe(true);
    expect(dispatches.some((d) => d.type === 'LOCAL_ACTIVITY_UPDATE')).toBe(true);

    (windowObj.__gpeBridgeStop as () => void)();
    expect(rgs.getRunningGames()).toEqual([]);
    expect(rgs.getRunningDiscordApplicationIds().has('762434991303950386')).toBe(false);
  });

  it('intercepts competing RPC updates and keeps emulated game primary across all activity stores', () => {
    const snippet = generateConsoleBridgeSnippet({ port: 23210, token: 'tok', ports: [23210] });
    type Act = Record<string, unknown>;
    const selfId = 'user-self';
    const gtaId = '762434991303950386';
    const socketActivities = new Map<string, Act>();
    const buildList = (): Act[] => [
      ...Array.from(socketActivities.entries()).reverse().map(([socketId, activity]) => ({ ...activity, socketId })),
      { type: 4, name: 'Custom Status', state: 'Grinding' },
    ];
    const firstPlaying = (list: Act[]) => list.find((a) => a.type !== 4 && a.type !== 6) ?? null;

    class FakeRgs {
      getRunningGames() { return []; }
      getGameForPID() { return null; }
      addChangeListener() {}
    }
    Object.defineProperty(FakeRgs, 'displayName', { value: 'RunningGameStore' });
    const rgs = new FakeRgs();

    const localStore = {
      getName: () => 'LocalActivityStore',
      getActivities: () => buildList(),
      getPrimaryActivity: () => firstPlaying(buildList()),
      getCustomStatusActivity: () => ({ type: 4, name: 'Custom Status' }),
      getUnfilteredActivities: () => buildList(),
      findActivity: (pred: (a: Act) => boolean) => buildList().find(pred),
      getApplicationActivity: (appId: string) => buildList().find((a) => a.application_id === appId) ?? null,
    };
    const selfStore = {
      getName: () => 'SelfPresenceStore',
      getActivities: () => buildList(),
      getPrimaryActivity: () => firstPlaying(buildList()),
      getUnfilteredActivities: () => buildList(),
      getLocalPresence: () => ({ status: 'online', since: 0, activities: buildList(), afk: false }),
      findActivity: (pred: (a: Act) => boolean) => buildList().find(pred),
      getApplicationActivity: (appId: string) => buildList().find((a) => a.application_id === appId) ?? null,
    };
    const presenceStore = {
      getName: () => 'PresenceStore',
      getActivities: (userId: string) => (userId === selfId ? buildList() : []),
      getPrimaryActivity: (userId: string) => (userId === selfId ? firstPlaying(buildList()) : null),
      getUnfilteredActivities: (userId: string) => (userId === selfId ? buildList() : []),
      getStatus: () => 'online',
      getUserIds: () => [selfId],
    };
    const userStore = {
      getName: () => 'UserStore',
      getCurrentUser: () => ({ id: selfId }),
      getUser: (id: string) => ({ id }),
    };
    const dispatcher = {
      _waitQueue: [],
      register() {},
      subscribe() {},
      dispatch(action: Act) {
        if (action.type !== 'LOCAL_ACTIVITY_UPDATE') return;
        const socketId = action.socketId as string;
        const activity = action.activity as Act | null;
        if (activity) socketActivities.set(socketId, activity);
        else socketActivities.delete(socketId);
      },
    };

    const origLocalGet = localStore.getActivities;
    const req = Object.assign(() => ({}), {
      c: {
        a: { exports: { localStore } },
        b: { exports: { selfStore } },
        c: { exports: { presenceStore } },
        d: { exports: { userStore } },
        e: { exports: { dispatcher } },
        f: { exports: { rgs } },
      },
    });
    type MockSocket = { readyState: number; onopen?: () => void; onmessage?: (e: { data: string }) => void; send?: (d: string) => void; close: () => void };
    let socket: MockSocket | null = null;
    const windowObj: Record<string, unknown> = {
      webpackChunkdiscord_app: {
        push(chunk: unknown[]) { (chunk[2] as (r: unknown) => unknown)(req); },
        pop() {},
      },
    };
    const ctx = vm.createContext({
      window: windowObj, Set, Map, console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout,
      WebSocket: class { readyState = 1; constructor() { socket = this as unknown as MockSocket; } send() {} close() {} },
    });
    vm.runInContext(snippet, ctx);
    const send = (msg: Record<string, unknown>) => socket!.onmessage?.({ data: JSON.stringify(msg) });
    const inspect = () => (windowObj.__gpePriority as { inspect: () => Record<string, unknown> }).inspect();

    socket!.onopen?.();
    send({ bridgeId: BRIDGE_ID, type: 'SET_PRIORITY_CONFIG', priority: { priorityMode: 'top_priority', suppressedAppNames: [], priorityKeepaliveMs: 30000 } });
    send({
      bridgeId: BRIDGE_ID, type: 'SET_STATE', pid: 14820, startedAtMs: 1000,
      game: { applicationId: gtaId, name: 'Grand Theft Auto VI', exeName: 'gta.exe', exePath: 'c:/gta/gta.exe', steamAppId: null },
      activity: { application_id: gtaId, name: 'Grand Theft Auto VI', type: 0, details: 'Vice City' },
    });
    dispatcher.dispatch({
      type: 'LOCAL_ACTIVITY_UPDATE', socketId: 'freebuff-socket', pid: 777,
      activity: { type: 0, application_id: '999999999999999999', name: 'Freebuff', details: 'Coding with Freebuff' },
    });

    const info = inspect();
    expect(info.hooked).toHaveLength(5);
    expect(info.missing).toEqual([]);
    expect(info.local).toEqual(['0:Grand Theft Auto VI', '0:Freebuff', '4:Custom Status']);
    expect(localStore.getPrimaryActivity()?.name).toBe('Grand Theft Auto VI');
    expect(selfStore.getPrimaryActivity()?.name).toBe('Grand Theft Auto VI');
    expect(selfStore.getLocalPresence().activities[0]?.name).toBe('Grand Theft Auto VI');
    expect(presenceStore.getPrimaryActivity(selfId)?.name).toBe('Grand Theft Auto VI');
    const stable = localStore.getActivities();
    expect(localStore.getActivities()).toBe(stable);

    send({ bridgeId: BRIDGE_ID, type: 'SET_PRIORITY_CONFIG', priority: { priorityMode: 'top_priority', suppressedAppNames: ['Freebuff'], priorityKeepaliveMs: 30000 } });
    dispatcher.dispatch({
      type: 'LOCAL_ACTIVITY_UPDATE', socketId: 'freebuff-socket', pid: 777,
      activity: { type: 0, application_id: '999999999999999999', name: 'Freebuff', details: 'Coding with Freebuff' },
    });
    expect(socketActivities.has('freebuff-socket')).toBe(false);
    expect(inspect().blockedSockets).toEqual(['freebuff-socket']);

    send({ bridgeId: BRIDGE_ID, type: 'CLEAR', pid: 14820, game: null, activity: null });
    expect(socketActivities.get('freebuff-socket')?.name).toBe('Freebuff');

    (windowObj.__gpeBridgeStop as () => void)();
    expect(localStore.getActivities).toBe(origLocalGet);
    expect(windowObj.__gpePriority).toBeUndefined();
  });
});
