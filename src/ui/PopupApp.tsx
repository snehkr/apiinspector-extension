import { useEffect, useState } from 'react';
import {
  Settings,
  ExternalLink,
  ShieldAlert,
  Folder,
  Sparkles,
  Sun,
  Moon,
  Activity,
} from 'lucide-react';
import { useSettingsStore } from '../stores/settingsStore';
import { getStorageStats } from '../stores/db';
import { resolveTheme } from '../utils/theme';
import { APP_INFO } from '../utils/constants';
import logoUrl from '../assets/logo.png';

export default function PopupApp() {
  const settings = useSettingsStore((s) => s.settings);
  const init = useSettingsStore((s) => s.init);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [stats, setStats] = useState({ collections: 0, savedRequests: 0, sessions: 0, replayHistory: 0, rules: 0 });
  const [activeRules, setActiveRules] = useState(0);

  useEffect(() => {
    void init();
    void getStorageStats().then(setStats);
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.get(['apiinspector_active_rules_count'], (items) => {
        if (typeof items.apiinspector_active_rules_count === 'number') {
          setActiveRules(items.apiinspector_active_rules_count);
        }
      });
    }
  }, [init]);

  const isDark = resolveTheme(settings.theme) !== 'light';
  const aiReady = settings.aiProvider === 'custom' || Boolean(settings.aiApiKey?.trim());

  const openOptions = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open('/options.html', '_blank');
    }
  };

  const openStandalone = () => {
    const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('panel.html')
      : '/panel.html';
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url });
    } else {
      window.open(url, '_blank');
    }
  };

  return (
    <div className="flex w-[340px] flex-col bg-background text-foreground p-4 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-3">
          <img src={logoUrl} alt="APIInspector" className="h-10 w-10 rounded-xl border border-border shadow-sm" />
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-bold tracking-tight leading-none">APIInspector</h1>
              <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-primary">v2.0</span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">DevTools API Debugging Studio</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void updateSettings({ theme: isDark ? 'light' : 'midnight' })}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
          title="Toggle theme"
        >
          {isDark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>

      {/* Live Status Grid */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-border bg-card p-2.5 text-center">
          <Folder size={13} className="mx-auto mb-1 text-primary" />
          <div className="font-mono text-sm font-bold tabular-nums">{stats.savedRequests}</div>
          <div className="text-[10px] text-muted-foreground">Saved</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-2.5 text-center">
          <ShieldAlert size={13} className="mx-auto mb-1 text-amber-500" />
          <div className="font-mono text-sm font-bold tabular-nums">{activeRules}</div>
          <div className="text-[10px] text-muted-foreground">Rules</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-2.5 text-center">
          <Sparkles size={13} className={`mx-auto mb-1 ${aiReady ? 'text-emerald-500' : 'text-muted-foreground'}`} />
          <div className="text-xs font-bold leading-5">{aiReady ? 'Ready' : 'Unset'}</div>
          <div className="text-[10px] text-muted-foreground capitalize">{settings.aiProvider}</div>
        </div>
      </div>

      {/* Quick Start Hint */}
      <div className="rounded-xl border border-primary/25 bg-primary/8 p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
          <Activity size={13} />
          Live Inspection
        </div>
        <p className="text-[11px] text-foreground/85 leading-relaxed">
          Open Chrome DevTools (<kbd className="rounded border border-primary/30 bg-background/70 px-1 font-mono text-[10px]">F12</kbd>) and switch to the <strong>APIInspector</strong> tab to capture live traffic.
        </p>
      </div>

      {/* Capabilities */}
      <ul className="space-y-1.5 text-[11px] text-muted-foreground px-0.5">
        <li>• Interactive Request Composer, Replay & JSON Diff</li>
        <li>• GraphQL, Base64URL JWT & Security/Perf Auditor</li>
        <li>• Live URL Block & Header Override Rules (MV3)</li>
        <li>• TS / Zod Schema Generator & AI Insights</li>
      </ul>

      {/* Actions */}
      <div className="flex flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={openStandalone}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer shadow-sm"
        >
          <ExternalLink size={14} />
          Open Standalone Workspace
        </button>
        <button
          type="button"
          onClick={openOptions}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
        >
          <Settings size={14} />
          Extension Settings
        </button>
      </div>

      {/* Author & GitHub Footer */}
      <div className="flex items-center justify-between border-t border-border pt-2.5 text-[10.5px] text-muted-foreground">
        <span>
          By{' '}
          <a
            href={APP_INFO.githubProfileUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-foreground hover:text-primary transition-colors"
          >
            {APP_INFO.author}
          </a>
        </span>
        <a
          href={APP_INFO.githubRepoUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors underline decoration-border underline-offset-2 hover:decoration-foreground"
        >
          GitHub Repository
        </a>
      </div>
    </div>
  );
}
