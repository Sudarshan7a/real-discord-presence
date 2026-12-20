import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const mainEntry = path.join(root, 'dist', 'electron', 'main', 'index.js');
const docsMedia = path.join(root, 'docs', 'media');
const webMedia = path.join(root, 'website', 'public', 'media');
const electronPath = require('electron');

if (!fs.existsSync(mainEntry)) {
  console.error('Missing dist/electron/main/index.js. Run "pnpm build" before capture.');
  process.exit(1);
}
fs.mkdirSync(docsMedia, { recursive: true });
fs.mkdirSync(webMedia, { recursive: true });

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gpe-media-'));
const userDataDir = path.join(tmpRoot, 'appdata');
const videoDir = path.join(tmpRoot, 'video');
fs.mkdirSync(userDataDir, { recursive: true });
fs.mkdirSync(videoDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const copiedShots = [];

function normalizePng(file, width, height) {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg) return;
  const tmp = `${file}.norm.png`;
  execFileSync(
    ffmpeg,
    ['-y', '-loglevel', 'error', '-i', file, '-vf', `scale=${width}:${height}:flags=lanczos`, tmp],
    { stdio: 'inherit', shell: false }
  );
  fs.renameSync(tmp, file);
}

function writeWebp(pngFile) {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg) return;
  const dest = path.join(webMedia, path.basename(pngFile).replace(/\.png$/, '.webp'));
  execFileSync(
    ffmpeg,
    ['-y', '-loglevel', 'error', '-i', pngFile, '-vf', 'scale=1280:-1:flags=lanczos', '-c:v', 'libwebp', '-quality', '82', dest],
    { stdio: 'inherit', shell: false }
  );
  console.log(`[media] ${path.basename(dest)} (${fs.statSync(dest).size} bytes)`);
}

async function withStill(page, name, width, height, dsf, fn) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: dsf,
    mobile: false,
  });
  await sleep(250);
  await fn();
  const dest = path.join(docsMedia, name);
  await page.screenshot({ path: dest });
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await cdp.detach();
  normalizePng(dest, width * dsf, height * dsf);
  writeWebp(dest);
  copiedShots.push(dest);
  console.log(`[media] ${name} (${fs.statSync(dest).size} bytes)`);
}

async function selectGame(page, title) {
  const filter = page.locator('input[aria-label="Filter games"]').first();
  await filter.fill(title);
  const row = page
    .locator('[data-slot="virtual-sidebar-list"] [role="button"]', { hasText: title })
    .first();
  await row.waitFor({ state: 'visible', timeout: 15000 });
  await row.click();
  await page.waitForFunction(
    (t) => Array.from(document.querySelectorAll('h1')).some((h) => h.textContent?.trim() === t),
    title,
    { timeout: 15000 }
  );
  await sleep(450);
}

const app = await electron.launch({
  executablePath: electronPath,
  args: [mainEntry],
  env: {
    ...process.env,
    APPDATA: userDataDir,
    ELECTRON_RUN_AS_NODE: '',
    ELECTRON_ENABLE_LOGGING: '1',
  },
  recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
});

