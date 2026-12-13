import type {
  ActivityType,
  AppSettings,
  ArbitratorSnapshot,
  CatalogStatus,
  GameActivityPack,
  PresenceButton,
  SavedGame,
  SessionSnapshot,
  SmallBadgePreset,
  SocialValuePillar,
  StatusDisplayType,
  TimerMode,
} from '../types';

export type StoreTopic =
  | 'games'
  | 'selection'
  | 'session'
  | 'settings'
  | 'draft'
  | 'catalog'
  | 'packs'
  | 'composer'
  | 'arbitrator';

export interface EditorDraft {
  presetId: string | null;
  activityType: ActivityType;
  statusDisplayType: StatusDisplayType;
  details: string;
  detailsUrl: string;
  state: string;
  stateUrl: string;
  largeUrl: string;
  smallImage: string;
  smallText: string;
  smallUrl: string;
  timerMode: TimerMode;
  offsetMinutes: number;
  countdownMinutes: number;
  partyEnabled: boolean;
  partyCur: number;
  partyMax: number;
  autoRotate: boolean;
  autoRotateMinutes: number;
  buttons: PresenceButton[];
}

export interface SidebarFilters {
  query: string;
  showHidden: boolean;
  tag: string | null;
  region: string | null;
}

export type StoreListener = (topics: ReadonlySet<StoreTopic>) => void;

const DEFAULT_DRAFT: EditorDraft = {
  presetId: null,
  activityType: 0,
  statusDisplayType: 0,
  details: '',
  detailsUrl: '',
  state: '',
  stateUrl: '',
  largeUrl: '',
  smallImage: '',
  smallText: '',
  smallUrl: '',
  timerMode: 'elapsed',
  offsetMinutes: 25,
  countdownMinutes: 25,
  partyEnabled: false,
  partyCur: 1,
  partyMax: 4,
  autoRotate: false,
  autoRotateMinutes: 3,
  buttons: [],
};

export class RendererStore {
  public games: SavedGame[] = [];
  public selectedGameId: string | null = null;
  public session: SessionSnapshot | null = null;
  public settings: AppSettings | null = null;
  public catalogStatus: CatalogStatus | null = null;
  public smallBadges: SmallBadgePreset[] = [];
  public packs: GameActivityPack[] = [];
  public arbitrator: ArbitratorSnapshot | null = null;
  public libraryViewMode: 'sidebar' | 'grid' = 'sidebar';
  public packCategoryTab = 'all';
  public selectedPackActivityId: string | null = null;
  public packSlotOverrides: Record<string, string> = {};
  public soloLockReason: string | null = null;
  public activePillars: SocialValuePillar[] = [];
  public filters: SidebarFilters = { query: '', showHidden: false, tag: null, region: null };
  public draft: EditorDraft = { ...DEFAULT_DRAFT };

  public getSelectedPack(): GameActivityPack | undefined {
    const game = this.getSelectedGame();
    if (!game) return undefined;
    return this.packs.find((p) => p.gameId === game.id || (p.discordAppId && p.discordAppId === game.clientId));
  }

  public setPacks(packs: GameActivityPack[]): void {
    this.packs = packs;
    this.emit('packs', 'composer');
  }

  public setLibraryViewMode(mode: 'sidebar' | 'grid'): void {
    if (this.libraryViewMode === mode) return;
    this.libraryViewMode = mode;
    this.emit('packs');
  }

  public setArbitrator(snapshot: ArbitratorSnapshot): void {
    this.arbitrator = snapshot;
    this.emit('arbitrator');
  }

  private readonly listeners = new Set<StoreListener>();

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public emit(...topics: StoreTopic[]): void {
    const set = new Set<StoreTopic>(topics);
    for (const listener of this.listeners) {
      listener(set);
    }
  }

  public getSelectedGame(): SavedGame | undefined {
    return this.games.find((g) => g.id === this.selectedGameId);
  }

