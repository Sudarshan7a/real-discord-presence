import fs from 'node:fs/promises';
import path from 'node:path';
import { DETECTABLE_API_URL } from '../src/native-engine/detectable-catalog';
import {
  DetectableApplicationSchema,
  type DetectableApplication,
} from '../src/native-engine/priority-registry-types';

const METADATA_PATH = path.resolve(
  process.cwd(),
  'src/shared/discord-game-metadata.json',
);
const OUTPUT_PATH = path.resolve(
  process.cwd(),
  'src/native-engine/detectable-snapshot.json',
);

async function main(): Promise<void> {
  const metadataRaw = await fs.readFile(METADATA_PATH, 'utf8');
  const appIdMatches = new Set(metadataRaw.match(/\b\d{17,20}\b/g) ?? []);
  if (appIdMatches.size === 0) {
    throw new Error(`No Discord Application IDs found in ${METADATA_PATH}`);
  }

  const res = await fetch(DETECTABLE_API_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch detectable catalog: HTTP ${res.status}`);
  }

  const payload: unknown = await res.json();
  if (!Array.isArray(payload)) {
    throw new Error('Unexpected detectable payload shape');
  }

  const subset: DetectableApplication[] = [];
  for (const item of payload) {
    const parsed = DetectableApplicationSchema.safeParse(item);
    if (!parsed.success) continue;
    if (!appIdMatches.has(parsed.data.id)) continue;

    // Keep only win32 executables to keep the bundled snapshot minimal
    subset.push({
      id: parsed.data.id,
      name: parsed.data.name,
      executables: parsed.data.executables.filter(
        (e) => e.os.toLowerCase() === 'win32',
      ),
    });
  }

  subset.sort((a, b) => a.id.localeCompare(b.id));
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(subset, null, 2)}\n`, 'utf8');
  console.log(
    `Wrote ${subset.length} detectable entries (matched from ${appIdMatches.size} IDs) to ${OUTPUT_PATH}`,
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