let videoPath = null;
try {
  const page = await app.firstWindow({ timeout: 30000 });
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) win.setContentSize(1280, 720);
  });
  await page.waitForSelector('[data-slot="virtual-sidebar-list"]', { timeout: 30000 });
  await page.waitForSelector('[data-slot="discord-preview-scope"]', { timeout: 30000 });
  await sleep(1200);

  const dismiss = page.locator('button[aria-label="Dismiss welcome banner"]');
  if (await dismiss.count()) await dismiss.first().click().catch(() => {});
  await sleep(350);

  // 1) VALORANT + live preview still
  await selectGame(page, 'VALORANT');
  const valCard = page.locator('[data-slot="activity-card"]', { hasText: 'Competitive' }).first();
  if (await valCard.count()) await valCard.click();
  await sleep(600);
  await withStill(page, 'hero-studio.png', 1280, 800, 2, async () => {
    await sleep(200);
  });

  // 2) Grid game library
  const clearFilter = page.locator('[aria-label="Clear filter"]').first();
  if (await clearFilter.count()) await clearFilter.click().catch(() => {});
  await sleep(400);
  await page.locator('button[aria-label="Switch Grid / Compact List"]').first().click();
  await page.waitForSelector('[data-slot="virtual-cover-grid"]', { timeout: 10000 });
  await sleep(900);
  await withStill(page, 'game-library.png', 1280, 800, 2, async () => {
    await sleep(200);
  });
  await page.locator('button[aria-label="Switch Grid / Compact List"]').first().click();
  await sleep(600);

  // 3) Genshin Impact endgame composer + Live Signal Inspector
  await selectGame(page, 'Genshin Impact');
  const genCard = page.locator('[data-slot="activity-card"]', { hasText: 'Spiral Abyss' }).first();
  if (await genCard.count()) await genCard.click();
  await sleep(600);
  await page.locator('button[aria-label="Toggle Live Signal Inspector"]').first().click();
  const inspector = page.locator('[data-slot="v4-live-signal-inspector"]');
  await inspector.waitFor({ state: 'visible', timeout: 10000 });
  await sleep(700);
  await withStill(page, 'signal-inspector.png', 1280, 800, 2, async () => {
    await sleep(200);
  });
  const closeInspector = page.locator('button[aria-label="Close Live Signal Inspector"]');
  if (await closeInspector.count()) await closeInspector.first().click().catch(() => {});
  await sleep(500);
  videoPath = await page.video()?.path().catch(() => null);
} finally {
  await app.close().catch(() => {});
}
if (!videoPath) {
  const files = fs.readdirSync(videoDir).filter((f) => f.endsWith('.webm'));
  if (files[0]) videoPath = path.join(videoDir, files[0]);
}
console.log(`[media] raw video: ${videoPath}`);

// 4) Social preview banner (1280x640)
await buildSocialPreview();

