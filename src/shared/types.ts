export type ActivityType = 0 | 2 | 3 | 5;
export type TimerMode = 'elapsed' | 'offset' | 'none';

export interface PresenceButton {
  label: string;
  url: string;
}

export interface ActivityPreset {
  id: string;
  label: string;
  details: string;
  state: string;
  partySize?: [number, number];
}

export interface SavedGame {
  id: string;
  clientId: string; // Empty string if unresolved starter waiting for catalog/custom ID
  name: string;
  iconUrl?: string | null;
  source: 'catalog' | 'custom';
  enabled: boolean;
  pinned: boolean;
  catalogHints?: string[];
  presets: ActivityPreset[];
  buttons?: PresenceButton[];
}

export interface CatalogGame {
  id: string;
  name: string;
  aliases: string[];
  iconUrl: string | null;
}

export interface CatalogStatus {
  totalGames: number;
  updatedAt: number | null;
  loading: boolean;
  lastError?: string;
}

export interface RawActivityInput {
  type?: ActivityType;
  details?: string;
  state?: string;
  startTimestamp?: number;
  endTimestamp?: number;
  largeImage?: string;
  largeText?: string;
  smallImage?: string;
  smallText?: string;
  partySize?: [number, number];
  buttons?: PresenceButton[];
}

export interface SanitizedActivityPayload {
  type: ActivityType;
  details?: string;
  state?: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  party?: {
    id: string;
    size: [number, number];
  };
  buttons?: PresenceButton[];
}

export interface SessionSnapshot {
  status: 'idle' | 'connecting' | 'active' | 'reconnecting' | 'error';
  activeGameId: string | null;
  activeGameName: string | null;
  activePresetId: string | null;
  discordUser?: string;
  pipeIndex: number;
  lastAckMs: number | null;
  details: string;
  state: string;
  partySize?: [number, number];
  timerMode: TimerMode;
  offsetMinutes: number;
  startTimestamp: number | null;
  rateLimitUntil: number | null;
  autoRotate: boolean;
  autoRotateMinutes: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface AppSettings {
  minimizeToTray: boolean;
  startWithWindows: boolean;
}

export interface DiagnosticEvent {
  at: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface TurnOnOptions {
  gameId: string;
  presetId?: string;
  details?: string;
  state?: string;
  partySize?: [number, number];
  timerMode?: TimerMode;
  offsetMinutes?: number;
  autoRotate?: boolean;
  autoRotateMinutes?: number;
}

export interface UpdateActivityOptions {
  presetId?: string | null;
  details: string;
  state: string;
  partySize?: [number, number];
  timerMode?: TimerMode;
  offsetMinutes?: number;
  autoRotate?: boolean;
  autoRotateMinutes?: number;
}
