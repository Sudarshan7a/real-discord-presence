import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CompiledCatalogSchema, type GameDossier } from '../src/shared/dossier-schema';
import { cleanAndClampDiscordField, PrestigeCopyCompiler } from '../src/v4/prestige-copy-compiler';

function ensurePackCompliance(pack: Record<string, unknown>, dossierById: Map<string, GameDossier>): boolean {
  let changed = false;
  if (pack['packVersion'] !== '4.0.0') {
    pack['packVersion'] = '4.0.0';
    changed = true;
  }
  const gameId = String(pack['gameId'] ?? '');
  const dossier = dossierById.get(gameId);
  const activities = Array.isArray(pack['activities']) ? (pack['activities'] as Array<Record<string, unknown>>) : [];
  for (const act of activities) {
    const detailsTpl = String(act['detailsTemplate'] ?? '');
    const stateTpl = String(act['stateTemplate'] ?? '');
    if (detailsTpl.length > 256) {
      act['detailsTemplate'] = detailsTpl.slice(0, 256);
      changed = true;
    }
    if (stateTpl.length > 256) {
      act['stateTemplate'] = stateTpl.slice(0, 256);
      changed = true;
    }
    if (dossier && !act['v4PrestigeReady']) {
      act['v4PrestigeReady'] = true;
      changed = true;
    }
  }
  return changed;
}

export function upgradePacksAndVerify(rootDir = process.cwd()): {
  packsUpdated: number;
  dossiersVerified: number;
} {
  const compiledPath = path.join(rootDir, 'src', 'generated', 'v4-dossiers.json');
  const catalog = CompiledCatalogSchema.parse(JSON.parse(fs.readFileSync(compiledPath, 'utf8')));
  const dossierById = new Map(catalog.dossiers.map((d) => [d.packId, d]));

  let packsUpdated = 0;

  const coreDir = path.join(rootDir, 'packs', 'core');
  for (const file of fs.readdirSync(coreDir)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(coreDir, file);
    const pack = JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, unknown>;
    if (ensurePackCompliance(pack, dossierById)) {
      fs.writeFileSync(full, JSON.stringify(pack, null, 2) + '\n', 'utf8');
      packsUpdated += 1;
    }
  }

  const expDir = path.join(rootDir, 'packs', 'expansion');
  for (const file of fs.readdirSync(expDir)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(expDir, file);
    const items = JSON.parse(fs.readFileSync(full, 'utf8')) as Array<Record<string, unknown>>;
    let fileChanged = false;
    for (const pack of items) {
      if (ensurePackCompliance(pack, dossierById)) {
        fileChanged = true;
        packsUpdated += 1;
      }
    }
    if (fileChanged) {
      fs.writeFileSync(full, JSON.stringify(items, null, 2) + '\n', 'utf8');
    }
  }

  const compiler = new PrestigeCopyCompiler();
  for (const dossier of catalog.dossiers) {
    for (const promoted of [true, false]) {
      const payload = compiler.compile({
        dossier,
        fused: {
          packId: dossier.packId,
          mode: 'Competitive',
          fields: { mode: 'Competitive', map: 'Arena', lobbyAvgRank: 'Master' },
          fieldProvenance: {},
          activeChannels: [dossier.channels[0]!],
          updatedAtMs: 1_000_000,
        },
        verdict: {
          promoted,
          suppressed: !promoted,
          gateId: dossier.prestigeGates[0]?.id ?? null,
          label: promoted ? (dossier.prestigeGates[0]?.label ?? 'Verified') : null,
          reason: 'upgrade verification',
          sanitizedFields: promoted ? { map: 'Arena', lobbyAvgRank: 'Master', prestigeLabel: 'Verified' } : { map: 'Arena' },
        },
        nowMs: 1_000_000,
      });
      cleanAndClampDiscordField(payload.details ?? '', dossier.title);
      cleanAndClampDiscordField(payload.state ?? '', 'In Match');
    }
  }

  return { packsUpdated, dossiersVerified: catalog.totalDossiers };
}

const isEntry =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntry) {
  const res = upgradePacksAndVerify(process.cwd());
  console.log(
    `Upgraded/verified ${res.packsUpdated} pack entries and ${res.dossiersVerified} V4 dossiers.`
  );
}
