import type { GameDossier } from './dossier-schema';
import type { ComposableActivityTemplate, GameActivityPack, ModifierSlot } from './pack-schema';
import type { CatalogGame, SavedGame } from './types';
import { repairDiscordAppId } from './bundled-icons';
import { getDiscordMetadata, getExecutableBasename } from './discord-game-metadata';

const DOSSIER_GENRE_MAP: Record<GameDossier['category'], string> = {
  flagship: 'gacha-arpg',
  competitive: 'tactical-fps',
  arpg_extraction: 'extraction',
  mmo_sim_indie: 'mmorpg',
};

function dossierCluster(channels: readonly GameDossier['channels'][number][]): GameActivityPack['primaryCluster'] {
  if (channels.includes('C1')) return 'A_LOCAL_API';
  if (channels.includes('C2')) return 'B_LOG_TAIL';
  if (channels.includes('C4')) return 'D_PASSIVE_OCR';
  return 'C_WINDOW_MOD';
}

function simplifyMustacheTemplate(raw: string, defaults: Record<string, string>): string {
  const cleaned = raw
    .replace(/\{\{#if\s+[^}]+\}\}/g, '')
    .replace(/\{\{\/if\}\}/g, '')
    .replace(/\{\{else\}\}/g, '')
    .replace(/\s+·\s*$/g, '')
    .replace(/^\s*·\s+/g, '')
    .trim();
  // Ensure every referenced placeholder exists in defaults
  return cleaned.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_m, key: string) =>
    key in defaults ? `{{${key}}}` : ''
  ).replace(/(\s*·\s*){2,}/g, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '').trim();
}

function formatSlotLabel(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Converts a compiled V4 GameDossier into a UI-ready GameActivityPack so
 * dossier-only curated games work natively in Stage Composer, Preview & Library.
 */
export function dossierToActivityPack(dossier: GameDossier): GameActivityPack {
  const appId = repairDiscordAppId(dossier.appId);
  const meta = getDiscordMetadata(dossier.packId, appId);
  const fieldValues = new Map<string, Set<string>>();

  for (const replay of dossier.replays ?? []) {
    for (const sig of replay.signals) {
      for (const [k, v] of Object.entries(sig.fields)) {
        if (typeof v !== 'string' && typeof v !== 'number') continue;
        const val = String(v).trim();
        if (!val) continue;
        let set = fieldValues.get(k);
        if (!set) {
          set = new Set();
          fieldValues.set(k, set);
        }
        set.add(val);
      }
    }
  }

  const slots: Record<string, ModifierSlot> = {};
  const defaults: Record<string, string> = {};
  for (const [key, set] of fieldValues) {
    const options = [...set];
    const first = options[0] ?? '';
    if (!first) continue;
    defaults[key] = first;
    slots[key] = {
      id: key,
      label: formatSlotLabel(key),
      options,
      defaultValue: first,
      allowCustomInput: true,
    };
  }

  const detailsTemplate = simplifyMustacheTemplate(
    dossier.templates?.details ?? `Playing ${dossier.title}`,
    defaults
  ) || `Playing ${dossier.title}`;
  const stateTemplate = simplifyMustacheTemplate(
    dossier.templates?.state ?? 'In Match',
    defaults
  ) || 'In Match';

  const activities: ComposableActivityTemplate[] = [
    {
      id: 'primary-session',
      category: 'multiplayer',
      label: 'Active Session',
      detailsTemplate,
      stateTemplate,
      statusDisplayType: 2,
      socialPillars: ['Flex'],
      slots,
      ...(dossier.soloLocked ? { party: { defaultCurrent: 1, max: 1 } } : {}),
      timestampPolicy: 'activity',
      assets: {
        largeImage: dossier.templates?.largeImage ?? `${dossier.packId}_cover`,
        largeText: dossier.templates?.largeImageText ?? dossier.title,
      },
    },
    {
      id: 'lobby-chill',
      category: 'social',
      label: 'In Lobby / Menu',
      detailsTemplate: `In ${dossier.title} Lobby`,
      stateTemplate: 'Preparing loadout',
      statusDisplayType: 2,
      socialPillars: ['Vibe', 'LFG'],
      slots: {},
      timestampPolicy: 'session',
      assets: {
        largeImage: dossier.templates?.largeImage ?? `${dossier.packId}_cover`,
        largeText: dossier.templates?.largeImageText ?? dossier.title,
      },
    },
  ];

  const exes = Array.from(
    new Set([
      ...dossier.processNames,
      ...(meta?.executables.map((e) => getExecutableBasename(e.name)) ?? []),
    ])
  ).filter(Boolean);

  const shortAliases = Array.from(
    new Set(
      [meta?.discordName, meta?.rpcName]
        .filter((v): v is string => Boolean(v && v.trim() && v !== dossier.title))
    )
  );

  return {
    packVersion: '4.0.0',
    gameId: dossier.packId,
    title: dossier.title,
    aliases: shortAliases.length > 0 ? { short: shortAliases } : {},
    discordAppId: appId,
    executables: exes,
    genre: DOSSIER_GENRE_MAP[dossier.category] ?? 'competitive',
    nativeRpcPolicy: {
      hasNativeRpc: false,
      defaultYieldToNative: true,
      missingFields: [],
    },
    antiCheat: {
      name: 'Standard Process Watch',
      kernelLevel: false,
      warnings: [],
    },
    primaryCluster: dossierCluster(dossier.channels),
    activities,
    sessionFlows: [],
  };
}

/**
 * Converts any SavedGame (including Discord Catalog 25k games and user custom
 * entries) into a full GameActivityPack for Stage Composer & Discord Preview.
 */
export function savedGameToActivityPack(
  game: SavedGame,
  catalogMatch?: CatalogGame | null
): GameActivityPack {
  const repairedId = repairDiscordAppId(game.clientId);
  const meta = getDiscordMetadata(game.id, repairedId);
  const appId = /^\d{17,20}$/.test(repairedId)
    ? repairedId
    : meta?.appId ?? '00000000000000000';
  const title = game.customNameOverride?.trim() || game.name;

  const catalogExes = (catalogMatch?.executables ?? [])
    .filter((e) => e.os === 'win32' && !e.is_launcher)
    .map((e) => getExecutableBasename(e.name));
  const metaExes = meta?.executables.map((e) => getExecutableBasename(e.name)) ?? [];
  const exes = Array.from(
    new Set([
      ...(game.stubOverrideExecutableName ? [game.stubOverrideExecutableName] : []),
      ...metaExes,
      ...catalogExes,
    ])
  ).filter(Boolean);

  const presets = game.presets.length > 0
    ? game.presets
    : [{ id: 'default', label: 'Playing', details: `Playing ${title}`, state: 'In Game' }];

  const activities: ComposableActivityTemplate[] = presets.map((p) => ({
    id: p.id,
    category: 'multiplayer',
    label: p.label,
    detailsTemplate: p.details || `Playing ${title}`,
    stateTemplate: p.state || '',
    statusDisplayType: p.statusDisplayType ?? game.defaultStatusDisplayType ?? 2,
    socialPillars: ['Vibe'],
    slots: {},
    ...(p.partySize
      ? { party: { defaultCurrent: p.partySize[0], max: p.partySize[1] } }
      : {}),
    timestampPolicy: 'activity',
    assets: {
      largeImage: p.largeImageOverride || game.iconUrl || `${game.id}_cover`,
      largeText: p.largeText || game.largeText || title,
      ...(p.smallImage || game.smallImage ? { smallImage: p.smallImage || game.smallImage || undefined } : {}),
      ...(p.smallText || game.smallText ? { smallText: p.smallText || game.smallText } : {}),
    },
  }));

  const shortAliases = Array.from(
    new Set(
      [
        ...(game.catalogHints ?? []),
        ...(catalogMatch?.aliases ?? []),
        meta?.discordName,
        meta?.rpcName,
      ].filter((v): v is string => Boolean(v && v.trim() && v !== title))
    )
  );

  return {
    packVersion: '4.0.0',
    gameId: game.id,
    title,
    aliases: shortAliases.length > 0 ? { short: shortAliases } : {},
    discordAppId: appId,
    executables: exes,
    genre: 'action-adventure',
    nativeRpcPolicy: {
      hasNativeRpc: false,
      defaultYieldToNative: true,
      missingFields: [],
    },
    antiCheat: {
      name: 'Standard Process Watch',
      kernelLevel: false,
      warnings: [],
    },
    primaryCluster: 'E_MANUAL_FLOW',
    activities,
    sessionFlows: [],
  };
}
