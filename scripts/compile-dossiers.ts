import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  type CompiledCatalog,
  CompiledCatalogSchema,
  type GameDossier,
  GameDossierSchema,
} from '../src/shared/dossier-schema';

function walkDossierFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDossierFiles(full, acc);
    } else if (entry.name.endsWith('.json')) {
      acc.push(full);
    }
  }
  return acc;
}

export function compileDossiersFromDir(
  dossiersDir: string,
  outFile?: string
): CompiledCatalog {
  const files = walkDossierFiles(dossiersDir);
  const dossiers: GameDossier[] = [];
  const seenIds = new Set<string>();

  for (const file of files) {
    const rawText = fs.readFileSync(file, 'utf8');
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch (err) {
      throw new Error(
        `Invalid JSON in dossier ${file}: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const parsed = GameDossierSchema.safeParse(rawJson);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
        .join('; ');
      throw new Error(`Dossier validation failed (${file}): ${issues}`);
    }

    if (seenIds.has(parsed.data.packId)) {
      throw new Error(`Duplicate packId detected: ${parsed.data.packId} (${file})`);
    }
    seenIds.add(parsed.data.packId);
    dossiers.push(parsed.data);
  }

  dossiers.sort((a, b) => a.packId.localeCompare(b.packId));

  const catalog: CompiledCatalog = CompiledCatalogSchema.parse({
    schemaVersion: 4,
    compiledAt: new Date().toISOString(),
    totalDossiers: dossiers.length,
    dossiers,
  });

  if (outFile) {
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  }

  return catalog;
}

function main(): void {
  const root = process.cwd();
  const dossiersDir = path.join(root, 'dossiers');
  const outFile = path.join(root, 'src', 'generated', 'v4-dossiers.json');
  const catalog = compileDossiersFromDir(dossiersDir, outFile);
  console.log(
    `Compiled ${catalog.totalDossiers} V4 dossier(s) -> ${path.relative(root, outFile)}`
  );
}

const isEntry =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntry) {
  main();
}
