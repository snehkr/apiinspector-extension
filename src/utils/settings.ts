import { DEFAULT_SETTINGS, type AppSettings } from '../types/network';

const SETTINGS_KEY = 'apiinspector_settings_v2';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function loadSettings(): Promise<AppSettings> {
  if (!hasChromeStorage()) {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
      }
    } catch {
      // Ignore storage read errors
    }
    return { ...DEFAULT_SETTINGS };
  }

  try {
    const localItems = await chrome.storage.local.get([SETTINGS_KEY]);
    if (localItems[SETTINGS_KEY]) {
      return { ...DEFAULT_SETTINGS, ...(localItems[SETTINGS_KEY] as Partial<AppSettings>) };
    }

    // Legacy migration from v1 chrome.storage.sync keys
    const legacy = await chrome.storage.sync.get(['aiApiKey', 'aiProvider', SETTINGS_KEY]);
    if (legacy[SETTINGS_KEY]) {
      const merged = { ...DEFAULT_SETTINGS, ...(legacy[SETTINGS_KEY] as Partial<AppSettings>) };
      await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
      return merged;
    }

    if (legacy.aiApiKey || legacy.aiProvider) {
      const provider = legacy.aiProvider === 'openai' || legacy.aiProvider === 'gemini' ? legacy.aiProvider : 'gemini';
      const migrated: AppSettings = {
        ...DEFAULT_SETTINGS,
        aiProvider: provider,
        aiApiKey: typeof legacy.aiApiKey === 'string' ? legacy.aiApiKey : '',
        aiModel: provider === 'openai' ? 'gpt-6.2-sol' : 'gemini-4-hydrogen',
      };
      await chrome.storage.local.set({ [SETTINGS_KEY]: migrated });
      return migrated;
    }
  } catch {
    // Ignore errors
  }

  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (!hasChromeStorage()) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
    return;
  }

  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  if (settings.storageMode === 'sync') {
    try {
      // Do not silently fail if sync quota exceeded
      await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
    } catch {
      // Ignore sync quota failure
    }
  }
}

export function subscribeSettingsChanges(callback: (settings: AppSettings) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ) => {
    if (areaName === 'local' && changes[SETTINGS_KEY]?.newValue) {
      callback({
        ...DEFAULT_SETTINGS,
        ...(changes[SETTINGS_KEY].newValue as Partial<AppSettings>),
      });
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
