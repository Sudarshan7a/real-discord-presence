export type ActivityType = 0 | 2 | 3 | 5;
export type StatusDisplayType = 0 | 1 | 2; // 0 = App Name, 1 = State, 2 = Details
export type TimerMode = 'elapsed' | 'offset' | 'none';

export interface PresenceButton {
  label: string;
  url: string;
}

export interface ActivityPreset {
  id: string;
  label: string;
  activityType?: ActivityType;
  statusDisplayType?: StatusDisplayType;
  details: string;
  detailsUrl?: string;
  state: string;
  stateUrl?: string;
  largeImageOverride?: string;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string;
  smallText?: string;
  smallUrl?: string;
  partySize?: [number, number];
  durationMinutes?: number;
}

export interface SavedGame {
  id: string;
  clientId: string; // Empty string if unresolved starter waiting for catalog/custom ID
  name: string;
  customNameOverride?: string;
  defaultActivityType: ActivityType;
  defaultStatusDisplayType: StatusDisplayType;
  iconUrl?: string | null;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string | null;
  smallText?: string;
  smallUrl?: string;
  source: 'catalog' | 'custom';
  regionTag?: string;
  tags: string[];
  enabled: boolean;
  pinned: boolean;
  catalogHints?: string[];
  presets: ActivityPreset[];
  buttons?: PresenceButton[];
}

export interface PortalAsset {
  id: string;
  name: string;
  type: number;
  previewUrl: string;
}

export interface SmallBadgePreset {
  id: string;
  label: string;
  category: 'platform' | 'status';
  imageUrl: string;
  smallText: string;
}

export interface ImageValidationResult {
  valid: boolean;
  isAssetKey: boolean;
  animated: boolean;
  contentType?: string;
  warning?: string;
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
  name?: string; // Optional experimental override
  type?: ActivityType;
  statusDisplayType?: StatusDisplayType;
  details?: string;
  detailsUrl?: string;
  state?: string;
  stateUrl?: string;
  startTimestamp?: number;
  endTimestamp?: number;
  largeImage?: string;
  largeText?: string;
  largeUrl?: string;
  smallImage?: string;
  smallText?: string;
  smallUrl?: string;
  partySize?: [number, number];
  buttons?: PresenceButton[];
}

export interface SanitizedActivityPayload {
  name?: string;
  type: ActivityType;
  status_display_type?: StatusDisplayType;
  details?: string;
  details_url?: string;
  state?: string;
  state_url?: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    large_url?: string;
    small_image?: string;
    small_text?: string;
    small_url?: string;
  };
  party?: {
    id: string;
    size: [number, number];
  };
  buttons?: PresenceButton[];
}

export interface DiscoveredPipe {
  pipeIndex: number;
  status: 'available' | 'access_denied';
  username?: string;
  userId?: string;
}

export interface IpcTraceEntry {
  at: number;
  direction: 'out' | 'in';
  opcode: number;
  cmd?: string;
  evt?: string;
  nonce?: string;
  payload: unknown;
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