// 5) Transcode walkthrough video -> MP4 + GIF
if (videoPath && fs.existsSync(videoPath)) {
  const ffmpeg = resolveFfmpeg();
  const mp4Dest = path.join(docsMedia, 'demo-walkthrough.mp4');
  const gifDest = path.join(docsMedia, 'demo-preview.gif');
  if (!ffmpeg) {
    console.log('[media] ffmpeg not found. Run:');
    console.log(`ffmpeg -y -i "${videoPath}" -c:v libx264 -pix_fmt yuv420p -crf 23 -an -movflags +faststart "${mp4Dest}"`);
    console.log(
      `ffmpeg -y -i "${videoPath}" -vf "fps=12,scale=840:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse" "${gifDest}"`
    );
  } else {
    const speed = 1.45;
    execFileSync(
      ffmpeg,
      ['-y', '-i', videoPath, '-filter:v', `setpts=PTS/${speed}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-an', '-movflags', '+faststart', mp4Dest],
      { stdio: 'inherit', shell: false }
    );
    const palette = path.join(tmpRoot, 'palette.png');
    execFileSync(
      ffmpeg,
      ['-y', '-i', videoPath, '-vf', `setpts=PTS/${speed},fps=8,scale=680:-1:flags=lanczos,palettegen=stats_mode=diff:max_colors=128`, palette],
      { stdio: 'inherit', shell: false }
    );
    execFileSync(
      ffmpeg,
      ['-y', '-i', videoPath, '-i', palette, '-lavfi', `setpts=PTS/${speed},fps=8,scale=680:-1:flags=lanczos[x];[x][1:v]paletteuse`, gifDest],
      { stdio: 'inherit', shell: false }
    );
    copiedShots.push(mp4Dest, gifDest);
    console.log(`[media] demo-walkthrough.mp4 (${fs.statSync(mp4Dest).size} bytes)`);
    console.log(`[media] demo-preview.gif (${fs.statSync(gifDest).size} bytes)`);
  }
}

for (const file of copiedShots) {
  fs.copyFileSync(file, path.join(webMedia, path.basename(file)));
}
if (fs.existsSync(path.join(docsMedia, 'social-preview.png'))) {
  fs.copyFileSync(path.join(docsMedia, 'social-preview.png'), path.join(root, 'assets', 'social-preview.png'));
}
fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log('[media] copied media to docs/media and website/public/media');

function resolveFfmpeg() {
  try {
    const p = require('ffmpeg-static');
    if (p && fs.existsSync(p)) return p;
  } catch {
    // fall through to PATH lookup
  }
  try {
    const out = execFileSync('ffmpeg', ['-version'], { shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    if (out.length > 0) return 'ffmpeg';
  } catch {
    return null;
  }
  return null;
}

async function buildSocialPreview() {
  const shot = path.join(docsMedia, 'hero-studio.png');
  if (!fs.existsSync(shot)) return;
  const b64 = fs.readFileSync(shot).toString('base64');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{width:1280px;height:640px;background:#09090B;color:#F4F4F5;font-family:'Segoe UI',system-ui,sans-serif;overflow:hidden;position:relative}
    .grid{position:absolute;inset:0;background-image:linear-gradient(#181A20 1px,transparent 1px),linear-gradient(90deg,#181A20 1px,transparent 1px);background-size:48px 48px;opacity:.55}
    .wrap{position:relative;display:flex;height:100%;padding:56px 56px 56px 64px;gap:44px;align-items:center}
    .copy{width:440px;flex:0 0 440px}
    .pill{display:inline-flex;align-items:center;gap:8px;border:1px solid #262934;background:#111216;border-radius:999px;padding:7px 14px;font:600 13px 'Consolas',monospace;color:#A1A1AA;letter-spacing:.02em}
    .dot{width:8px;height:8px;border-radius:50%;background:#10B981}
    h1{margin-top:22px;font-size:50px;line-height:1.05;letter-spacing:-.035em;font-weight:800}
    h1 em{font-style:normal;color:#10B981}
    p{margin-top:20px;color:#A1A1AA;font-size:20px;line-height:1.45;max-width:430px}
    .meta{margin-top:30px;display:flex;gap:10px;flex-wrap:wrap}
    .chip{border:1px solid #262934;background:#111216;color:#F4F4F5;border-radius:8px;padding:8px 12px;font:600 13px 'Consolas',monospace}
    .shot{position:relative;flex:1;height:400px;border:1px solid #262934;border-radius:16px;overflow:hidden;background:#111216;box-shadow:0 30px 80px rgba(0,0,0,.55)}
    .shot img{width:100%;height:100%;object-fit:cover;object-position:left top;display:block}
    .glow{position:absolute;right:-120px;top:-140px;width:520px;height:520px;background:radial-gradient(circle,rgba(16,185,129,.16),transparent 65%)}
  </style></head><body><div class="grid"></div><div class="glow"></div><div class="wrap">
    <div class="copy">
      <div class="pill"><span class="dot"></span>Game Presence Launcher · v4</div>
      <h1>Discord Rich Presence.<br><em>Read-only</em> by design.</h1>
      <p>Live match and endgame status for 60+ games. No memory reading. No DLL injection.</p>
      <div class="meta"><span class="chip">Windows 10/11</span><span class="chip">Electron + Rust</span><span class="chip">GPL-3.0</span></div>
    </div>
    <div class="shot"><img src="data:image/png;base64,${b64}" alt="Presence Studio screenshot"></div>
  </div></body></html>`;
  const htmlPath = path.join(tmpRoot, 'social-preview.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  const bannerMain = path.join(tmpRoot, 'banner-main.cjs');
  fs.writeFileSync(
    bannerMain,
    `const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1280, height: 640, useContentSize: true, frame: false, show: true, backgroundColor: '#09090B' });
  win.loadFile(process.env.BANNER_HTML);
});`,
    'utf8'
  );
  const bannerApp = await electron.launch({
    executablePath: electronPath,
    args: [bannerMain],
    env: { ...process.env, BANNER_HTML: htmlPath, ELECTRON_RUN_AS_NODE: '' },
  });
  try {
    const page = await bannerApp.firstWindow({ timeout: 20000 });
    await page.waitForLoadState('load');
    await sleep(600);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 640, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    const dest = path.join(docsMedia, 'social-preview.png');
    await page.screenshot({ path: dest });
    normalizePng(dest, 1280, 640);
    copiedShots.push(dest);
    console.log(`[media] social-preview.png (${fs.statSync(dest).size} bytes)`);
  } finally {
    await bannerApp.close().catch(() => {});
  }
}
