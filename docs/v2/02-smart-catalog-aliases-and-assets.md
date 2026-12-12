# Phase V2-2: Smart Catalog, Multi-Region Aliases, Asset Inspector, & V2 Library Store

## 1. Goal & Non-Goals

### Goal
Transform the game library from basic flat entries into a rich, multi-region, asset-aware store:
1. Upgrade `SavedGame` and `ActivityPreset` schemas to **V2** (activity type, `statusDisplayType`, small badges, clickable URLs, 2 buttons, tags/folders, optional `nameOverride`).
2. Add a **Multi-Region Game Alias Dictionary** (`src/games/regional-aliases.ts`) mapping CN/JP/KR romanized & native titles (e.g., *Mingchao* / *鸣潮* -> *Wuthering Waves*, *Yanyun Shiliu Sheng* / *燕云十六声* -> *Where Winds Meet*, *Gen/Yuan Shen* -> *Genshin Impact*, *ZZZ* / *绝区零* -> *Zenless Zone Zero*, *STALCRAFT* -> *STALZONE*) to official catalog queries.
3. Add a **Developer Portal Asset Inspector** (`src/games/asset-inspector.ts`) fetching `GET /api/v10/oauth2/applications/{appId}/assets` with caching so custom-app users can pick uploaded art keys from a visual gallery instead of guessing keys.
4. Add a **Built-in Small Badge Preset Library** (`src/games/small-badges.ts`) for platforms & statuses (PC, PS5, Xbox, Switch, Mobile, Ranked, Co-op, AFK).
5. Add an **Artwork URL Health Validator** (`src/games/image-validator.ts`) checking `HEAD` reachability, `Content-Type` (`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/avif`), and Discord's 256-char limit before saving.

### Non-Goals
- Do **not** build the UI modals yet (Phase V2-4 will wire these IPC endpoints into the renderer).

---

## 2. Exact File Delta

### CREATE
- `src/games/regional-aliases.ts` — Curated regional/romanized alias map + normalizer integrated into `DiscordGameCatalog.search()`
- `src/games/asset-inspector.ts` — Fetches & caches public Rich Presence asset keys + CDN preview URLs for any `clientId`
- `src/games/small-badges.ts` — Built-in small badge definitions (platform + status presets)
- `src/games/image-validator.ts` — Validates `https://` artwork URLs (static + animated GIF/WebP/AVIF)
- `tests/catalog-aliases-and-assets.test.ts` — Unit tests for alias search, V1->V2 library migration, tag filtering, and asset inspector parsing

### MODIFY
- `src/shared/types.ts` — Expand `SavedGame`, `ActivityPreset`, `AppSettings`, add `PortalAsset`, `SmallBadgePreset`, `ImageValidationResult`
- `src/shared/ipc-contract.ts` — Add `assets:listForApp`, `assets:validateUrl`, `assets:smallBadges`, `games:duplicate`
- `src/games/schema.ts` — Update Zod schemas to V2 with backward-compatible defaults
- `src/games/discord-catalog.ts` — Integrate `regional-aliases.ts` into `search()` ranking and bundled minimal offline seed
- `src/games/library-store.ts` — Persist using `src/storage/migrations.ts` V2 envelope, support tags/folders, duplication, and V2 preset fields
- `electron/main/ipc-handlers.ts` & `electron/preload.ts` — Wire new asset & library IPC channels

---

## 3. Data & Interface Contracts

### 3.1 Expanded V2 Game & Preset Models (`src/shared/types.ts`)
```ts
export interface ActivityPreset {
  id: string;
  label: string;
  activityType?: ActivityType;          // Defaults to game.defaultActivityType or 0
  statusDisplayType?: StatusDisplayType;
  details: string;
  detailsUrl?: string;
  state: string;
  stateUrl?: string;
  largeImageOverride?: string;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string;
  smallText?: string;
  smallUrl?: string;
  partySize?: [number, number];
  durationMinutes?: number;             // Used by Phase V2-3 Scenario Sequences
}

export interface SavedGame {
  id: string;
  clientId: string;
  name: string;
  customNameOverride?: string;          // Experimental optional activity.name override
  defaultActivityType: ActivityType;    // Default: 0 (Playing)
  defaultStatusDisplayType: StatusDisplayType; // Default: 0 (Name)
  iconUrl?: string | null;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string | null;
  smallText?: string;
  smallUrl?: string;
  source: 'catalog' | 'custom';
  regionTag?: string;                   // e.g. 'Global', 'CN', 'JP', 'KR', 'SEA'
  tags: string[];                       // e.g. ['Gacha', 'FPS', 'Cozy']
  enabled: boolean;
  pinned: boolean;
  catalogHints?: string[];
  presets: ActivityPreset[];
  buttons?: PresenceButton[];
}

export interface PortalAsset {
  id: string;
  name: string;
  type: number;
  previewUrl: string; // https://cdn.discordapp.com/app-assets/{appId}/{assetId}.png
}

export interface ImageValidationResult {
  valid: boolean;
  isAssetKey: boolean;
  animated: boolean;
  contentType?: string;
  warning?: string;
}
```

