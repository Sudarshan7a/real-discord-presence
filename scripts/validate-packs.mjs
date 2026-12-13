import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const ASSET_KEY_RE = /^[a-zA-Z0-9_-]{1,256}$/;

function isStrictHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidAssetRef(value) {
  const t = String(value ?? '').trim();
  if (!t || t.length > 256) return false;
  if (t.includes('://') || t.includes(':')) return isStrictHttpsUrl(t);
  return ASSET_KEY_RE.test(t);
}

const HttpsUrlSchema = z.string().min(1).max(512).refine(isStrictHttpsUrl);
const AssetRefSchema = z.string().min(1).max(256).refine(isValidAssetRef);

const PackSchema = z.object({
  packVersion: z.string().min(1),
  gameId: z.string().min(1).regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(100),
  aliases: z.object({
    cn: z.array(z.string()).optional(),
    jp: z.array(z.string()).optional(),
    kr: z.array(z.string()).optional(),
    short: z.array(z.string()).optional(),
  }),
  discordAppId: z.string().regex(/^\d{17,20}$/),
  executables: z.array(z.string().min(1)),
  nativeRpcPolicy: z.object({
    hasNativeRpc: z.boolean(),
    defaultYieldToNative: z.boolean(),
    missingFields: z.array(z.string()),
  }),
  antiCheat: z.object({
    name: z.string().min(1),
    kernelLevel: z.boolean(),
    warnings: z.array(z.string()),
  }),
  primaryCluster: z.enum(['A_LOCAL_API', 'B_LOG_TAIL', 'C_WINDOW_MOD', 'D_PASSIVE_OCR', 'E_MANUAL_FLOW']),
  activities: z.array(
    z.object({
      id: z.string().min(1),
      category: z.enum(['endgame', 'story', 'farming', 'multiplayer', 'social']),
      label: z.string().min(1).max(64),
      detailsTemplate: z.string().max(256),
      stateTemplate: z.string().max(256),
      statusDisplayType: z.union([z.literal(0), z.literal(1), z.literal(2)]),
      socialPillars: z.array(z.enum(['Flex', 'LFG', 'Discovery', 'Drama', 'Vibe'])).min(1),
      slots: z.record(z.string(), z.object({ id: z.string(), label: z.string(), options: z.array(z.string()).min(1), defaultValue: z.string() })),
      timestampPolicy: z.enum(['session', 'activity', 'countdown']),
      assets: z.object({ largeImage: AssetRefSchema, smallImage: AssetRefSchema.optional() }),
      urls: z.object({ detailsUrl: HttpsUrlSchema.optional(), stateUrl: HttpsUrlSchema.optional() }).optional(),
    })
  ).min(1),
  sessionFlows: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), steps: z.array(z.any()).min(1) })),
});

const archRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs/archetypes/universal-archetypes.json'), 'utf8'));
const archetypes = archRaw.map((item) => PackSchema.parse(item));

const curated = [];
for (const file of fs.readdirSync(path.join(ROOT, 'packs/core'))) {
  if (!file.endsWith('.json')) continue;
  curated.push(PackSchema.parse(JSON.parse(fs.readFileSync(path.join(ROOT, 'packs/core', file), 'utf8'))));
}
for (const file of fs.readdirSync(path.join(ROOT, 'packs/expansion'))) {
  if (!file.endsWith('.json')) continue;
  const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs/expansion', file), 'utf8'));
  for (const item of items) curated.push(PackSchema.parse(item));
}

const ids = new Set();
for (const pack of [...archetypes, ...curated]) {
  if (ids.has(pack.gameId)) {
    throw new Error(`Duplicate gameId detected: ${pack.gameId}`);
  }
  ids.add(pack.gameId);
}

if (archetypes.length !== 12) throw new Error(`Expected 12 archetypes, got ${archetypes.length}`);
if (curated.length !== 61) throw new Error(`Expected 61 flagship packs, got ${curated.length}`);

console.log(`Validated ${curated.length} curated flagship packs + ${archetypes.length} universal archetypes (0 errors).`);
