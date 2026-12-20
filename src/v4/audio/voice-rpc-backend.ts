import crypto from 'node:crypto';
import net from 'node:net';
import {
  decodeDiscordFrames,
  DiscordOpCode,
  encodeDiscordFrame,
  getDefaultDiscordPipePath,
} from '../../discord/ipc-framing';
import type { VoiceApplyCommand } from './schemas';

/**
 * Tier 2 optional official local RPC backend supporting `SET_USER_VOICE_SETTINGS`
 * (`pan: { left, right }`) when the user provides an authorized personal RPC app + token.
 */
export class VoiceRpcBackend {
  private socket: net.Socket | null = null;
  private connected = false;

  public isConnected(): boolean {
    return this.connected && this.socket !== null && !this.socket.destroyed;
  }

  public async connect(clientId: string, accessToken: string): Promise<boolean> {
    if (!/^\d{17,20}$/.test(clientId) || !accessToken.trim()) return false;
    await this.disconnect();

    for (let i = 0; i < 10; i++) {
      const ok = await this.tryPipe(getDefaultDiscordPipePath(i), clientId, accessToken);
      if (ok) return true;
    }
    return false;
  }

  public applyBatch(commands: readonly VoiceApplyCommand[]): boolean {
    if (!this.isConnected() || !this.socket) return false;
    for (const cmd of commands) {
      try {
        const frame = encodeDiscordFrame(DiscordOpCode.FRAME, {
          cmd: 'SET_USER_VOICE_SETTINGS',
          args: {
            user_id: cmd.userId,
            pan: cmd.pan,
            volume: Math.round(cmd.volume * 100),
          },
          nonce: crypto.randomUUID(),
        });
        this.socket.write(frame);
      } catch {
        return false;
      }
    }
    return true;
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }

  private tryPipe(pipePath: string, clientId: string, accessToken: string): Promise<boolean> {
    return new Promise((resolve) => {
      const sock = net.connect(pipePath);
      let settled = false;
      let rx: Buffer = Buffer.alloc(0);

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) {
          sock.destroy();
        }
        resolve(ok);
      };

      const timer = setTimeout(() => finish(false), 1500);
      timer.unref();

      sock.once('error', () => finish(false));
      sock.once('connect', () => {
        sock.write(encodeDiscordFrame(DiscordOpCode.HANDSHAKE, { v: 1, client_id: clientId }));
      });
      sock.on('data', (chunk: Buffer) => {
        rx = Buffer.concat([rx, chunk]);
        rx = decodeDiscordFrames(rx, (op, msg) => {
          if (op === DiscordOpCode.FRAME && msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            sock.write(
              encodeDiscordFrame(DiscordOpCode.FRAME, {
                cmd: 'AUTHENTICATE',
                args: { access_token: accessToken },
                nonce: crypto.randomUUID(),
              })
            );
          } else if (op === DiscordOpCode.FRAME && msg.cmd === 'AUTHENTICATE') {
            if (msg.evt === 'ERROR') {
              finish(false);
            } else {
              this.socket = sock;
              this.connected = true;
              finish(true);
            }
          }
        });
      });
      sock.on('close', () => {
        if (this.socket === sock) {
          this.connected = false;
          this.socket = null;
        }
        finish(false);
      });
    });
  }
}
