import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const exe = path.join(root, 'release', 'win-unpacked', 'Game Presence Launcher.exe');
if (!fs.existsSync(exe)) {
  console.error(`Missing packaged executable: ${exe}`);
  process.exit(1);
}
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-smoke-'));
const consoleErrors = [];

const app = await electron.launch({
  executablePath: exe,
  args: [],
  env: { ...process.env, APPDATA: appData, ELECTRON_RUN_AS_NODE: '' },
});
try {
  const page = await app.firstWindow({ timeout: 45000 });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await page.waitForSelector('[data-slot="virtual-sidebar-list"]', { timeout: 45000 });
  await page.waitForSelector('[data-slot="discord-preview-scope"]', { timeout: 45000 });
  const title = await page.title();
  const gameRows = await page.locator('[data-slot="virtual-sidebar-list"] [role="button"]').count();
  const ipcText = await page.locator('button[data-tour="ipc-settings"]').innerText().catch(() => '');
  console.log(JSON.stringify({ ok: true, title, gameRows, ipcText, consoleErrors }, null, 2));
} finally {
  await app.close().catch(() => {});
  fs.rmSync(appData, { recursive: true, force: true });
}