  public setGames(games: SavedGame[]): void {
    this.games = games;
    if (!this.selectedGameId || !games.some((g) => g.id === this.selectedGameId)) {
      this.selectedGameId = games[0]?.id ?? null;
      this.loadDraftFromGame(this.getSelectedGame());
      this.emit('games', 'selection', 'draft');
    } else {
      this.emit('games');
    }
  }

  public selectGame(gameId: string): void {
    if (this.selectedGameId === gameId) return;
    this.selectedGameId = gameId;
    this.packCategoryTab = 'all';
    this.selectedPackActivityId = null;
    this.packSlotOverrides = {};
    this.soloLockReason = null;
    const game = this.getSelectedGame();
    if (this.session && this.session.activeGameId === gameId && this.session.status !== 'idle') {
      this.syncDraftFromSession(this.session, game);
    } else {
      this.loadDraftFromGame(game);
    }
    this.emit('selection', 'draft', 'composer');
  }

  public loadDraftFromGame(game: SavedGame | undefined): void {
    if (!game) {
      this.draft = { ...DEFAULT_DRAFT };
      return;
    }
    const preset = game.presets[0];
    this.draft = {
      presetId: preset?.id ?? null,
      activityType: preset?.activityType ?? game.defaultActivityType ?? 0,
      statusDisplayType: preset?.statusDisplayType ?? game.defaultStatusDisplayType ?? 0,
      details: preset?.details ?? '',
      detailsUrl: preset?.detailsUrl ?? '',
      state: preset?.state ?? '',
      stateUrl: preset?.stateUrl ?? '',
      largeUrl: preset?.largeUrl ?? game.largeUrl ?? '',
      smallImage: preset?.smallImage ?? game.smallImage ?? '',
      smallText: preset?.smallText ?? game.smallText ?? '',
      smallUrl: preset?.smallUrl ?? game.smallUrl ?? '',
      timerMode: 'elapsed',
      offsetMinutes: 25,
      countdownMinutes: preset?.durationMinutes ?? 25,
      partyEnabled: Boolean(preset?.partySize),
      partyCur: preset?.partySize?.[0] ?? 1,
      partyMax: preset?.partySize?.[1] ?? 4,
      autoRotate: false,
      autoRotateMinutes: 3,
      buttons: game.buttons ? game.buttons.map((b) => ({ ...b })) : [],
    };
  }

  public syncDraftFromSession(snap: SessionSnapshot, game?: SavedGame): void {
    this.draft = {
      presetId: snap.activePresetId,
      activityType: snap.activityType,
      statusDisplayType: snap.statusDisplayType,
      details: snap.details,
      detailsUrl: snap.detailsUrl ?? '',
      state: snap.state,
      stateUrl: snap.stateUrl ?? '',
      largeUrl: snap.largeUrl ?? game?.largeUrl ?? '',
      smallImage: snap.smallImage ?? '',
      smallText: snap.smallText ?? '',
      smallUrl: snap.smallUrl ?? '',
      timerMode: snap.timerMode,
      offsetMinutes: snap.offsetMinutes,
      countdownMinutes: snap.countdownMinutes,
      partyEnabled: Boolean(snap.partySize),
      partyCur: snap.partySize?.[0] ?? 1,
      partyMax: snap.partySize?.[1] ?? 4,
      autoRotate: snap.autoRotate,
      autoRotateMinutes: snap.autoRotateMinutes,
      buttons: snap.buttons
        ? snap.buttons.map((b) => ({ ...b }))
        : game?.buttons
          ? game.buttons.map((b) => ({ ...b }))
          : [],
    };
  }

  public updateDraft(patch: Partial<EditorDraft>): void {
    this.draft = { ...this.draft, ...patch };
    this.emit('draft');
  }

  public setSession(snap: SessionSnapshot): void {
    const prevGame = this.session?.activeGameId;
    this.session = snap;
    if (snap.activeGameId && snap.activeGameId === this.selectedGameId && snap.status !== 'idle') {
      if (prevGame !== snap.activeGameId || snap.autoRotate) {
        this.syncDraftFromSession(snap, this.getSelectedGame());
        this.emit('session', 'draft');
        return;
      }
    }
    this.emit('session');
  }
}
