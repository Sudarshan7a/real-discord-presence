import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { TelemetryBus } from '../telemetry-bus';

export const MAX_MOD_BRIDGE_BYTES = 64 * 1024;
export const MOD_BRIDGE_TTL_MS = 30_000;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

export const ModBridgePayloadSchema = z.object({
  schemaVersion: z.number().int().min(1).max(4).default(1),
  packId: z.string().regex(/^[a-z0-9-]+$/),
  updatedAtMs: z.number().finite().nonnegative(),
  mode: z.string().min(1).max(64).optional(),
  fields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});
export type ModBridgePayload = z.infer<typeof ModBridgePayloadSchema>;

function clampString(raw: string): string {
  const noCtl = Array.from(raw, (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? '' : ch;
  }).join('');
  return noCtl.replace(IPV4_RE, '[redacted-ip]').trim().slice(0, 128);
}

export function defaultModBridgeDir(localAppData?: string): string {
  const base = localAppData ?? process.env['LOCALAPPDATA'] ?? path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'game-presence-emulator', 'bridges');
}

export class C5ModBridgeEngine {
  private readonly filePath: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly packId: string,
    private readonly bus: TelemetryBus,
    bridgesDir = defaultModBridgeDir()
  ) {
    this.filePath = path.join(bridgesDir, `${packId}.status.json`);
  }

  public start(pollMs = 1500): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.pollOnce();
    }, Math.max(500, pollMs));
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async pollOnce(nowMs = Date.now()): Promise<boolean> {
    let handle: fsp.FileHandle | null = null;
    try {
      handle = await fsp.open(this.filePath, 'r');
      const st = await handle.stat();
      if (st.size === 0 || st.size > MAX_MOD_BRIDGE_BYTES) {
        return false;
      }
      const buf = Buffer.allocUnsafe(st.size);
      const { bytesRead } = await handle.read(buf, 0, st.size, 0);
      const parsed = ModBridgePayloadSchema.safeParse(
        JSON.parse(buf.subarray(0, bytesRead).toString('utf8'))
      );
      if (!parsed.success || parsed.data.packId !== this.packId) {
        return false;
      }
      if (nowMs - parsed.data.updatedAtMs > MOD_BRIDGE_TTL_MS) {
        return false;
      }

      const sanitized: Record<string, unknown> = {};
      if (parsed.data.mode) sanitized['mode'] = clampString(parsed.data.mode);
      for (const [k, v] of Object.entries(parsed.data.fields)) {
        sanitized[k] = typeof v === 'string' ? clampString(v) : v;
      }

      this.bus.publish({
        packId: this.packId,
        channel: 'C5',
        tsMs: parsed.data.updatedAtMs,
        ttlMs: MOD_BRIDGE_TTL_MS,
        source: 'c5-mod-bridge',
        fields: sanitized,
      });
      return true;
    } catch {
      return false;
    } finally {
      await handle?.close().catch(() => {});
    }
  }
}