---

## 4. Implementation Specification & Edge Cases

### 4.1 Multi-Region Alias Search (`src/games/regional-aliases.ts`)
- Maintain a clean dictionary mapping common abbreviations, regional romanizations, and native script queries to canonical Discord catalog titles:
  - `mingchao`, `wuwa`, `鸣潮` -> `Wuthering Waves`
  - `yanyun`, `yanyun shiliu sheng`, `燕云十六声` -> `Where Winds Meet`
  - `zzz`, `juequling`, `绝区零` -> `Zenless Zone Zero`
  - `genshin`, `yuanshen`, `原神` -> `Genshin Impact`
  - `hsr`, `xingqiong`, `崩坏：星穹铁道` -> `Honkai: Star Rail`
  - `stalzone`, `stalcraft` -> `STALCRAFT: X` / `STALZONE`
  - `val`, `valo` -> `VALORANT`
  - `cs2`, `csgo` -> `Counter-Strike 2`
  - `lol` -> `League of Legends`
  - `gta5`, `gtav` -> `Grand Theft Auto V`
  - `mc` -> `Minecraft`
  - `petit planet`, `星布谷地` -> `Petit Planet`
- Inside `DiscordGameCatalog.search(query)`:
  1. Expand `query` via alias lookup (e.g., typing `"mingchao"` searches both `"mingchao"` and `"wuthering waves"`).
  2. Deduplicate by `app.id`, ranking exact > alias-exact > prefix > substring.
  3. Always complete in `< 20ms` across ~20,000 entries.

### 4.2 Developer Portal Asset Inspector (`src/games/asset-inspector.ts`)
- Endpoint: `https://discord.com/api/v10/oauth2/applications/${appId}/assets`
- Validate `appId` matches `/^\d{17,20}$/`.
- Cache responses in memory for `10 minutes` per `appId` to avoid Discord API rate limits (`429`).
- On `404`, `429`, or offline network error, return `{ assets: [], error }` gracefully without throwing unhandled errors.
- Map each asset to `{ id, name, type, previewUrl: 'https://cdn.discordapp.com/app-assets/' + appId + '/' + id + '.png' }`.

### 4.3 Artwork URL Health Validator (`src/games/image-validator.ts`)
- If input does not start with `http://` or `https://`: treat as a Developer Portal asset key (`isAssetKey: true`, warn if it contains spaces or uppercase letters since Discord lowercases keys).
- If input starts with `http://`: return `{ valid: false, warning: 'Discord blocks insecure http:// URLs. Use https:// instead.' }`.
- If length > `256`: return `{ valid: false, warning: 'Image URL exceeds Discord\'s 256-character limit.' }`.
- Issue an `AbortController`-guarded `HEAD` request (`4s` timeout):
  - Check `content-type` starts with `image/`.
  - Set `animated: true` for `image/gif`, `image/webp`, or `image/avif` (or `.gif` URL suffix).
  - If `HEAD` returns `405` (server disallows HEAD), return `{ valid: true, warning: 'Could not verify headers; check Live Preview.' }`.

### 4.4 V1 -> V2 Library Migration Defaults
When upgrading V1 `SavedGame` entries inside `LibraryStore`:
- Set `defaultActivityType: 0`, `defaultStatusDisplayType: 0`, `tags: []`.
- Preserve every existing `id`, `clientId`, `name`, `iconUrl`, `presets`, `pinned`, and `enabled` flag untouched.

---

## 5. Verification Gate

```powershell
pnpm typecheck
pnpm test
```

### Pass Criteria
1. `tests/catalog-aliases-and-assets.test.ts` passes:
   - Searching `"mingchao"` and `"yanyun"` resolves *Wuthering Waves* and *Where Winds Meet*.
   - Loading a V1 bare-array `library.json` creates `library.v1.bak.json` and migrates cleanly to V2 without losing any presets.
   - `AssetInspector` parses mocked Discord asset payloads and handles HTTP `429`/offline gracefully.
   - `validateImageInput` rejects `http://` and `>256` char URLs and flags `.gif` as animated.
2. `pnpm start` opens cleanly with existing games intact.
