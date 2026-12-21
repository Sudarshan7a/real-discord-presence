import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { BRIDGE_ID } from '../../src/core/console-bridge-server';
import { generateConsoleBridgeSnippet } from '../../src/core/console-snippet-generator';

type Act = Record<string, unknown>;
type Socket = {
  readyState: number;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  send?: (d: string) => void;
  close: () => void;
};

const GTA_ID = '762434991303950386';
const GTA_GAME = {
  applicationId: GTA_ID,
  name: 'Grand Theft Auto VI',
  exeName: 'gta.exe',
  exePath: 'c:/gta/gta.exe',
  steamAppId: null,
};
const GTA_ACTIVITY = {
  application_id: GTA_ID,
  name: 'Grand Theft Auto VI',
  type: 0,
  details: 'Vice City',
};
const FREEBUFF_ACTIVITY = {
  type: 0,
  application_id: '999999999999999999',
  name: 'Freebuff',
  details: 'Coding with Freebuff',
};

interface Harness {
  windowObj: Record<string, unknown>;
  socketActivities: Map<string, Act>;
  dispatched: Act[];
  send: (msg: Record<string, unknown>) => void;
  dispatch: (action: Act) => void;
  inspect: () => Record<string, unknown>;
  stop: () => void;
}

function boot(
  stores: {
    local?: unknown;
    self?: unknown;
    presence?: unknown;
    user?: unknown;
  },
  socketActivities: Map<string, Act>,
): Harness {
  const dispatched: Act[] = [];
  const fallbackRgs = {
    getRunningGames: () => [] as Act[],
    getGameForPID: () => null,
    addChangeListener() {},
  };
  const dispatcher = {
    _waitQueue: [],
    register() {},
    subscribe() {},
    dispatch(action: Act) {
      dispatched.push(action);
      if (action.type !== 'LOCAL_ACTIVITY_UPDATE') return;
      const socketId = action.socketId as string;
      const activity = action.activity as Act | null;
      if (activity) socketActivities.set(socketId, activity);
      else socketActivities.delete(socketId);
    },
  };
  const modules: Record<string, { exports: unknown }> = {
    s0: { exports: { dispatcher } },
    s1: { exports: { rgs: fallbackRgs } },
  };
  let i = 2;
  for (const key of ['local', 'self', 'presence', 'user'] as const) {
    const value = stores[key];
    if (value) modules[`s${i++}`] = { exports: { store: value } };
  }
  const req = Object.assign(() => ({}), { c: modules });
  let socket: Socket | null = null;
  const windowObj: Record<string, unknown> = {
    webpackChunkdiscord_app: {
      push(chunk: unknown[]) {
        (chunk[2] as (r: unknown) => unknown)(req);
      },
      pop() {},
    },
  };
  const ctx = vm.createContext({
    window: windowObj,
    Set,
    Map,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    WebSocket: class {
      readyState = 1;
      constructor() {
        socket = this as unknown as Socket;
      }
      send() {}
      close() {}
    },
  });
  const snippet = generateConsoleBridgeSnippet({
    port: 23210,
    token: 'tok',
    ports: [23210],
  });
  vm.runInContext(snippet, ctx);
  if (!socket) throw new Error('snippet did not create WebSocket');
  const openSocket = socket;
  return {
    windowObj,
    socketActivities,
    dispatched,
    send: (msg) => openSocket.onmessage?.({ data: JSON.stringify(msg) }),
    dispatch: (action) => dispatcher.dispatch(action),
    inspect: () =>
      (windowObj.__gpePriority as { inspect: () => Record<string, unknown> }).inspect(),
    stop: () => (windowObj.__gpeBridgeStop as () => void)(),
  };
}

interface StoreSet {
  local: Record<string, unknown>;
  self: Record<string, unknown>;
  presence: Record<string, unknown>;
  user: Record<string, unknown>;
}

function makeStores(socketActivities: Map<string, Act>, named: boolean): StoreSet {
  const list = (): Act[] => [
    ...Array.from(socketActivities.entries())
      .reverse()
      .map(([socketId, activity]) => ({ ...activity, socketId })),
    { type: 4, name: 'Custom Status', state: 'Grinding' },
  ];
  const first = (l: Act[]) => l.find((a) => a.type !== 4 && a.type !== 6) ?? null;
  const name = (n: string) => (named ? { getName: () => n } : {});
  const local = {
    ...name('LocalActivityStore'),
    getActivities: () => list(),
    getPrimaryActivity: () => first(list()),
    getCustomStatusActivity: () => ({ type: 4, name: 'Custom Status' }),
  };
  const self = {
    ...name('SelfPresenceStore'),
    getActivities: () => list(),
    getPrimaryActivity: () => first(list()),
    getLocalPresence: () => ({
      status: 'online',
      since: 0,
      activities: list(),
      afk: false,
    }),
  };
  const presence = {
    ...name('PresenceStore'),
    getActivities: (userId: string) => (userId === 'user-self' ? list() : []),
    getPrimaryActivity: (userId: string) =>
      userId === 'user-self' ? first(list()) : null,
    getStatus: () => 'online',
    getUserIds: () => ['user-self'],
  };
  const user = {
    ...name('UserStore'),
    getCurrentUser: () => ({ id: 'user-self' }),
    getUser: (id: string) => ({ id }),
  };
  return { local, self, presence, user };
}

