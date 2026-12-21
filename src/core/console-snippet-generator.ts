import { CONSOLE_PRIORITY_ENGINE_JS } from './console-snippet-priority';

export interface ConsoleSnippetPriorityOptions {
  priorityMode: 'merged' | 'top_priority' | 'exclusive';
  suppressedAppNames: readonly string[];
  priorityKeepaliveMs: number;
}

export interface ConsoleSnippetOptions {
  port: number;
  token: string;
  ports?: readonly number[];
  priority?: ConsoleSnippetPriorityOptions;
}

export function generateConsoleBridgeSnippet(opts: ConsoleSnippetOptions): string {
  const orderedPorts = Array.from(new Set([opts.port, ...(opts.ports ?? [23210, 43210])]));
  const priority: ConsoleSnippetPriorityOptions = opts.priority ?? {
    priorityMode: 'top_priority',
    suppressedAppNames: [],
    priorityKeepaliveMs: 30_000,
  };
  const cfg = JSON.stringify({
    bridgeId: 'game-presence-emulator',
    token: opts.token,
    ports: orderedPorts,
    reconnectMs: 2500,
    socketId: 'gpe-console-bridge',
    priority,
  });

  return `(() => {
  const CFG = ${cfg};
  try { if (typeof window.__gpeBridgeStop === "function") window.__gpeBridgeStop(); } catch {}

  const chunkKeys = [];
  try {
    for (const k of Object.getOwnPropertyNames(window)) {
      if (k.startsWith("webpackChunk") && window[k] && typeof window[k].push === "function") chunkKeys.push(k);
    }
  } catch {}
  chunkKeys.sort((a, b) => (a === "webpackChunkdiscord_app" ? -1 : b === "webpackChunkdiscord_app" ? 1 : a.localeCompare(b)));
  if (!chunkKeys.length) {
    console.error("[GPE Bridge] No webpackChunk* found. Open Discord Desktop DevTools (top frame).");
    return;
  }

  const wpReqs = [];
  const addReq = (r) => { if (r && (typeof r === "function" || typeof r === "object") && !wpReqs.includes(r)) wpReqs.push(r); };
  for (const key of chunkKeys) {
    const chunk = window[key];
    try {
      const pushed = chunk.push([[Symbol("gpe")], {}, (r) => { addReq(r); return r; }]);
      addReq(pushed);
      try { chunk.pop(); } catch {}
    } catch {}
  }

  let RunningGameStore = null;
  let FluxDispatcher = null;
  let AssetUtils = null;
  let fallbackRgs = null;
  const notProxy = (c) => c && (typeof c === "object" || typeof c === "function") &&
    c.__gpeProbe_9f8e7d__ === undefined && c.__gpeProbe_2a3b4c__ === undefined;
  const isRgs = (c) => notProxy(c) && typeof c.getRunningGames === "function" && (
    (c.constructor && c.constructor.displayName === "RunningGameStore") ||
    (typeof c.getGameForPID === "function" && typeof c.addChangeListener === "function")
  );
  const isDisp = (c) => notProxy(c) && typeof c.dispatch === "function" && typeof c.subscribe === "function" &&
    typeof c.register === "function" &&
    (Array.isArray(c._waitQueue) || typeof c.flushWaitQueue === "function" || (c.__proto__ && typeof c.__proto__.flushWaitQueue === "function"));
  const isAssetUtils = (c) => notProxy(c) && typeof c.fetchAssetIds === "function";
  const scan = (obj) => {
    if (!notProxy(obj)) return;
    if (!RunningGameStore && isRgs(obj)) RunningGameStore = obj;
    else if (!fallbackRgs && typeof obj.getRunningGames === "function" && typeof obj.addChangeListener === "function") fallbackRgs = obj;
    if (!FluxDispatcher && isDisp(obj)) FluxDispatcher = obj;
    if (!AssetUtils && isAssetUtils(obj)) AssetUtils = obj;
  };
  for (const req of wpReqs) {
    for (const mod of Object.values((req && req.c) || {})) {
      const exp = mod && mod.exports;
      if (!exp) continue;
      scan(exp);
      if (typeof exp === "object" || typeof exp === "function") {
        try {
          for (const k of Object.getOwnPropertyNames(exp)) {
            if (k !== "prototype" && k !== "length" && k !== "name" && k !== "__esModule") { try { scan(exp[k]); } catch {} }
          }
        } catch {}
      }
      if (RunningGameStore && FluxDispatcher && AssetUtils) break;
    }
    if (RunningGameStore && FluxDispatcher && AssetUtils) break;
  }
  RunningGameStore = RunningGameStore || fallbackRgs;
  if (!RunningGameStore || !FluxDispatcher) {
    console.error("[GPE Bridge] Store resolution failed:", { RunningGameStore: Boolean(RunningGameStore), FluxDispatcher: Boolean(FluxDispatcher), chunks: chunkKeys, cCounts: wpReqs.map((r) => Object.keys((r && r.c) || {}).length), mCounts: wpReqs.map((r) => Object.keys((r && r.m) || {}).length) });
    return;
  }
  console.log("[GPE Bridge] Stores resolved:", { store: (RunningGameStore.constructor && RunningGameStore.constructor.displayName) || "RunningGameStore", hasGameForPID: typeof RunningGameStore.getGameForPID === "function", hasAssetResolver: Boolean(AssetUtils && typeof AssetUtils.fetchAssetIds === "function") });

  const orig = {
    getRunningGames: RunningGameStore.getRunningGames.bind(RunningGameStore),
    getGameForPID: RunningGameStore.getGameForPID ? RunningGameStore.getGameForPID.bind(RunningGameStore) : () => null,
    getVisibleGame: RunningGameStore.getVisibleGame ? RunningGameStore.getVisibleGame.bind(RunningGameStore) : () => null,
    getVisibleRunningGames: RunningGameStore.getVisibleRunningGames ? RunningGameStore.getVisibleRunningGames.bind(RunningGameStore) : () => [],
    getCandidateGames: RunningGameStore.getCandidateGames ? RunningGameStore.getCandidateGames.bind(RunningGameStore) : () => [],
    getRunningDiscordApplicationIds: RunningGameStore.getRunningDiscordApplicationIds
      ? RunningGameStore.getRunningDiscordApplicationIds.bind(RunningGameStore) : () => [],
  };

  let activeGame = null;
  let lastPid = 14820;
  let ws = null;
  let reconnectTimer = null;
  let stopped = false;
  let portIdx = 0;

  const mergeList = (base) => {
    const arr = Array.isArray(base) ? base : [];
    return activeGame ? [activeGame, ...arr.filter((g) => g && g.pid !== activeGame.pid && g.id !== activeGame.id)] : arr;
  };
  RunningGameStore.getRunningGames = () => mergeList(orig.getRunningGames());
  RunningGameStore.getGameForPID = (pid) => (activeGame && pid === activeGame.pid ? activeGame : orig.getGameForPID(pid));
  RunningGameStore.getVisibleGame = () => activeGame || orig.getVisibleGame();
  RunningGameStore.getVisibleRunningGames = () => mergeList(orig.getVisibleRunningGames());
  RunningGameStore.getCandidateGames = () => mergeList(orig.getCandidateGames());
  RunningGameStore.getRunningDiscordApplicationIds = () => {
    const res = orig.getRunningDiscordApplicationIds();
    if (!activeGame) return res;
    if (res instanceof Set || (res && typeof res.has === "function" && typeof res.add === "function")) return new Set([...res, activeGame.id]);
    return Array.isArray(res) ? Array.from(new Set([...res, activeGame.id])) : [activeGame.id];
  };
${CONSOLE_PRIORITY_ENGINE_JS}

  const toEntry = (msg) => ({
    id: msg.game.applicationId, name: msg.game.name, exeName: msg.game.exeName, exePath: msg.game.exePath,
    cmdLine: "C:\\\\Program Files\\\\" + msg.game.name + "\\\\" + msg.game.exeName,
    pid: msg.pid, pidPath: [msg.pid], processName: msg.game.name, start: msg.startedAtMs || Date.now(),
    distributor: msg.game.steamAppId ? "steam" : undefined, sku: msg.game.steamAppId || undefined,
    isLauncher: false, hidden: false,
  });

  const assetCache = new Map();
  let applyChain = Promise.resolve();
  const isMpOrSnowflake = (v) => typeof v === "string" && (/^mp:/i.test(v) || /^\\d{15,22}$/.test(v));
  const normalizeBridgeAsset = async (applicationId, rawImage) => {
    if (!rawImage || typeof rawImage !== "string") return undefined;
    const raw = rawImage.trim();
    if (!raw || raw.length > 300) return undefined;
    if (isMpOrSnowflake(raw)) return raw;
    const appAsset = /^https:\\/\\/cdn\\.discordapp\\.com\\/app-assets\\/\\d+\\/(\\d{15,22})\\.(?:png|jpe?g|webp|gif)(?:\\?.*)?$/i.exec(raw);
    if (appAsset && appAsset[1]) return appAsset[1];
    if (/^https?:\\/\\//i.test(raw) && /^https?:\\/\\/([a-z0-9-]+\\.)*discordapp\\.(com|net)(\\/|$)/i.test(raw)) return undefined;
    const cacheKey = applicationId + "::" + raw;
    if (assetCache.has(cacheKey)) return assetCache.get(cacheKey);
    let resolved;
    if (AssetUtils && typeof AssetUtils.fetchAssetIds === "function") {
      try {
        const ids = await AssetUtils.fetchAssetIds(applicationId, [raw]);
        const first = Array.isArray(ids) ? ids[0] : ids;
        if (isMpOrSnowflake(first)) resolved = first;
        else if (typeof first === "string" && /^https:\\/\\//i.test(first) && !/discordapp\\.(com|net)(\\/|$)/i.test(first)) resolved = first;
      } catch {}
    }
    assetCache.set(cacheKey, resolved);
    return resolved;
  };
  const normalizeBridgeAssets = async (activity) => {
    if (!activity || typeof activity !== "object" || !activity.assets) return activity;
    const large = await normalizeBridgeAsset(activity.application_id, activity.assets.large_image);
    const small = await normalizeBridgeAsset(activity.application_id, activity.assets.small_image);
    const next = Object.assign({}, activity);
    if (!large && !small) { delete next.assets; return next; }
    const nextAssets = Object.assign({}, activity.assets);
    if (large) nextAssets.large_image = large;
    else { delete nextAssets.large_image; delete nextAssets.large_text; delete nextAssets.large_url; }
    if (small) nextAssets.small_image = small;
    else { delete nextAssets.small_image; delete nextAssets.small_text; delete nextAssets.small_url; }
    next.assets = nextAssets;
    return next;
  };

  const applyMessage = (msg) => {
    if (!msg || msg.bridgeId !== CFG.bridgeId) return;
    if (typeof msg.pid === "number") lastPid = msg.pid;
    if (msg.type === "SET_PRIORITY_CONFIG") {
      gpePriority.onConfig(msg.priority);
      return;
    }
    const prev = activeGame;
    if (msg.type === "SET_STATE" && msg.game) {
      activeGame = toEntry(msg);
      gpePriority.onSetState(activeGame.id);
      const baseActivity = msg.activity || null;
      const finish = (activity) => {
        gpePriority.setActivity(activity);
        FluxDispatcher.dispatch({
          type: "RUNNING_GAMES_CHANGE",
          removed: prev && prev.id !== activeGame.id ? [prev] : [],
          added: prev && prev.id === activeGame.id ? [] : [activeGame],
          games: RunningGameStore.getRunningGames(),
        });
        FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: CFG.socketId, pid: msg.pid, activity: activity || null });
      };
      if (baseActivity && baseActivity.assets) {
        applyChain = applyChain
          .then(() => normalizeBridgeAssets(baseActivity))
          .then(finish)
          .catch(() => { const fallback = Object.assign({}, baseActivity); delete fallback.assets; finish(fallback); });
      } else {
        finish(baseActivity);
      }
    } else if (msg.type === "CLEAR") {
      activeGame = null;
      gpePriority.onClear();
      FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: prev ? [prev] : [], added: [], games: RunningGameStore.getRunningGames() });
      FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: CFG.socketId, pid: msg.pid || lastPid, activity: null });
    }
  };

  const scheduleReconnect = () => {
    if (stopped || reconnectTimer) return;
    portIdx = (portIdx + 1) % CFG.ports.length;
    reconnectTimer = setTimeout(() => { reconnectTimer = null; connect(); }, CFG.reconnectMs);
  };

  const connect = () => {
    if (stopped) return;
    const port = CFG.ports[portIdx];
    try { ws = new WebSocket("ws://127.0.0.1:" + port + "/?token=" + encodeURIComponent(CFG.token)); }
    catch { scheduleReconnect(); return; }
    ws.onopen = () => { console.log("[GPE Bridge] Linked to Electron on 127.0.0.1:" + port); gpePriority.sendStatus(); };
    ws.onmessage = (ev) => { try { applyMessage(JSON.parse(String(ev.data))); } catch {} };
    ws.onclose = () => { ws = null; scheduleReconnect(); };
    ws.onerror = () => {};
  };

  window.__gpeBridgeStop = () => {
    stopped = true;
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (ws) { try { ws.close(); } catch {} ws = null; }
    const prev = activeGame;
    activeGame = null;
    gpePriority.dispose();
    for (const [key, fn] of Object.entries(orig)) RunningGameStore[key] = fn;
    try {
      FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: prev ? [prev] : [], added: [], games: RunningGameStore.getRunningGames() });
      FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: CFG.socketId, pid: lastPid, activity: null });
    } catch {}
    delete window.__gpeBridgeStop;
    console.log("[GPE Bridge] Stopped and restored RunningGameStore.");
  };

  connect();
})();`;
}
