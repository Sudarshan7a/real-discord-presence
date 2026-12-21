/**
 * Projection + store hook JS for the Engine B priority snippet.
 *
 * Shares the IIFE closure with CONSOLE_PRIORITY_ENGINE_JS. Wraps every
 * activity getter on LocalActivityStore, SelfPresenceStore (including
 * getLocalPresence + getPrimaryActivity) and PresenceStore (self only),
 * with memoized arrays/objects for React 18 useSyncExternalStore stability.
 * Also intercepts competing LOCAL_ACTIVITY_UPDATE dispatches.
 */
export const CONSOLE_PRIORITY_HOOKS_JS = `
    const isNonPrimary = function (t) { return t === 4 || t === 6; };
    const selfUserId = function () {
      try {
        const me = UserStore && typeof UserStore.getCurrentUser === "function" ? UserStore.getCurrentUser() : null;
        return me && me.id ? String(me.id) : null;
      } catch { return null; }
    };
    const isEmulated = function (a) {
      return Boolean(a && priority.activeAppId && !isNonPrimary(a.type) &&
        String(a.application_id || "") === priority.activeAppId);
    };
    const isSuppressed = function (a) {
      const lower = String((a && a.name) || "").trim().toLowerCase();
      return Boolean(lower && priority.suppressed.has(lower));
    };
    const rankActivity = function (a) {
      if (!a) return 99;
      if (isNonPrimary(a.type)) return 50;
      if (isEmulated(a)) return -1;
      if (isSuppressed(a)) return 40;
      switch (a.type) {
        case 0: return 0;
        case 1: return 1;
        case 5: return 2;
        case 3: return 3;
        case 2: return 4;
        default: return 10;
      }
    };
    const activitySignature = function (list) {
      return list.map(function (a) {
        const ts = (a && a.timestamps) || {};
        return [a && a.type, a && a.application_id, a && a.name, a && a.details, a && a.state, ts.start, ts.end].join(":");
      }).join("|");
    };
    const memoizeValue = function (key, value) {
      if (memo.size >= 48) memo.clear();
      memo.set(key, value);
      return value;
    };
    const logOrder = function (list) {
      const names = list.map(function (a) { return (a && a.name) || "?"; }).join(" > ");
      if (names === lastOrderLog) return;
      lastOrderLog = names;
      gpeLog("activity order: " + names);
    };
    const projectList = function (list, cacheKey) {
      if (!Array.isArray(list) || list.length === 0) return list;
      if (priority.mode === "merged" || !priority.activeAppId) return list;
      let working = list;
      if (priority.mode === "exclusive") {
        const filtered = list.filter(function (a) {
          return isNonPrimary(a && a.type) || isEmulated(a);
        });
        if (filtered.length !== list.length) working = filtered;
      }
      if (working.length <= 1) {
        if (working === list) return list;
        const key = cacheKey + "::" + activitySignature(working);
        const cached = memo.get(key);
        if (cached) return cached;
        logOrder(working);
        return memoizeValue(key, working);
      }
      const indexed = working.map(function (item, idx) {
        return { item: item, idx: idx, r: rankActivity(item) };
      });
      let ordered = working === list;
      if (ordered) {
        for (let i = 1; i < indexed.length; i += 1) {
          if (indexed[i - 1].r > indexed[i].r) { ordered = false; break; }
        }
      }
      if (ordered) return list;
      indexed.sort(function (a, b) { return a.r !== b.r ? a.r - b.r : a.idx - b.idx; });
      const sorted = indexed.map(function (entry) { return entry.item; });
      const key = cacheKey + "::" + activitySignature(sorted);
      const cached = memo.get(key);
      if (cached) return cached;
      logOrder(sorted);
      return memoizeValue(key, sorted);
    };
    const pickPrimary = function (list, fallback) {
      if (priority.mode === "merged" || !priority.activeAppId) return fallback;
      const projected = Array.isArray(list) ? list : [];
      for (const a of projected) {
        if (a && !isNonPrimary(a.type)) return a;
      }
      return fallback;
    };
    const wrap = function (target, key, makeReplacement, label, extra) {
      const fail = function () {
        if (extra) extraMissing.push(label); else missing.push(label);
        return false;
      };
      if (!target || typeof target[key] !== "function") return fail();
      const original = target[key];
      try {
        target[key] = makeReplacement(function () { return original.apply(this, arguments); }, target);
      } catch (e) {
        return fail();
      }
      restores.push(function () { try { target[key] = original; } catch {} });
      if (extra) extraHooked.push(label); else hooked.push(label);
      return true;
    };
    const findIn = function (store, appId) {
      const list = store && typeof store.getActivities === "function" ? store.getActivities() : [];
      for (const a of list) {
        if (a && String(a.application_id || "") === String(appId)) return a;
      }
      return undefined;
    };
    const listOf = function (store) {
      if (!store || typeof store.getActivities !== "function") return [];
      return store.getActivities.apply(store, Array.prototype.slice.call(arguments, 1));
    };

    // 1. LocalActivityStore
    wrap(LocalActivityStore, "getActivities", function (orig) {
      return function () { return projectList(orig.apply(this, arguments), "local:get"); };
    }, "LocalActivityStore.getActivities", false);
    wrap(LocalActivityStore, "getPrimaryActivity", function (orig) {
      return function () {
        if (priority.mode === "merged" || !priority.activeAppId) return orig.apply(this, arguments);
        return pickPrimary(listOf(LocalActivityStore), undefined) || orig.apply(this, arguments);
      };
    }, "LocalActivityStore.getPrimaryActivity", false);
    wrap(LocalActivityStore, "getUnfilteredActivities", function (orig) {
      return function () { return projectList(orig.apply(this, arguments), "local:unfiltered"); };
    }, "LocalActivityStore.getUnfilteredActivities", true);
    wrap(LocalActivityStore, "findActivity", function (orig) {
      return function (predicate) {
        if (priority.mode === "merged" || !priority.activeAppId || typeof predicate !== "function") return orig.apply(this, arguments);
        return listOf(LocalActivityStore).find(predicate);
      };
    }, "LocalActivityStore.findActivity", true);
    wrap(LocalActivityStore, "getApplicationActivity", function (orig) {
      return function (appId) {
        if (priority.mode === "merged" || !priority.activeAppId) return orig.apply(this, arguments);
        return findIn(LocalActivityStore, appId) || orig.apply(this, arguments);
      };
    }, "LocalActivityStore.getApplicationActivity", true);

    // 2. SelfPresenceStore (self profile card + outgoing Gateway PRESENCE_UPDATE)
    wrap(SelfPresenceStore, "getActivities", function (orig) {
      return function () { return projectList(orig.apply(this, arguments), "self:get"); };
    }, "SelfPresenceStore.getActivities", false);
    wrap(SelfPresenceStore, "getPrimaryActivity", function (orig) {
      return function () {
        if (priority.mode === "merged" || !priority.activeAppId) return orig.apply(this, arguments);
        return pickPrimary(listOf(SelfPresenceStore), undefined) || orig.apply(this, arguments);
      };
    }, "SelfPresenceStore.getPrimaryActivity", true);
    wrap(SelfPresenceStore, "getUnfilteredActivities", function (orig) {
      return function () { return projectList(orig.apply(this, arguments), "self:unfiltered"); };
    }, "SelfPresenceStore.getUnfilteredActivities", true);
    wrap(SelfPresenceStore, "getLocalPresence", function (orig) {
      return function () {
        const res = orig.apply(this, arguments);
        if (!res || typeof res !== "object" || !Array.isArray(res.activities)) return res;
        if (priority.mode === "merged" || !priority.activeAppId) return res;
        const nextList = projectList(res.activities, "self:presence");
        if (nextList === res.activities) return res;
        const key = "self:presenceObj::" + (res.status || "") + "::" + (res.since || 0) + "::" + activitySignature(nextList);
        const cached = memo.get(key);
        if (cached) return cached;
        return memoizeValue(key, Object.assign({}, res, { activities: nextList }));
      };
    }, "SelfPresenceStore.getLocalPresence", true);
    wrap(SelfPresenceStore, "findActivity", function (orig) {
      return function (predicate) {
        if (priority.mode === "merged" || !priority.activeAppId || typeof predicate !== "function") return orig.apply(this, arguments);
        return listOf(SelfPresenceStore).find(predicate);
      };
    }, "SelfPresenceStore.findActivity", true);
    wrap(SelfPresenceStore, "getApplicationActivity", function (orig) {
      return function (appId) {
        if (priority.mode === "merged" || !priority.activeAppId) return orig.apply(this, arguments);
        return findIn(SelfPresenceStore, appId) || orig.apply(this, arguments);
      };
    }, "SelfPresenceStore.getApplicationActivity", true);

    // 3. PresenceStore (self only; other users pass through untouched)
    wrap(PresenceStore, "getActivities", function (orig) {
      return function (userId) {
        const list = orig.apply(this, arguments);
        const me = selfUserId();
        if (!me || String(userId) !== me) return list;
        return projectList(list, "presence:get:" + me);
      };
    }, "PresenceStore.getActivities", false);
    wrap(PresenceStore, "getPrimaryActivity", function (orig) {
      return function (userId) {
        const me = selfUserId();
        if (!me || String(userId) !== me || priority.mode === "merged" || !priority.activeAppId) return orig.apply(this, arguments);
        return pickPrimary(listOf(PresenceStore, userId), undefined) || orig.apply(this, arguments);
      };
    }, "PresenceStore.getPrimaryActivity", true);
    wrap(PresenceStore, "getUnfilteredActivities", function (orig) {
      return function (userId) {
        const list = orig.apply(this, arguments);
        const me = selfUserId();
        if (!me || String(userId) !== me) return list;
        return projectList(list, "presence:unfiltered:" + me);
      };
    }, "PresenceStore.getUnfilteredActivities", true);
    wrap(PresenceStore, "findActivity", function (orig) {
      return function (userId, predicate) {
        const me = selfUserId();
        if (!me || String(userId) !== me || priority.mode === "merged" || !priority.activeAppId || typeof predicate !== "function") return orig.apply(this, arguments);
        return listOf(PresenceStore, userId).find(predicate);
      };
    }, "PresenceStore.findActivity", true);
    wrap(PresenceStore, "getApplicationActivity", function (orig) {
      return function (userId, appId) {
        const me = selfUserId();
        if (!me || String(userId) !== me || priority.mode === "merged" || !priority.activeAppId) return orig.apply(this, arguments);
        const list = listOf(PresenceStore, userId);
        for (const a of list) {
          if (a && String(a.application_id || "") === String(appId)) return a;
        }
        return orig.apply(this, arguments);
      };
    }, "PresenceStore.getApplicationActivity", true);

    // RunningGameStore is already wrapped by the main bridge snippet.
    hooked.push("RunningGameStore");

    // 4. Intercept competing LOCAL_ACTIVITY_UPDATE before stores ingest it.
    const shouldBlock = function (action) {
      if (!action || action.type !== "LOCAL_ACTIVITY_UPDATE") return false;
      if (!action.socketId || action.socketId === MY_SOCKET) return false;
      if (!priority.activeAppId || priority.mode === "merged") return false;
      const activity = action.activity;
      if (!activity || typeof activity !== "object") return false;
      if (isNonPrimary(activity.type)) return false;
      if (priority.mode === "exclusive") return true;
      return isSuppressed(activity);
    };
    const rawDispatch = FluxDispatcher && typeof FluxDispatcher.dispatch === "function"
      ? FluxDispatcher.dispatch.bind(FluxDispatcher) : null;
    wrap(FluxDispatcher, "dispatch", function (orig) {
      return function (action) {
        if (shouldBlock(action)) {
          blockedSockets.set(action.socketId, { pid: action.pid, activity: action.activity });
          gpeLog("suppressing competing activity: " + String((action.activity && action.activity.name) || "?"));
          return orig.call(this, Object.assign({}, action, { activity: null }));
        }
        if (action && action.type === "LOCAL_ACTIVITY_UPDATE" &&
            action.activity === null && action.socketId && action.socketId !== MY_SOCKET) {
          blockedSockets.delete(action.socketId);
        }
        return orig.apply(this, arguments);
      };
    }, "FluxDispatcher.LOCAL_ACTIVITY_UPDATE", true);

    const restoreBlocked = function () {
      if (blockedSockets.size === 0) return;
      const saved = Array.from(blockedSockets.entries());
      blockedSockets.clear();
      const send = rawDispatch || FluxDispatcher.dispatch.bind(FluxDispatcher);
      for (const entry of saved) {
        try {
          send({
            type: "LOCAL_ACTIVITY_UPDATE",
            socketId: entry[0],
            pid: entry[1].pid,
            activity: entry[1].activity,
          });
        } catch {}
      }
    };
`;
