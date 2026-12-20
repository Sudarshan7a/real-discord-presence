import { app, shell } from 'electron';
import type { PresenceManager } from '../../src/core/presence-manager';
import { handleIpc } from './ipc-handlers';

export const ALLOWED_GITHUB_ORIGIN = 'https://github.com';
export const ALLOWED_GITHUB_REPO_PATH = '/Sudarshan7a/real-discord-presence';

export function isAllowlistedGithubUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.origin !== ALLOWED_GITHUB_ORIGIN) return false;
  return (
    parsed.pathname === ALLOWED_GITHUB_REPO_PATH ||
    parsed.pathname.startsWith(`${ALLOWED_GITHUB_REPO_PATH}/`)
  );
}

export interface LinksIpcDependencies {
  presence: PresenceManager;
}

export function registerLinksIpcHandlers(deps: LinksIpcDependencies): void {
  handleIpc('app:getMeta', () => ({
    appVersion: app.getVersion(),
    osPlatform: process.platform,
    activeGameId: deps.presence.getSnapshot().activeGameId,
  }));

  handleIpc('links:openExternal', async (_event, url) => {
    if (!isAllowlistedGithubUrl(url)) {
      return { opened: false };
    }
    await shell.openExternal(url);
    return { opened: true };
  });
}