const CONFIG = (priorityMode: string, suppressedAppNames: string[] = []) => ({
  bridgeId: BRIDGE_ID,
  type: 'SET_PRIORITY_CONFIG',
  priority: { priorityMode, suppressedAppNames, priorityKeepaliveMs: 30000 },
});
const SET_STATE = {
  bridgeId: BRIDGE_ID,
  type: 'SET_STATE',
  pid: 14820,
  startedAtMs: 1000,
  game: GTA_GAME,
  activity: GTA_ACTIVITY,
};
const CLEAR = { bridgeId: BRIDGE_ID, type: 'CLEAR', pid: 14820, game: null, activity: null };

describe('priority snippet store discovery and modes', () => {
  it.each([true, false])(
    'resolves all stores (named=%s) without SelfPresenceStore colliding with LocalActivityStore',
    (named) => {
      const map = new Map<string, Act>();
      const stores = makeStores(map, named);
      const h = boot(stores, map);
      h.send(CONFIG('top_priority'));
      h.send(SET_STATE);
      h.dispatch({
        type: 'LOCAL_ACTIVITY_UPDATE',
        socketId: 'freebuff-socket',
        pid: 777,
        activity: FREEBUFF_ACTIVITY,
      });

      const info = h.inspect();
      expect(info.hooked).toHaveLength(5);
      expect(info.missing).toEqual([]);
      expect(info.local).toEqual([
        '0:Grand Theft Auto VI',
        '0:Freebuff',
        '4:Custom Status',
      ]);
      expect((stores.local.getPrimaryActivity as () => Act | null)()?.name).toBe(
        'Grand Theft Auto VI',
      );
      const presence = (stores.self.getLocalPresence as () => { activities: Act[] })();
      expect(presence.activities[0]?.name).toBe('Grand Theft Auto VI');
      expect(
        (stores.presence.getPrimaryActivity as (id: string) => Act | null)('user-self')
          ?.name,
      ).toBe('Grand Theft Auto VI');
      h.stop();
    },
  );

  it('blocks every competing app in exclusive mode and restores it on CLEAR', () => {
    const map = new Map<string, Act>();
    const stores = makeStores(map, true);
    const h = boot(stores, map);
    h.send(CONFIG('exclusive'));
    h.send(SET_STATE);

    h.dispatch({
      type: 'LOCAL_ACTIVITY_UPDATE',
      socketId: 'other-socket',
      pid: 777,
      activity: { type: 0, application_id: '888', name: 'Spotify' },
    });
    expect(map.has('other-socket')).toBe(false);
    expect(h.inspect().blockedSockets).toEqual(['other-socket']);

    // Non-primary activities (Custom Status) pass through in exclusive mode.
    h.dispatch({
      type: 'LOCAL_ACTIVITY_UPDATE',
      socketId: 'custom-socket',
      pid: 778,
      activity: { type: 4, name: 'Custom Status', state: 'Idle' },
    });
    expect(map.has('custom-socket')).toBe(true);

    h.send(CLEAR);
    expect(map.get('other-socket')?.name).toBe('Spotify');
    expect(h.inspect().blockedSockets).toEqual([]);
    h.stop();
  });

  it('does not block unsuppressed apps in top_priority mode until they are listed', () => {
    const map = new Map<string, Act>();
    const stores = makeStores(map, true);
    const h = boot(stores, map);
    h.send(CONFIG('top_priority'));
    h.send(SET_STATE);

    h.dispatch({
      type: 'LOCAL_ACTIVITY_UPDATE',
      socketId: 'freebuff-socket',
      pid: 777,
      activity: FREEBUFF_ACTIVITY,
    });
    expect(map.get('freebuff-socket')?.name).toBe('Freebuff');

    h.send(CONFIG('top_priority', ['Freebuff']));
    h.dispatch({
      type: 'LOCAL_ACTIVITY_UPDATE',
      socketId: 'freebuff-socket',
      pid: 777,
      activity: FREEBUFF_ACTIVITY,
    });
    expect(map.has('freebuff-socket')).toBe(false);
    expect(h.inspect().blockedSockets).toEqual(['freebuff-socket']);
    expect(h.inspect().local[0]).toBe('0:Grand Theft Auto VI');

    // Switching back to merged restores the blocked socket.
    h.send(CONFIG('merged'));
    expect(map.get('freebuff-socket')?.name).toBe('Freebuff');
    h.stop();
  });

  it('reports missing hooks and does not throw when only some Discord stores exist', () => {
    const map = new Map<string, Act>();
    const stores = makeStores(map, true);
    const h = boot({ local: stores.local }, map);
    h.send(CONFIG('top_priority', ['Freebuff']));
    h.send(SET_STATE);
    const info = h.inspect();
    expect(info.hooked).toContain('LocalActivityStore.getActivities');
    expect(info.missing).toContain('SelfPresenceStore.getActivities');
    expect(info.missing).toContain('PresenceStore.getActivities');
    expect(info.blockedSockets).toEqual([]);
    h.stop();
    expect(h.windowObj.__gpePriority).toBeUndefined();
  });
});
