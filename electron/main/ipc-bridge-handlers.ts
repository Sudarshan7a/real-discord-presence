import { clipboard } from 'electron';
import type { ConsoleBridgeDriver } from '../../src/core/console-bridge-driver';
import type { ConsoleBridgeServer } from '../../src/core/console-bridge-server';
import { generateConsoleBridgeSnippet } from '../../src/core/console-snippet-generator';
import type { DossierRegistry } from '../../src/core/dossier-registry';
import type { PackRegistry } from '../../src/core/pack-registry';
import type { NativeBridgeTransport } from '../../src/core/presence-manager';
import type { DiscordGameCatalog } from '../../src/games/discord-catalog';
import { repairDiscordAppId } from '../../src/shared/bundled-icons';
import { getDiscordMetadata } from '../../src/shared/discord-game-metadata';
import { STARTER10_BY_PACK_ID, STARTER10_MANIFEST } from '../../src/shared/starter10-manifest';
import type { BridgeStatusSummary } from '../../src/shared/ipc-contract';
import type { PriorityRegistryConfig } from '../../src/native-engine/priority-registry-types';
import type { GameLaunchDescriptor, RpcActivityFrame } from '../../src/shared/native-driver-schema';
import type { SanitizedActivityPayload, SavedGame, SessionSnapshot } from '../../src/shared/types';
import { handleIpc } from './ipc-handlers';

export interface BridgeIpcDependencies {
  bridgeServer: ConsoleBridgeServer;
  getPriorityConfig?: () => PriorityRegistryConfig;
}

export function toBridgeStatusSummary(server: ConsoleBridgeServer): BridgeStatusSummary {
  const s = server.getStatus();
  return { running: s.running, connected: s.connected, clientCount: s.clientCount, port: s.port };
}

export function registerBridgeIpcHandlers(deps: BridgeIpcDependencies): void {
  const { bridgeServer } = deps;
  const snippetOpts = (port: number, token: string) => ({
    port,
    token,
    priority: deps.getPriorityConfig?.(),
  });

  handleIpc('bridge:getStatus', () => toBridgeStatusSummary(bridgeServer));

  handleIpc('bridge:getSnippet', async () => {
    const status = bridgeServer.getStatus();
    const { port, token } = status.port ? { port: status.port, token: status.token } : await bridgeServer.start();
    return { snippet: generateConsoleBridgeSnippet(snippetOpts(port, token)), port };
  });

  handleIpc('bridge:copySnippet', async () => {
    const status = bridgeServer.getStatus();
    const { port, token } = status.port ? { port: status.port, token: status.token } : await bridgeServer.start();
    clipboard.writeText(generateConsoleBridgeSnippet(snippetOpts(port, token)));
    return { copied: true, port, connected: bridgeServer.isConnected() };
  });
}

function splitCliArgs(raw?: string): string[] {
  if (!raw?.trim()) return [];
  const args: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    args.push(m[1] ?? m[2] ?? m[3] ?? '');
  }
  return args;
}

export function createPresenceBridgeAdapter(opts: {
  server: ConsoleBridgeServer;
  driver: ConsoleBridgeDriver;
  catalog: DiscordGameCatalog;
  packRegistry: PackRegistry;
  dossierRegistry?: DossierRegistry;
}): NativeBridgeTransport {
  const { server, driver, catalog, packRegistry, dossierRegistry } = opts;

  const resolveDescriptor = (game: SavedGame): GameLaunchDescriptor => {
    const appId = repairDiscordAppId(game.clientId) || game.clientId;
    const starter =
      STARTER10_BY_PACK_ID.get(game.id) ??
      STARTER10_MANIFEST.find((e) => e.applicationId === appId);
    const meta = getDiscordMetadata(game.id, appId);
    const allCatalog = catalog.listAll();
    const cat =
      allCatalog.find((c) => c.id === appId) ??
      allCatalog.find((c) => c.name.toLowerCase() === game.name.toLowerCase()) ??
      null;
    const pack = packRegistry.resolveByGameId(game.id)?.pack;
    const dossier =
      dossierRegistry?.getByPackId(game.id) ??
      (appId ? dossierRegistry?.getFirstByAppId(appId) ?? undefined : undefined);

    const steamSku =
      cat?.third_party_skus?.find((s) => s.distributor.toLowerCase() === 'steam' && s.id)?.id ??
      meta?.steamAppId ??
      starter?.fallbackSteamAppId ??
      null;

    const catWin32 = cat?.executables?.find((e) => e.os === 'win32' && !e.is_launcher);
    const metaWin32 = meta?.executables[0];
    const overrideRel = game.stubOverrideExecutableName?.trim() || null;
    const rawRel =
      overrideRel ??
      starter?.fallbackRelativePath ??
      catWin32?.name ??
      metaWin32?.name ??
      pack?.executables[0] ??
      dossier?.processNames[0] ??
      `${game.id}.exe`;
    const cleanRel = rawRel.replace(/^>+/, '').replace(/^[/\\]+/, '').replace(/\\/g, '/');
    const exeName = overrideRel
      ? cleanRel.split('/').pop() ?? `${game.id}.exe`
      : starter?.fallbackExeName ?? cleanRel.split('/').pop() ?? `${game.id}.exe`;

    const resolvedArgs =
      starter?.fallbackArguments && starter.fallbackArguments.length > 0
        ? starter.fallbackArguments
        : splitCliArgs(catWin32?.arguments ?? metaWin32?.arguments);

    // Send Discord's official detectable/canonical name for RunningGameStore unless custom-overridden
    const canonicalName =
      game.customNameOverride?.trim() ||
      cat?.name ||
      meta?.discordName ||
      dossier?.title ||
      pack?.title ||
      game.name;

    return {
      packId: starter?.packId ?? game.id,
      applicationId: appId,
      name: canonicalName,
      exeName,
      relativePath: cleanRel,
      arguments: resolvedArgs,
      steamAppId: steamSku,
      steamInstallDir: starter?.fallbackSteamInstallDir ?? null,
      antiCheatGuard: starter?.antiCheatGuard ?? 'none',
    };
  };

  return {
    isConnected: () => server.isConnected(),
    publish: async (game: SavedGame, payload: SanitizedActivityPayload, snapshot: SessionSnapshot) => {
      const descriptor = resolveDescriptor(game);
      const frame: RpcActivityFrame = {
        applicationId: descriptor.applicationId,
        name: payload.name ?? descriptor.name,
        type: payload.type,
        statusDisplayType: payload.status_display_type ?? 0,
        details: payload.details,
        detailsUrl: payload.details_url,
        state: payload.state,
        stateUrl: payload.state_url,
        startTimestamp: payload.timestamps?.start ?? snapshot.startTimestamp ?? undefined,
        endTimestamp: payload.timestamps?.end ?? snapshot.endTimestamp ?? undefined,
        largeImage: payload.assets?.large_image,
        largeText: payload.assets?.large_text,
        largeUrl: payload.assets?.large_url,
        smallImage: payload.assets?.small_image,
        smallText: payload.assets?.small_text,
        smallUrl: payload.assets?.small_url,
        partySize: payload.party?.size,
        buttons: payload.buttons,
      };
      await driver.start(descriptor, frame);
    },
    clear: async () => {
      await driver.stop();
    },
  };
}
