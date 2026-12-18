const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const assetsDest = path.join(root, 'dist', 'assets');

fs.mkdirSync(assetsDest, { recursive: true });

const assetsSrc = path.join(root, 'assets');
if (fs.existsSync(assetsSrc)) {
  fs.cpSync(assetsSrc, assetsDest, { recursive: true });
}

console.log('Copied icon and emblem assets into dist/assets.');
