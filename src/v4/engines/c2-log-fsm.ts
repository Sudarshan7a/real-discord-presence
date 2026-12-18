import fs from 'node:fs/promises';
import type { TelemetryBus } from '../telemetry-bus';
import { resolveSafeGamePath, type EnvPathOverrides } from './path-resolver';

export const MAX_LOG_LINE_LEN = 4096;
const NESTED_QUANTIFIER_RE = /\([^)]*[+*][^)]*\)[+*?{]/;

export interface LogFsmRule {
  id: string;
  regex: string;
  flags?: string;
  fromStates?: string[];
  toState: string;
  extractFields?: Record<string, string>;
  staticFields?: Record<string, unknown>;
  resetFields?: string[];
}

export interface C2LogConfig {
  logPath: string;
  tailFromEnd?: boolean;
  pollIntervalMs?: number;
  ttlMs?: number;
  initialState?: string;
  rules: LogFsmRule[];
}

interface CompiledRule {
  rule: LogFsmRule;
  re: RegExp;
}

export function compileSafeRegex(pattern: string, flags = ''): RegExp {
  if (pattern.length > 512 || NESTED_QUANTIFIER_RE.test(pattern)) {
    throw new Error(`Unsafe or oversized C2 regex pattern: ${pattern.slice(0, 64)}`);
  }
  return new RegExp(pattern, flags.replace(/g/g, ''));
}

export class C2LogFsmEngine {
  private readonly compiled: CompiledRule[];
  private readonly resolvedPath: string | null;
  private offset = 0;
  private initializedOffset = false;
  private leftover = '';
  private state: string;
  private fields: Record<string, unknown> = {};
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly packId: string,
    private readonly config: C2LogConfig,
    private readonly bus: TelemetryBus,
    envOverrides?: EnvPathOverrides
  ) {
    this.resolvedPath = resolveSafeGamePath(config.logPath, envOverrides);
    this.state = config.initialState ?? 'idle';
    this.compiled = config.rules.map((rule) => ({
      rule,
      re: compileSafeRegex(rule.regex, rule.flags),
    }));
  }

  public getState(): string {
    return this.state;
  }

  public getFields(): Record<string, unknown> {
    return { ...this.fields };
  }

  public start(): void {
    if (this.timer) return;
    const ms = Math.max(250, Math.min(2000, this.config.pollIntervalMs ?? 500));
    this.timer = setInterval(() => {
      void this.pollOnce();
    }, ms);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async pollOnce(nowMs = Date.now()): Promise<boolean> {
    if (!this.resolvedPath) return false;
    let handle: fs.FileHandle | null = null;
    try {
      handle = await fs.open(this.resolvedPath, 'r');
      const stat = await handle.stat();

      if (!this.initializedOffset) {
        this.initializedOffset = true;
        if (this.config.tailFromEnd) {
          this.offset = stat.size;
          return false;
        }
      }

      if (stat.size < this.offset) {
        this.offset = 0;
        this.leftover = '';
      }

      if (stat.size === this.offset) return false;

      const bytesToRead = stat.size - this.offset;
      const chunkSize = Math.min(bytesToRead, 512 * 1024);
      const buf = Buffer.allocUnsafe(chunkSize);
      const { bytesRead } = await handle.read(buf, 0, chunkSize, this.offset);
      this.offset += bytesRead;
      if (bytesRead <= 0) return false;

      const text = this.leftover + buf.subarray(0, bytesRead).toString('utf8');
      const lines = text.split(/\r?\n/);
      this.leftover = lines.pop() ?? '';

      let transitioned = false;
      for (const rawLine of lines) {
        const line = rawLine.length > MAX_LOG_LINE_LEN ? rawLine.slice(0, MAX_LOG_LINE_LEN) : rawLine;
        if (this.processLine(line)) {
          transitioned = true;
        }
      }

      if (transitioned) {
        this.bus.publish({
          packId: this.packId,
          channel: 'C2',
          tsMs: nowMs,
          ttlMs: this.config.ttlMs ?? 30_000,
          source: 'c2-log-fsm',
          fields: { ...this.fields, mode: this.state },
        });
      }
      return transitioned;
    } catch {
      return false;
    } finally {
      await handle?.close().catch(() => {});
    }
  }

  public processLine(line: string): boolean {
    let matchedAny = false;
    for (const { rule, re } of this.compiled) {
      if (rule.fromStates && rule.fromStates.length > 0 && !rule.fromStates.includes(this.state)) {
        continue;
      }
      const m = re.exec(line);
      if (!m) continue;

      this.state = rule.toState;
      if (rule.resetFields) {
        for (const key of rule.resetFields) {
          delete this.fields[key];
        }
      }
      if (rule.staticFields) {
        Object.assign(this.fields, rule.staticFields);
      }
      if (rule.extractFields && m.groups) {
        for (const [groupName, targetField] of Object.entries(rule.extractFields)) {
          const val = m.groups[groupName];
          if (typeof val === 'string' && val.trim().length > 0) {
            this.fields[targetField] = val.trim().slice(0, 128);
          }
        }
      } else if (m.groups) {
        for (const [k, v] of Object.entries(m.groups)) {
          if (typeof v === 'string' && v.trim().length > 0) {
            this.fields[k] = v.trim().slice(0, 128);
          }
        }
      }
      matchedAny = true;
      break;
    }
    return matchedAny;
  }
}
