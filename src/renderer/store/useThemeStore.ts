import { create } from 'zustand';
import type { AppTheme } from '@shared/types';

export type StudioTheme = 'obsidian' | 'oled' | 'discord-slate';
export type StudioDensity = 'comfortable' | 'compact' | 'mini';
export type DiscordPreviewTheme = 'ash' | 'dark' | 'onyx';
export type ReducedMotionPreference = 'user' | 'always' | 'never';

interface ThemeState {
  theme: StudioTheme;
  density: StudioDensity;
  discordPreviewTheme: DiscordPreviewTheme;
  reducedMotion: ReducedMotionPreference;
  setTheme: (theme: StudioTheme) => void;
  setDensity: (density: StudioDensity) => void;
  setDiscordPreviewTheme: (previewTheme: DiscordPreviewTheme) => void;
  setReducedMotion: (pref: ReducedMotionPreference) => void;
  syncFromAppTheme: (appTheme: AppTheme) => void;
}

const STORAGE_KEY = 'gpe:ui-theme-prefs:v1';

interface StoredPrefs {
  theme?: StudioTheme;
  density?: StudioDensity;
  discordPreviewTheme?: DiscordPreviewTheme;
  reducedMotion?: ReducedMotionPreference;
}

function readStoredPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredPrefs) : {};
  } catch {
    return {};
  }
}

function writeStoredPrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted contexts
  }
}

export function fromAppTheme(appTheme: AppTheme): StudioTheme {
  return appTheme === 'slate' ? 'discord-slate' : appTheme;
}

export function toAppTheme(studioTheme: StudioTheme): AppTheme {
  return studioTheme === 'discord-slate' ? 'slate' : studioTheme;
}

function applyRootDatasets(theme: StudioTheme, density: StudioDensity): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.density = density;
}

const initial = readStoredPrefs();
const initialTheme: StudioTheme = initial.theme ?? 'obsidian';
const initialDensity: StudioDensity = initial.density ?? 'comfortable';
const initialPreview: DiscordPreviewTheme = initial.discordPreviewTheme ?? 'dark';
const initialReducedMotion: ReducedMotionPreference = initial.reducedMotion ?? 'user';

applyRootDatasets(initialTheme, initialDensity);

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initialTheme,
  density: initialDensity,
  discordPreviewTheme: initialPreview,
  reducedMotion: initialReducedMotion,

  setTheme: (theme) => {
    applyRootDatasets(theme, get().density);
    set({ theme });
    const s = get();
    writeStoredPrefs({
      theme,
      density: s.density,
      discordPreviewTheme: s.discordPreviewTheme,
      reducedMotion: s.reducedMotion,
    });
  },

  setDensity: (density) => {
    applyRootDatasets(get().theme, density);
    set({ density });
    const s = get();
    writeStoredPrefs({
      theme: s.theme,
      density,
      discordPreviewTheme: s.discordPreviewTheme,
      reducedMotion: s.reducedMotion,
    });
  },

  setDiscordPreviewTheme: (discordPreviewTheme) => {
    set({ discordPreviewTheme });
    const s = get();
    writeStoredPrefs({
      theme: s.theme,
      density: s.density,
      discordPreviewTheme,
      reducedMotion: s.reducedMotion,
    });
  },

  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion });
    const s = get();
    writeStoredPrefs({
      theme: s.theme,
      density: s.density,
      discordPreviewTheme: s.discordPreviewTheme,
      reducedMotion,
    });
  },

  syncFromAppTheme: (appTheme) => {
    const mapped = fromAppTheme(appTheme);
    if (mapped !== get().theme) {
      get().setTheme(mapped);
    }
  },
}));
