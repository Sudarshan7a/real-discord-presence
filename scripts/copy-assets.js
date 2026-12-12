const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const rendererDest = path.join(root, 'dist', 'electron', 'renderer');
const assetsDest = path.join(root, 'dist', 'assets');

fs.mkdirSync(rendererDest, { recursive: true });
fs.mkdirSync(assetsDest, { recursive: true });

for (const file of ['index.html', 'styles.css']) {
  fs.copyFileSync(
    path.join(root, 'electron', 'renderer', file),
    path.join(rendererDest, file)
  );
}

const assetsSrc = path.join(root, 'assets');
if (fs.existsSync(assetsSrc)) {
  for (const entry of fs.readdirSync(assetsSrc)) {
    fs.copyFileSync(path.join(assetsSrc, entry), path.join(assetsDest, entry));
  }
}

console.log('Copied renderer and icon assets into dist/.');
