export type IpcErrorCode =
  | 'DISCORD_NOT_RUNNING'
  | 'ADMIN_PERMISSION_MISMATCH'
  | 'HANDSHAKE_TIMEOUT'
  | 'INVALID_CLIENT_ID'
  | 'RPC_REJECTED'
  | 'SOCKET_CLOSED'
  | 'MISSING_CLIENT_ID';

export class DiscordIpcError extends Error {
  public readonly code: IpcErrorCode;

  constructor(code: IpcErrorCode, message: string) {
    super(message);
    this.name = 'DiscordIpcError';
    this.code = code;
  }
}
