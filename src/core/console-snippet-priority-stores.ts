/**
 * Store discovery JS injected into the Discord Console Bridge snippet.
 *
 * Resolves Discord Flux stores by exact store name first (`getName()` or
 * `constructor.displayName`), then by distinguishing method shapes. This
 * avoids false positives such as SelfPresenceStore being captured as
 * LocalActivityStore (both expose getActivities + getPrimaryActivity).
 */
export const CONSOLE_PRIORITY_STORES_JS = `
  const gpeLog = function (msg, data) {
    try {
      if (data === undefined) console.log("[GPE Priority] " + msg);
      else console.log("[GPE Priority] " + msg, data);
    } catch {}
  };
  const gpeIsObj = function (v) {
    return Boolean(v) && (typeof v === "object" || typeof v === "function");
  };
  const gpeNotProxy = function (o) {
    return gpeIsObj(o) && o.__gpeProbe_9f8e7d__ === undefined && o.__gpeProbe_2a3b4c__ === undefined;
  };
  const gpeStoreName = function (o) {
    if (!gpeIsObj(o)) return "";
    try {
      if (typeof o.getName === "function") {
        const n = o.getName();
        if (typeof n === "string" && n) return n;
      }
    } catch {}
    try { return (o.constructor && o.constructor.displayName) || ""; } catch { return ""; }
  };
  const gpeShapes = {
    LocalActivityStore: function (o) {
      return typeof o.getActivities === "function" &&
        typeof o.getPrimaryActivity === "function" &&
        typeof o.getCustomStatusActivity === "function" &&
        typeof o.getLocalPresence !== "function";
    },
    SelfPresenceStore: function (o) {
      return typeof o.getActivities === "function" && typeof o.getLocalPresence === "function";
    },
    PresenceStore: function (o) {
      return typeof o.getActivities === "function" &&
        typeof o.getPrimaryActivity === "function" &&
        typeof o.getUserIds === "function" &&
        typeof o.getStatus === "function" &&
        typeof o.getLocalPresence !== "function";
    },
    UserStore: function (o) {
      return typeof o.getCurrentUser === "function" && typeof o.getUser === "function";
    },
  };
  const gpeStoreNames = ["LocalActivityStore", "SelfPresenceStore", "PresenceStore", "UserStore"];
  const gpeStores = { LocalActivityStore: null, SelfPresenceStore: null, PresenceStore: null, UserStore: null };
  const gpeCandidates = [];
  const gpeSeen = new Set();
  const gpeConsider = function (o) {
    if (!gpeNotProxy(o) || gpeSeen.has(o)) return;
    try {
      if (typeof o.getActivities === "function" ||
          typeof o.getCurrentUser === "function" ||
          typeof o.getRunningGames === "function") {
        gpeSeen.add(o);
        gpeCandidates.push(o);
      }
    } catch {}
  };
  for (const req of wpReqs) {
    for (const mod of Object.values((req && req.c) || {})) {
      const exp = mod && mod.exports;
      if (!exp) continue;
      gpeConsider(exp);
      if (gpeIsObj(exp)) {
        try {
          for (const k of Object.getOwnPropertyNames(exp)) {
            if (k !== "prototype" && k !== "length" && k !== "name" && k !== "__esModule") {
              try { gpeConsider(exp[k]); } catch {}
            }
          }
        } catch {}
      }
    }
  }
  for (const name of gpeStoreNames) {
    for (const cand of gpeCandidates) {
      if (gpeStoreName(cand) === name) { gpeStores[name] = cand; break; }
    }
  }
  for (const name of gpeStoreNames) {
    if (gpeStores[name]) continue;
    for (const cand of gpeCandidates) {
      if (Object.values(gpeStores).indexOf(cand) !== -1) continue;
      let ok = false;
      try { ok = gpeShapes[name](cand); } catch {}
      if (ok) { gpeStores[name] = cand; break; }
    }
  }
`;
