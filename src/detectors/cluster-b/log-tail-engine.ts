import fs from 'node:fs';

const INITIAL_TAIL_WINDOW_BYTES = 65_536; // 64 KB

export interface LogTailCursor {
  filePath: string;
  byteOffset: number;
  remainder: string;
  truncatedCount: number;
}

export interface LogBurstCoalescerOptions<T> {
  burstMs?: number;
  onCommit: (value: T) => void;
}

/**
 * Shared, non-locking read-only file tailer using short-lived `fs.promises.open(..., 'r')` calls.
 */
export class LogTailEngine {
  private readonly cursors = new Map<string, LogTailCursor>();

  public getCursor(filePath: string): LogTailCursor | undefined {
    return this.cursors.get(filePath);
  }

  public reset(filePath?: string): void {
    if (filePath) this.cursors.delete(filePath);
    else this.cursors.clear();
  }

  public async readNewLines(filePath: string): Promise<string[]> {
    let handle: fs.promises.FileHandle | null = null;
    try {
      const stat = await fs.promises.stat(filePath);
      let cursor = this.cursors.get(filePath);

      if (!cursor) {
        const startOffset = Math.max(0, stat.size - INITIAL_TAIL_WINDOW_BYTES);
        cursor = { filePath, byteOffset: startOffset, remainder: '', truncatedCount: 0 };
        this.cursors.set(filePath, cursor);
      } else if (stat.size < cursor.byteOffset) {
        // File truncated or rotated: reset byte offset cleanly
        cursor.byteOffset = 0;
        cursor.remainder = '';
        cursor.truncatedCount++;
      }

      const bytesToRead = stat.size - cursor.byteOffset;
      if (bytesToRead <= 0) return [];

      handle = await fs.promises.open(filePath, 'r');
      const buf = Buffer.alloc(bytesToRead);
      let totalRead = 0;
      while (totalRead < bytesToRead) {
        const { bytesRead } = await handle.read(buf, totalRead, bytesToRead - totalRead, cursor.byteOffset + totalRead);
        if (bytesRead === 0) break;
        totalRead += bytesRead;
      }

      cursor.byteOffset += totalRead;
      const chunkText = cursor.remainder + buf.subarray(0, totalRead).toString('utf8');
      const parts = chunkText.split(/\r?\n/);
      cursor.remainder = parts.pop() ?? '';
      return parts.filter((line) => line.length > 0);
    } catch {
      return [];
    } finally {
      if (handle) {
        await handle.close().catch(() => {});
      }
    }
  }
}

export class LogBurstCoalescer<T> {
  private timer: NodeJS.Timeout | null = null;
  private pendingValue: T | null = null;
  private readonly burstMs: number;
  private readonly onCommit: (value: T) => void;

  constructor(options: LogBurstCoalescerOptions<T>) {
    this.burstMs = Math.max(0, options.burstMs ?? 2000);
    this.onCommit = options.onCommit;
  }

  public push(value: T): void {
    this.pendingValue = value;
    if (this.burstMs === 0) {
      const immediate = this.pendingValue;
      this.pendingValue = null;
      this.onCommit(immediate);
      return;
    }

    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.pendingValue !== null) {
        const val = this.pendingValue;
        this.pendingValue = null;
        this.onCommit(val);
      }
    }, this.burstMs);
    this.timer.unref();
  }

  public flushNow(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pendingValue !== null) {
      const val = this.pendingValue;
      this.pendingValue = null;
      this.onCommit(val);
    }
  }

  public dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pendingValue = null;
  }
}
