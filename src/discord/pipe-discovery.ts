import net from 'node:net';
import type { DiscoveredPipe } from '../shared/types';
import {
  decodeDiscordFrames,
  DiscordOpCode,
  encodeDiscordFrame,
  getDefaultDiscordPipePath,
} from './ipc-framing';

export interface PipeDiscoveryOptions {
  pipePathResolver?: (index: number) => string;
  timeoutMs?: number;
}

const DEFAULT_PROBE_TIMEOUT_MS = 600;

function probeSinglePipe(
  pipeIndex: number,
  clientId: string,
  pipePath: string,
  timeoutMs: number
): Promise<DiscoveredPipe | null> {
  return new Promise((resolve) => {
    const socket = net.connect(pipePath);
    let settled = false;
    let rxBuffer: Buffer = Buffer.alloc(0);

    const finish = (result: DiscoveredPipe | null, graceful = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (graceful) {
        socket.end();
      } else {
        socket.destroy();
      }
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    socket.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EACCES' || err.code === 'EPERM') {
        finish({ pipeIndex, status: 'access_denied' });
      } else {
        finish(null);
      }
    });

    socket.once('connect', () => {
      try {
        socket.write(encodeDiscordFrame(DiscordOpCode.HANDSHAKE, { v: 1, client_id: clientId }));
      } catch {
        finish(null);
      }
    });

    socket.on('data', (chunk: Buffer) => {
      rxBuffer = Buffer.concat([rxBuffer, chunk]);
      rxBuffer = decodeDiscordFrames(rxBuffer, (opcode, msg) => {
        if (opcode === DiscordOpCode.FRAME && msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
          try {
            socket.write(encodeDiscordFrame(DiscordOpCode.CLOSE, {}));
          } catch {
            // Ignore close write errors
          }
          finish(
            {
              pipeIndex,
              status: 'available',
              username: msg.data?.user?.username,
              userId: msg.data?.user?.id,
            },
            true
          );
        }
      });
    });

    socket.once('close', () => finish(null));
  });
}

/**
 * Non-destructively probes `discord-ipc-0..9` in parallel to discover running Discord Desktop clients.
 */
export async function discoverDiscordPipes(
  clientId: string,
  options: PipeDiscoveryOptions = {}
): Promise<DiscoveredPipe[]> {
  if (!/^\d{17,20}$/.test(clientId)) {
    return [];
  }

  const resolvePath = options.pipePathResolver ?? getDefaultDiscordPipePath;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;

  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      probeSinglePipe(i, clientId, resolvePath(i), timeoutMs)
    )
  );

  return results
    .filter((entry): entry is DiscoveredPipe => entry !== null)
    .sort((a, b) => a.pipeIndex - b.pipeIndex);
}
