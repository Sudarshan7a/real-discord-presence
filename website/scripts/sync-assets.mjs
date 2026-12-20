import fs from 'node:fs';
import path from 'node:path';

const webRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(webRoot, '..');

const dossiersPath = path.join(repoRoot, 'src', 'generated', 'v4-dossiers.json');
const dossiers = JSON.parse(fs.readFileSync(dossiersPath, 'utf8'));
const games = (dossiers.dossiers ?? []).map((d) => ({
  packId: d.packId,
  title: d.title,
  category: d.category,
  channels: d.channels ?? [],
  soloLocked: Boolean(d.soloLocked),
  appId: d.appId,
}));
fs.mkdirSync(path.join(webRoot, 'src', 'data'), { recursive: true });
fs.writeFileSync(path.join(webRoot, 'src', 'data', 'games.json'), JSON.stringify(games, null, 2));

const mediaSrc = path.join(repoRoot, 'docs', 'media');
const mediaDest = path.join(webRoot, 'public', 'media');
fs.mkdirSync(mediaDest, { recursive: true });
if (fs.existsSync(mediaSrc)) {
  for (const file of fs.readdirSync(mediaSrc)) {
    if (/\.(png|jpg|jpeg|webp|gif|mp4|webm)$/i.test(file)) {
      fs.copyFileSync(path.join(mediaSrc, file), path.join(mediaDest, file));
    }
  }
}
const social = path.join(repoRoot, 'assets', 'social-preview.png');
if (fs.existsSync(social)) {
  fs.copyFileSync(social, path.join(mediaDest, 'social-preview.png'));
}
const icon = path.join(repoRoot, 'assets', 'icon.png');
if (fs.existsSync(icon)) {
  fs.copyFileSync(icon, path.join(webRoot, 'public', 'icon.png'));
}
console.log(`[website] synced ${games.length} dossiers and media assets`);
