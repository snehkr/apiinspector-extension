import { useEffect, useMemo, useRef, useState } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import {
  Activity,
  Folder,
  ShieldAlert,
  BarChart3,
  Plus,
  Search,
  Upload,
  Settings,
  Sun,
  Moon,
  Keyboard,
  Columns2,
  Rows3,
  Sparkles,
  Lock,
} from 'lucide-react';
import { useRequestStore } from '../stores/requestStore';
import { useSettingsStore } from '../stores/settingsStore';
import { startNetworkListener } from '../interceptors/networkListener';
import { loadAndSyncRules } from '../interceptors/rulesManager';
import { importFromHAR } from '../exporters/har';
import { formatBytes, formatDuration, getResponseSize } from '../utils/format';
import { readFileAsText } from '../utils/download';
import { resolveTheme } from '../utils/theme';
import { APP_INFO } from '../utils/constants';
import type { WorkspaceView } from '../types/network';
import logoUrl from '../assets/logo.png';
import { RequestList } from './RequestList';
import { RequestDetails } from './RequestDetails';
import { CollectionsPanel } from './components/CollectionsPanel';
import { RulesPanel } from './components/RulesPanel';
import { AnalyticsView } from './components/AnalyticsView';
import { ComposerDrawer } from './components/ComposerDrawer';
import { CompareModal } from './components/CompareModal';
import { SaveRequestModal } from './components/SaveRequestModal';
import { CommandPalette } from './components/CommandPalette';
import { ShortcutsModal } from './components/ShortcutsModal';
import { ToastContainer } from './components/ToastContainer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { cn } from '../utils/cn';

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: typeof Activity }[] = [
  { id: 'traffic', label: 'Traffic', icon: Activity },
  { id: 'collections', label: 'Collections', icon: Folder },
  { id: 'rules', label: 'Rules', icon: ShieldAlert },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export default function PanelApp() {
  const requests = useRequestStore((s) => s.requests);
  const selectedRequestId = useRequestStore((s) => s.selectedRequestId);
  const isRecording = useRequestStore((s) => s.isRecording);
  const toggleRecording = useRequestStore((s) => s.toggleRecording);
  const preserveLog = useRequestStore((s) => s.preserveLog);
  const setPreserveLog = useRequestStore((s) => s.setPreserveLog);
  const setMaxRequests = useRequestStore((s) => s.setMaxRequests);
  const activeView = useRequestStore((s) => s.activeView);
  const setActiveView = useRequestStore((s) => s.setActiveView);
  const activeRulesCount = useRequestStore((s) => s.activeRulesCount);
  const setActiveRulesCount = useRequestStore((s) => s.setActiveRulesCount);
  const openComposer = useRequestStore((s) => s.openComposer);
  const setCommandPaletteOpen = useRequestStore((s) => s.setCommandPaletteOpen);
  const setShortcutsOpen = useRequestStore((s) => s.setShortcutsOpen);
  const clearRequests = useRequestStore((s) => s.clearRequests);
  const togglePin = useRequestStore((s) => s.togglePin);
  const addRequestsBulk = useRequestStore((s) => s.addRequestsBulk);
  const pushToast = useRequestStore((s) => s.pushToast);

  const settings = useSettingsStore((s) => s.settings);
  const initSettings = useSettingsStore((s) => s.init);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [isDraggingHar, setIsDraggingHar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void initSettings().then(() => {
      const s = useSettingsStore.getState().settings;
      setPreserveLog(s.preserveLogDefault);
      setMaxRequests(s.maxRequests);
    });
    startNetworkListener();
    void loadAndSyncRules().then((rules) => {
      setActiveRulesCount(rules.filter((r) => r.enabled).length);
    });
  }, [initSettings, setPreserveLog, setMaxRequests, setActiveRulesCount]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!useRequestStore.getState().isCommandPaletteOpen);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleRecording();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        clearRequests(true);
        return;
      }

      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setActiveView('traffic');
        setTimeout(() => filterInputRef.current?.focus(), 20);
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('apiinspector:nav-request', { detail: 1 }));
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('apiinspector:nav-request', { detail: -1 }));
      } else if (e.key === 'r' && selectedRequestId) {
        const req = useRequestStore.getState().requests.find((r) => r.id === selectedRequestId);
        if (req) openComposer(req);
      } else if (e.key === 'p' && selectedRequestId) {
        togglePin(selectedRequestId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearRequests, openComposer, selectedRequestId, setActiveView, setCommandPaletteOpen, setShortcutsOpen, togglePin, toggleRecording]);

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) || null,
    [requests, selectedRequestId]
  );

  const footerStats = useMemo(() => {
    const errors = requests.filter((r) => r.status === 0 || r.status >= 400).length;
    const totalBytes = requests.reduce((acc, r) => acc + getResponseSize(r), 0);
    const avgTime = requests.length ? requests.reduce((acc, r) => acc + (r.time || 0), 0) / requests.length : 0;
    return { errors, totalBytes, avgTime };
  }, [requests]);

  const handleImportFile = async (file: File) => {
    try {
      const text = await readFileAsText(file);
      const imported = importFromHAR(text);
      if (imported.length === 0) {
        pushToast({ type: 'warning', title: 'No requests found in HAR file' });
        return;
      }
      addRequestsBulk(imported, false);
      setActiveView('traffic');
      pushToast({
        type: 'success',
        title: `Imported ${imported.length} requests`,
        description: file.name,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'HAR import failed',
        description: err instanceof Error ? err.message : 'Invalid file format',
      });
    }
  };

  const openOptions = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open('/options.html', '_blank');
    }
  };

  const isDark = resolveTheme(settings.theme) !== 'light';

  return (
    <ErrorBoundary>
      <div
        className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground"
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            setIsDraggingHar(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDraggingHar(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingHar(false);
          const file = e.dataTransfer?.files?.[0];
          if (file) void handleImportFile(file);
        }}
      >
        <input
          ref={fileInputRef}
          id="har-import-input"
          name="har-import"
          aria-label="Import HAR file"
          type="file"
          accept=".har,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImportFile(file);
            e.target.value = '';
          }}
        />

        {/* Top Command Header */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-1 px-3">
          {/* Brand + Recording */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img src={logoUrl} alt="APIInspector" className="h-6 w-6 rounded-md border border-border/80" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-bold tracking-tight text-foreground">APIInspector</span>
              <span className="hidden sm:inline rounded bg-primary/15 px-1.5 py-0 font-mono text-[9px] font-bold text-primary">
                v2
              </span>
            </div>

            <span className="h-4 w-px bg-border mx-0.5 hidden sm:block" />

            <button
              type="button"
              onClick={toggleRecording}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer',
                isRecording
                  ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-500'
                  : 'border-amber-500/30 bg-amber-500/12 text-amber-500'
              )}
              title="Toggle network recording (Ctrl/Cmd+E)"
            >
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  isRecording ? 'bg-emerald-500 animate-pulse-live' : 'bg-amber-500'
                )}
              />
              <span className="hidden md:inline">{isRecording ? 'Recording' : 'Paused'}</span>
            </button>

            <label
              className="hidden lg:flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer select-none"
              title="Keep requests across page navigations"
            >
              <input
                id="preserve-log-toggle"
                name="preserve-log"
                type="checkbox"
                checked={preserveLog}
                onChange={(e) => setPreserveLog(e.target.checked)}
                className="h-3.5 w-3.5 accent-indigo-500 cursor-pointer"
              />
              Preserve log
            </label>
          </div>

          {/* Center Workspace Nav */}
          <nav className="flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                  )}
                >
                  <Icon size={13} />
                  <span className="hidden sm:inline">{item.label}</span>
                  {item.id === 'rules' && activeRulesCount > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0 font-mono text-[9.5px] leading-4',
                        isActive ? 'bg-white/25 text-white' : 'bg-indigo-500/20 text-indigo-400'
                      )}
                    >
                      {activeRulesCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="hidden xl:inline-flex h-7 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-[11px] text-muted-foreground hover:text-foreground hover:border-line-strong cursor-pointer"
              title="Command Palette (Ctrl/Cmd+K)"
            >
              <Search size={12} />
              <span>Commands</span>
              <kbd className="rounded border border-border bg-muted px-1 py-0 font-mono text-[9px]">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={() => openComposer(null)}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-primary/15 border border-primary/30 px-2 text-[11px] font-semibold text-primary hover:bg-primary/25 cursor-pointer"
              title="New HTTP Request Composer"
            >
              <Plus size={13} />
              <span className="hidden md:inline">New</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title="Import HAR 1.2 file"
            >
              <Upload size={13} />
            </button>

            <button
              type="button"
              onClick={() =>
                void updateSettings({ density: settings.density === 'compact' ? 'comfortable' : 'compact' })
              }
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title={`Switch to ${settings.density === 'compact' ? 'comfortable' : 'compact'} row density`}
            >
              {settings.density === 'compact' ? <Rows3 size={13} /> : <Columns2 size={13} />}
            </button>

            <button
              type="button"
              onClick={() => void updateSettings({ theme: isDark ? 'light' : 'midnight' })}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title="Toggle light / dark theme"
            >
              {isDark ? <Sun size={13} /> : <Moon size={13} />}
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard size={13} />
            </button>

            <button
              type="button"
              onClick={openOptions}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              title="Open Extension Settings"
            >
              <Settings size={13} />
            </button>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="relative flex-1 min-h-0 overflow-hidden">
          {activeView === 'traffic' && (
            <Group orientation="horizontal" className="h-full w-full">
              <Panel defaultSize="44%" minSize="22%" className="flex flex-col min-w-0">
                <RequestList
                  filterInputRef={filterInputRef}
                  onTriggerHarImport={() => fileInputRef.current?.click()}
                />
              </Panel>
              <Separator className="w-[3px] bg-border/80 cursor-col-resize" />
              <Panel defaultSize="56%" minSize="26%" className="flex flex-col min-w-0 bg-background">
                {selectedRequest ? (
                  <RequestDetails key={selectedRequest.id} request={selectedRequest} />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-1">
                      <Sparkles size={20} className="text-primary/70" />
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">Select a request to inspect</h3>
                    <p className="mt-1 max-w-xs text-xs">
                      View headers, JSON tree, timing waterfall, GraphQL queries, decoded JWT claims, security audits, TypeScript schemas, and AI insights.
                    </p>
                  </div>
                )}
              </Panel>
            </Group>
          )}

          {activeView === 'collections' && <CollectionsPanel />}
          {activeView === 'rules' && <RulesPanel />}
          {activeView === 'analytics' && <AnalyticsView />}

          {/* Drag-and-drop HAR overlay */}
          {isDraggingHar && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-primary/10 backdrop-blur-[2px] border-2 border-dashed border-primary m-2 rounded-xl">
              <div className="rounded-xl border border-primary/40 bg-surface-2 px-6 py-4 text-center shadow-2xl">
                <Upload size={26} className="mx-auto mb-2 text-primary" />
                <div className="text-sm font-semibold text-foreground">Drop .HAR file to import session</div>
              </div>
            </div>
          )}
        </main>

        {/* Bottom Status Bar */}
        <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border bg-surface-1 px-3 font-mono text-[10.5px] text-muted-foreground select-none">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              <strong className="text-foreground">{requests.length}</strong> req
            </span>
            <span className={cn('tabular-nums', footerStats.errors > 0 && 'text-rose-500 font-semibold')}>
              {footerStats.errors} err
            </span>
            <span className="tabular-nums hidden sm:inline">{formatBytes(footerStats.totalBytes)}</span>
            <span className="tabular-nums hidden sm:inline">avg {formatDuration(footerStats.avgTime)}</span>
          </div>
          <div className="flex items-center gap-3">
            {activeRulesCount > 0 && (
              <span className="text-indigo-400">{activeRulesCount} rule{activeRulesCount === 1 ? '' : 's'} active</span>
            )}
            <span className="hidden md:inline-flex items-center gap-1">
              <Lock size={10} />
              AI: {settings.aiProvider} ({settings.aiModel})
            </span>
            <span className="hidden lg:inline opacity-70">Press ? for shortcuts</span>
            <a
              href={APP_INFO.githubRepoUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
              title={`${APP_INFO.name} by ${APP_INFO.author} on GitHub`}
            >
              <span>by {APP_INFO.author}</span>
              <span className="opacity-50">·</span>
              <span className="underline decoration-border underline-offset-2 hover:decoration-foreground">GitHub</span>
            </a>
          </div>
        </footer>

        {/* Global Modals & Overlays */}
        <ComposerDrawer />
        <CompareModal />
        <SaveRequestModal />
        <CommandPalette />
        <ShortcutsModal />
        <ToastContainer />
      </div>
    </ErrorBoundary>
  );
}
