import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Builds each Rust sidecar in release mode (shell: false) and copies the
 * resulting Windows binaries into sidecar/bin for electron-builder packaging.
 */
const root = path.resolve(import.meta.dirname, '..');
const crates = ['presence-stub', 'presence-vision-sidecar', 'presence-audio-sidecar'];
const binDir = path.join(root, 'sidecar', 'bin');
fs.mkdirSync(binDir, { recursive: true });

for (const crate of crates) {
  const manifest = path.join(root, 'sidecar', crate, 'Cargo.toml');
  console.log(`[sidecars] cargo build --release ${crate}`);
  execFileSync('cargo', ['build', '--release', '--manifest-path', manifest], {
    stdio: 'inherit',
    shell: false,
  });
  const built = path.join(root, 'sidecar', crate, 'target', 'release', `${crate}.exe`);
  if (!fs.existsSync(built)) {
    throw new Error(`Expected sidecar binary was not produced: ${built}`);
  }
  const dest = path.join(binDir, `${crate}.exe`);
  fs.copyFileSync(built, dest);
  console.log(`[sidecars] copied ${path.relative(root, dest)} (${fs.statSync(dest).size} bytes)`);
}
