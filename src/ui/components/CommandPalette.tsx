import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Activity,
  Folder,
  ShieldAlert,
  BarChart3,
  Trash2,
  Download,
  Sparkles,
  Plus,
  Pause,
  Play,
  Settings,
  Keyboard,
  Palette,
} from 'lucide-react';
import { useRequestStore } from '../../stores/requestStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { exportAsHAR } from '../../exporters/har';
import { downloadFile } from '../../utils/download';
import { createSampleSession } from '../../utils/sampleData';
import { parseUrlParts } from '../../utils/format';
import { MethodBadge, StatusBadge } from './Badge';
import { cn } from '../../utils/cn';

interface PaletteAction {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const isOpen = useRequestStore((s) => s.isCommandPaletteOpen);
  if (!isOpen) return null;
  return <CommandPaletteInner />;
}

function CommandPaletteInner() {
  const setOpen = useRequestStore((s) => s.setCommandPaletteOpen);
  const requests = useRequestStore((s) => s.requests);
  const selectRequest = useRequestStore((s) => s.selectRequest);
  const setActiveView = useRequestStore((s) => s.setActiveView);
  const isRecording = useRequestStore((s) => s.isRecording);
  const toggleRecording = useRequestStore((s) => s.toggleRecording);
  const clearRequests = useRequestStore((s) => s.clearRequests);
  const openComposer = useRequestStore((s) => s.openComposer);
  const addRequestsBulk = useRequestStore((s) => s.addRequestsBulk);
  const setShortcutsOpen = useRequestStore((s) => s.setShortcutsOpen);
  const pushToast = useRequestStore((s) => s.pushToast);

  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, []);

  const actions = useMemo<PaletteAction[]>(() => [
    {
      id: 'new-req',
      label: 'Open Request Composer',
      group: 'Actions',
      hint: 'New HTTP request',
      icon: <Plus size={14} />,
      run: () => openComposer(null),
    },
    {
      id: 'toggle-rec',
      label: isRecording ? 'Pause Network Recording' : 'Resume Network Recording',
      group: 'Actions',
      icon: isRecording ? <Pause size={14} /> : <Play size={14} />,
      run: toggleRecording,
    },
    {
      id: 'export-har',
      label: 'Export Session as HAR 1.2',
      group: 'Actions',
      icon: <Download size={14} />,
      run: () => {
        const data = exportAsHAR(requests, { redact: settings.redactInHarExport });
        downloadFile(data, `apiinspector_${Date.now()}.har`);
        pushToast({ type: 'success', title: `Exported ${requests.length} requests to HAR` });
      },
    },
    {
      id: 'load-demo',
      label: 'Load Sample API Session',
      group: 'Actions',
      hint: 'Demo data',
      icon: <Sparkles size={14} />,
      run: () => {
        addRequestsBulk(createSampleSession(), false);
        setActiveView('traffic');
        pushToast({ type: 'success', title: 'Sample session loaded' });
      },
    },
    {
      id: 'clear',
      label: 'Clear All Unpinned Requests',
      group: 'Actions',
      icon: <Trash2 size={14} />,
      run: () => clearRequests(true),
    },
    {
      id: 'view-traffic',
      label: 'Go to Live Traffic',
      group: 'Navigation',
      icon: <Activity size={14} />,
      run: () => setActiveView('traffic'),
    },
    {
      id: 'view-collections',
      label: 'Go to Collections & Sessions',
      group: 'Navigation',
      icon: <Folder size={14} />,
      run: () => setActiveView('collections'),
    },
    {
      id: 'view-rules',
      label: 'Go to Rules & Overrides',
      group: 'Navigation',
      icon: <ShieldAlert size={14} />,
      run: () => setActiveView('rules'),
    },
    {
      id: 'view-analytics',
      label: 'Go to Traffic Analytics',
      group: 'Navigation',
      icon: <BarChart3 size={14} />,
      run: () => setActiveView('analytics'),
    },
    {
      id: 'theme-midnight',
      label: 'Theme: Midnight Dark',
      group: 'Preferences',
      icon: <Palette size={14} />,
      run: () => void updateSettings({ theme: 'midnight' }),
    },
    {
      id: 'theme-obsidian',
      label: 'Theme: Obsidian OLED',
      group: 'Preferences',
      icon: <Palette size={14} />,
      run: () => void updateSettings({ theme: 'obsidian' }),
    },
    {
      id: 'theme-graphite',
      label: 'Theme: Graphite Slate',
      group: 'Preferences',
      icon: <Palette size={14} />,
      run: () => void updateSettings({ theme: 'graphite' }),
    },
    {
      id: 'theme-light',
      label: 'Theme: Daylight Light',
      group: 'Preferences',
      icon: <Palette size={14} />,
      run: () => void updateSettings({ theme: 'light' }),
    },
    {
      id: 'shortcuts',
      label: 'Keyboard Shortcuts',
      group: 'Help',
      hint: '?',
      icon: <Keyboard size={14} />,
      run: () => setShortcutsOpen(true),
    },
    {
      id: 'settings',
      label: 'Open Extension Settings',
      group: 'Help',
      icon: <Settings size={14} />,
      run: () => {
        if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
          chrome.runtime.openOptionsPage();
        } else {
          window.open('/options.html', '_blank');
        }
      },
    },
  ], [addRequestsBulk, clearRequests, isRecording, openComposer, pushToast, requests, setActiveView, setShortcutsOpen, settings.redactInHarExport, toggleRecording, updateSettings]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedActions = q
      ? actions.filter((a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q))
      : actions;

    const matchedRequests = q
      ? requests
          .filter(
            (r) =>
              r.url.toLowerCase().includes(q) ||
              r.method.toLowerCase().includes(q) ||
              String(r.status).includes(q)
          )
          .slice(0, 8)
      : requests.slice(-5).reverse();

    return { matchedActions, matchedRequests };
  }, [actions, query, requests]);

  const totalItems = results.matchedActions.length + results.matchedRequests.length;

  const executeAt = (index: number) => {
    if (index < results.matchedActions.length) {
      results.matchedActions[index].run();
      setOpen(false);
    } else {
      const req = results.matchedRequests[index - results.matchedActions.length];
      if (req) {
        selectRequest(req.id);
        setActiveView('traffic');
        setOpen(false);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/55 pt-[12vh] px-4 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="animate-modal-in w-full max-w-xl overflow-hidden rounded-xl border border-border bg-surface-2 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <Search size={16} className="text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => (totalItems ? (i + 1) % totalItems : 0));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => (totalItems ? (i - 1 + totalItems) % totalItems : 0));
              }
              if (e.key === 'Enter' && totalItems > 0) {
                e.preventDefault();
                executeAt(activeIdx);
              }
            }}
            placeholder="Type a command or search captured requests…"
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-auto p-2 space-y-2">
          {results.matchedActions.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Commands
              </div>
              {results.matchedActions.map((action, idx) => (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => executeAt(idx)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                    activeIdx === idx ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-accent'
                  )}
                >
                  <span className="opacity-80">{action.icon}</span>
                  <span className="flex-1 font-medium">{action.label}</span>
                  {action.hint && (
                    <span className={cn('text-[10px] font-mono', activeIdx === idx ? 'opacity-80' : 'text-muted-foreground')}>
                      {action.hint}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {results.matchedRequests.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Captured Requests
              </div>
              {results.matchedRequests.map((req, idx) => {
                const flatIdx = results.matchedActions.length + idx;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(flatIdx)}
                    onClick={() => executeAt(flatIdx)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                      activeIdx === flatIdx ? 'bg-accent text-foreground' : 'text-foreground hover:bg-accent/60'
                    )}
                  >
                    <MethodBadge method={req.method} compact />
                    <span className="flex-1 min-w-0 truncate font-mono text-[11px]">
                      {parseUrlParts(req.url).pathWithQuery}
                    </span>
                    <StatusBadge status={req.status} />
                  </button>
                );
              })}
            </div>
          )}

          {totalItems === 0 && (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No matching commands or requests.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
