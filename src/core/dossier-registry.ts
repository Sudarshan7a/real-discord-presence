import fs from 'node:fs';
import path from 'node:path';
import {
  type CompiledCatalog,
  CompiledCatalogSchema,
  type GameDossier,
  GameDossierSchema,
} from '../shared/dossier-schema';

export function normalizeProcessName(raw: string): string {
  const base = path.basename(raw.trim().replace(/^>+/, '').replace(/\\/g, '/'));
  return base.toLowerCase();
}

export class DossierRegistry {
  private readonly byPackId = new Map<string, GameDossier>();
  private readonly byAppId = new Map<string, GameDossier[]>();
  private readonly byProcess = new Map<string, GameDossier[]>();
  private compiledAt: string | null = null;

  constructor(initial?: CompiledCatalog | GameDossier[]) {
    if (Array.isArray(initial)) {
      this.loadDossiers(initial);
    } else if (initial) {
      this.loadCompiledCatalog(initial);
    }
  }

  public static fromCompiledFile(filePath: string): DossierRegistry {
    if (!fs.existsSync(filePath)) {
      return new DossierRegistry();
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    const parsed = CompiledCatalogSchema.parse(raw);
    return new DossierRegistry(parsed);
  }

  public loadCompiledCatalog(catalog: CompiledCatalog): void {
    const parsed = CompiledCatalogSchema.parse(catalog);
    this.compiledAt = parsed.compiledAt;
    this.loadDossiers(parsed.dossiers);
  }

  public loadDossiers(dossiers: GameDossier[]): void {
    this.byPackId.clear();
    this.byAppId.clear();
    this.byProcess.clear();

    for (const item of dossiers) {
      const d = GameDossierSchema.parse(item);
      if (this.byPackId.has(d.packId)) {
        throw new Error(`Duplicate dossier packId: ${d.packId}`);
      }
      this.byPackId.set(d.packId, d);

      const appList = this.byAppId.get(d.appId) ?? [];
      appList.push(d);
      this.byAppId.set(d.appId, appList);

      for (const proc of d.processNames) {
        const key = normalizeProcessName(proc);
        if (!key) continue;
        const procList = this.byProcess.get(key) ?? [];
        procList.push(d);
        this.byProcess.set(key, procList);
      }
    }
  }

  public getByPackId(packId: string): GameDossier | null {
    return this.byPackId.get(packId) ?? null;
  }

  public getByAppId(appId: string): GameDossier[] {
    return [...(this.byAppId.get(appId) ?? [])];
  }

  public getFirstByAppId(appId: string): GameDossier | null {
    return this.byAppId.get(appId)?.[0] ?? null;
  }

  public findByProcessName(processName: string): GameDossier[] {
    const norm = normalizeProcessName(processName);
    if (!norm) return [];
    const exact = this.byProcess.get(norm);
    if (exact && exact.length > 0) return [...exact];
    if (!norm.endsWith('.exe')) {
      return [...(this.byProcess.get(`${norm}.exe`) ?? [])];
    }
    return [];
  }

  public listAll(): GameDossier[] {
    return Array.from(this.byPackId.values());
  }

  public getCompiledAt(): string | null {
    return this.compiledAt;
  }

  public size(): number {
    return this.byPackId.size;
  }
}
