import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

await esbuild.build({
  entryPoints: [path.join(root, 'electron', 'renderer', 'app.ts')],
  outfile: path.join(root, 'dist', 'electron', 'renderer', 'app.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['chrome130'],
  sourcemap: true,
});

console.log('Bundled renderer with esbuild -> dist/electron/renderer/app.js');
