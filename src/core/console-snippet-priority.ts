import { CONSOLE_PRIORITY_HOOKS_JS } from './console-snippet-priority-hooks';
import { CONSOLE_PRIORITY_STORES_JS } from './console-snippet-priority-stores';

/**
 * Engine B priority engine injected into the Discord Console Bridge snippet.
 *
 * Runs inside Discord Desktop's renderer console. It does two layers:
 *  1. Wraps every activity getter across LocalActivityStore, SelfPresenceStore
 *     (including getLocalPresence + getPrimaryActivity) and PresenceStore
 *     (including getPrimaryActivity for self only), with memoized arrays and
 *     objects so React 18 useSyncExternalStore never sees unstable snapshots.
 *  2. Intercepts competing LOCAL_ACTIVITY_UPDATE actions (for example Freebuff
 *     RPC SET_ACTIVITY frames) before stores ingest them. Exclusive mode blocks
 *     all competing apps; top_priority blocks suppressed app names. Blocked
 *     sockets are saved and restored when the emulated game stops.
 */
export const CONSOLE_PRIORITY_ENGINE_JS = `
  const gpePriority = (() => {
${CONSOLE_PRIORITY_STORES_JS}
    const rawCfg = CFG.priority || {};
    const priority = {
      mode: rawCfg.priorityMode || "top_priority",
      suppressed: new Set((rawCfg.suppressedAppNames || []).map(function (n) {
        return String(n).trim().toLowerCase();
      }).filter(Boolean)),
      activeAppId: null,
    };
    const MY_SOCKET = CFG.socketId;
    let lastActivity = null;
    const memo = new Map();
    const restores = [];
    const hooked = [];
    const missing = [];
    const extraHooked = [];
    const extraMissing = [];
    const blockedSockets = new Map();
    let lastOrderLog = "";

    const LocalActivityStore = gpeStores.LocalActivityStore;
    const SelfPresenceStore = gpeStores.SelfPresenceStore;
    const PresenceStore = gpeStores.PresenceStore;
    const UserStore = gpeStores.UserStore;
${CONSOLE_PRIORITY_HOOKS_JS}
    const sendStatus = function () {
      if (!ws || ws.readyState !== 1) return;
      try {
        ws.send(JSON.stringify({
          type: "bridge:store_hook_status",
          payload: {
            connected: true,
            hookedStores: hooked.slice(),
            missingStores: missing.slice(),
            priorityMode: priority.mode,
            updatedAtMs: Date.now(),
          },
        }));
      } catch {}
    };

    const onConfig = function (cfg) {
      if (!cfg) return;
      restoreBlocked();
      if (cfg.priorityMode) priority.mode = cfg.priorityMode;
      priority.suppressed = new Set((cfg.suppressedAppNames || []).map(function (n) {
        return String(n).trim().toLowerCase();
      }).filter(Boolean));
      memo.clear();
      lastOrderLog = "";
      gpeLog("config applied", { mode: priority.mode, suppressed: Array.from(priority.suppressed) });
      sendStatus();
      try {
        FluxDispatcher.dispatch({
          type: "LOCAL_ACTIVITY_UPDATE",
          socketId: CFG.socketId,
          pid: lastPid,
          activity: lastActivity,
        });
      } catch {}
    };

    const onSetState = function (appId) {
      priority.activeAppId = appId || null;
      memo.clear();
      lastOrderLog = "";
      gpeLog("active game set", { appId: priority.activeAppId, mode: priority.mode });
      sendStatus();
    };

    const setActivity = function (activity) {
      lastActivity = activity || null;
    };

    const onClear = function () {
      priority.activeAppId = null;
      lastActivity = null;
      memo.clear();
      lastOrderLog = "";
      gpeLog("active game cleared");
      restoreBlocked();
      sendStatus();
    };

    const inspect = function () {
      const me = selfUserId();
      const names = function (list) {
        return (Array.isArray(list) ? list : []).map(function (a) {
          return (a && a.type) + ":" + ((a && a.name) || "?");
        });
      };
      let selfPrimary = null;
      let presencePrimary = null;
      let localPresenceTop = null;
      try {
        const sp = SelfPresenceStore && SelfPresenceStore.getPrimaryActivity ? SelfPresenceStore.getPrimaryActivity() : null;
        selfPrimary = sp ? sp.name || null : null;
        const lp = SelfPresenceStore && SelfPresenceStore.getLocalPresence ? SelfPresenceStore.getLocalPresence() : null;
        localPresenceTop = lp && Array.isArray(lp.activities) && lp.activities[0] ? lp.activities[0].name || null : null;
      } catch {}
      try {
        const pp = PresenceStore && PresenceStore.getPrimaryActivity && me ? PresenceStore.getPrimaryActivity(me) : null;
        presencePrimary = pp ? pp.name || null : null;
      } catch {}
      return {
        mode: priority.mode,
        activeAppId: priority.activeAppId,
        suppressed: Array.from(priority.suppressed),
        hooked: hooked.slice(),
        missing: missing.slice(),
        extraHooked: extraHooked.slice(),
        extraMissing: extraMissing.slice(),
        local: names(LocalActivityStore && LocalActivityStore.getActivities ? LocalActivityStore.getActivities() : []),
        self: names(SelfPresenceStore && SelfPresenceStore.getActivities ? SelfPresenceStore.getActivities() : []),
        selfPrimary: selfPrimary,
        presencePrimary: presencePrimary,
        localPresenceTop: localPresenceTop,
        blockedSockets: Array.from(blockedSockets.keys()),
      };
    };

    const dispose = function () {
      priority.activeAppId = null;
      lastActivity = null;
      memo.clear();
      for (let i = restores.length - 1; i >= 0; i -= 1) {
        try { restores[i](); } catch {}
      }
      restores.length = 0;
      restoreBlocked();
      try { if (window.__gpePriority && window.__gpePriority.__gpe) delete window.__gpePriority; } catch {}
    };

    try { window.__gpePriority = { __gpe: true, inspect: inspect }; } catch {}
    gpeLog("v3 installed", inspect());

    return {
      onConfig: onConfig,
      onSetState: onSetState,
      setActivity: setActivity,
      onClear: onClear,
      sendStatus: sendStatus,
      inspect: inspect,
      dispose: dispose,
    };
  })();
`;
