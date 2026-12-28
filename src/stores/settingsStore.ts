import { create } from 'zustand';
import { DEFAULT_SETTINGS, type AppSettings } from '../types/network';
import { loadSettings, saveSettings, subscribeSettingsChanges } from '../utils/settings';
import { applyTheme } from '../utils/theme';

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  init: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  replaceSettings: (next: AppSettings) => Promise<void>;
}

let unsub: (() => void) | null = null;

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: { ...DEFAULT_SETTINGS },
  loaded: false,

  init: async () => {
    const loaded = await loadSettings();
    applyTheme(loaded.theme);
    set({ settings: loaded, loaded: true });

    if (!unsub) {
      unsub = subscribeSettingsChanges((next) => {
        applyTheme(next.theme);
        set({ settings: next, loaded: true });
      });
    }

    if (typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: light)');
      media.addEventListener('change', () => {
        if (get().settings.theme === 'system') {
          applyTheme('system');
        }
      });
    }
  },

  updateSettings: async (patch) => {
    const merged = { ...get().settings, ...patch };
    applyTheme(merged.theme);
    set({ settings: merged });
    await saveSettings(merged);
  },

  replaceSettings: async (next) => {
    const merged = { ...DEFAULT_SETTINGS, ...next };
    applyTheme(merged.theme);
    set({ settings: merged });
    await saveSettings(merged);
  },
}));
