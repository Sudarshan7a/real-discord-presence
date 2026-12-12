export enum DiscordOpCode {
  HANDSHAKE = 0,
  FRAME = 1,
  CLOSE = 2,
  PING = 3,
  PONG = 4,
}

export interface DiscordIpcMessage {
  cmd?: string;
  evt?: string;
  nonce?: string;
  message?: string;
  data?: {
    user?: { id?: string; username?: string };
    message?: string;
    code?: number;
  };
}

export function getDefaultDiscordPipePath(index: number): string {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\discord-ipc-${index}`;
  }
  const base =
    process.env.XDG_RUNTIME_DIR ??
    process.env.TMPDIR ??
    process.env.TMP ??
    process.env.TEMP ??
    '/tmp';
  return `${base}/discord-ipc-${index}`;
}

export function encodeDiscordFrame(opcode: DiscordOpCode, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

export function decodeDiscordFrames(
  rxBuffer: Buffer,
  onFrame: (opcode: number, msg: DiscordIpcMessage) => void
): Buffer {
  let buf = rxBuffer;
  while (buf.length >= 8) {
    const opcode = buf.readUInt32LE(0);
    const len = buf.readUInt32LE(4);
    if (buf.length < 8 + len) break;

    const bodyText = buf.subarray(8, 8 + len).toString('utf8');
    buf = buf.subarray(8 + len);

    try {
      const msg = JSON.parse(bodyText) as DiscordIpcMessage;
      onFrame(opcode, msg);
    } catch {
      // Skip malformed JSON frame
    }
  }
  return buf;
}
