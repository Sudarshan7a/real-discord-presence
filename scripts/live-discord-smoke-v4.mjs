import fs from 'node:fs';
import path from 'node:path';
import { HardenedDiscordIpc } from '../src/discord/ipc-client';
import { discoverDiscordPipes } from '../src/discord/pipe-discovery';

const DEFAULT_APP_ID = '762434991303950386'; // Genshin Impact verified App ID

async function main() {
  const root = process.cwd();
  const holdMs = Number(process.env.SMOKE_HOLD_MS ?? 5000);
  const pipes = await discoverDiscordPipes(DEFAULT_APP_ID, { timeoutMs: 3500 });
  const readyPipes = pipes.filter((p) => p.status === 'available');

  if (readyPipes.length === 0) {
    const failReport = {
      timestamp: new Date().toISOString(),
      discoveredPipes: pipes,
      status: 'SKIPPED_NO_DISCORD_PIPE',
    };
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'logs', 'v4-live-smoke.json'), JSON.stringify(failReport, null, 2) + '\n');
    console.error('No ready discord-ipc pipe detected.');
    process.exit(1);
  }

  await new Promise((r) => setTimeout(r, 500));
  const ipc = new HardenedDiscordIpc({ handshakeTimeoutMs: 6000 });
  const info = await ipc.connect(DEFAULT_APP_ID, readyPipes[0].pipeIndex);
  const startSec = Math.floor(Date.now() / 1000);

  const ackMs = await ipc.setActivity({
    type: 0,
    status_display_type: 2,
    details: 'Spiral Abyss · Floor 12-3',
    state: 'Abyss Floor 12 · 36★',
    timestamps: { start: startSec },
    assets: { large_image: 'genshin_cover', large_text: 'Genshin Impact V4 Smoke' },
  });

  await new Promise((r) => setTimeout(r, holdMs));
  await ipc.setActivity(null);
  await ipc.disconnect();

  const report = {
    timestamp: new Date().toISOString(),
    pipeIndex: info.pipeIndex,
    discordUser: info.username ?? null,
    ackMs,
    holdMs,
    status: 'PASS',
  };
  fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'logs', 'v4-live-smoke.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`Live V4 Discord smoke PASS (pipe=${info.pipeIndex}, ack=${ackMs}ms, user=${info.username ?? 'unknown'}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
