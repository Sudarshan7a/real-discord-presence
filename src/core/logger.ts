import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  at: number;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

export interface LoggerOptions {
  maxBuffer?: number;
  maxFileBytes?: number;
}

const DEFAULT_MAX_BUFFER = 100;
const DEFAULT_MAX_FILE_BYTES = 1_048_576; // 1 MB

/**
 * Structured JSONL file logger with a fixed-size in-memory ring buffer and 1 MB log rotation.
 */
export class StructuredLogger {
  private readonly logPath: string;
  private readonly prevLogPath: string;
  private readonly maxBuffer: number;
  private readonly maxFileBytes: number;
  private readonly buffer: StructuredLogEntry[] = [];

  constructor(userDataDir: string, options: LoggerOptions = {}) {
    const logsDir = path.join(userDataDir, 'logs');
    this.logPath = path.join(logsDir, 'app.log');
    this.prevLogPath = path.join(logsDir, 'app.prev.log');
    this.maxBuffer = Math.max(1, options.maxBuffer ?? DEFAULT_MAX_BUFFER);
    this.maxFileBytes = Math.max(1, options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES);
  }

  public getLogPath(): string {
    return this.logPath;
  }

  public getEntries(): StructuredLogEntry[] {
    return [...this.buffer];
  }

  public log(
    level: LogLevel,
    scope: string,
    message: string,
    meta?: Record<string, unknown>
  ): StructuredLogEntry {
    const entry: StructuredLogEntry = meta !== undefined
      ? { at: Date.now(), level, scope, message, meta }
      : { at: Date.now(), level, scope, message };

    this.buffer.push(entry);
    if (this.buffer.length > this.maxBuffer) {
      this.buffer.splice(0, this.buffer.length - this.maxBuffer);
    }

    this.appendToDisk(entry);
    return entry;
  }

  public debug(scope: string, message: string, meta?: Record<string, unknown>): StructuredLogEntry {
    return this.log('debug', scope, message, meta);
  }

  public info(scope: string, message: string, meta?: Record<string, unknown>): StructuredLogEntry {
    return this.log('info', scope, message, meta);
  }

  public warn(scope: string, message: string, meta?: Record<string, unknown>): StructuredLogEntry {
    return this.log('warn', scope, message, meta);
  }

  public error(scope: string, message: string, meta?: Record<string, unknown>): StructuredLogEntry {
    return this.log('error', scope, message, meta);
  }

  private appendToDisk(entry: StructuredLogEntry): void {
    try {
      fs.mkdirSync(path.dirname(this.logPath), { recursive: true });

      if (fs.existsSync(this.logPath)) {
        const stat = fs.statSync(this.logPath);
        if (stat.size > this.maxFileBytes) {
          fs.rmSync(this.prevLogPath, { force: true });
          fs.renameSync(this.logPath, this.prevLogPath);
        }
      }

      fs.appendFileSync(this.logPath, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch {
      // Never allow logging failures to crash the application
    }
  }
}
