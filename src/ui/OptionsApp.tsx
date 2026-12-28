import { useEffect, useState } from 'react';
import {
  Sparkles,
  Shield,
  Sliders,
  Palette,
  Database,
  Info,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Download,
  Trash2,
  Eye,
  EyeOff,
  ExternalLink,
  User,
} from 'lucide-react';
import { DEFAULT_MODELS, type AIProvider, type AppSettings } from '../types/network';
import { useSettingsStore } from '../stores/settingsStore';
import { clearAllDatabaseData, exportDatabaseBackup, getStorageStats } from '../stores/db';
import { testAIConnection } from '../ai/client';
import { THEME_OPTIONS } from '../utils/theme';
import { downloadFile } from '../utils/download';
import { APP_INFO } from '../utils/constants';
import logoUrl from '../assets/logo.png';
import { cn } from '../utils/cn';

type SectionId = 'ai' | 'capture' | 'privacy' | 'appearance' | 'storage' | 'about';

const SECTIONS: { id: SectionId; label: string; icon: typeof Sparkles }[] = [
  { id: 'ai', label: 'AI & Models', icon: Sparkles },
  { id: 'capture', label: 'Capture & Limits', icon: Sliders },
  { id: 'privacy', label: 'Privacy & Redaction', icon: Shield },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'storage', label: 'Data & Storage', icon: Database },
  { id: 'about', label: 'About', icon: Info },
];

export default function OptionsApp() {
  const settings = useSettingsStore((s) => s.settings);
  const init = useSettingsStore((s) => s.init);
  const replaceSettings = useSettingsStore((s) => s.replaceSettings);

  const [section, setSection] = useState<SectionId>('ai');
  const [localDraft, setLocalDraft] = useState<AppSettings | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [testing, setTesting] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; latencyMs: number } | null>(null);
  const [stats, setStats] = useState({ collections: 0, savedRequests: 0, sessions: 0, replayHistory: 0, rules: 0 });

  const draft = localDraft ?? settings;

  useEffect(() => {
    void init();
    void getStorageStats().then(setStats);
  }, [init]);

  const update = (patch: Partial<AppSettings>) => {
    setLocalDraft((prev) => ({ ...(prev ?? settings), ...patch }));
  };

  const handleProviderChange = (provider: AIProvider) => {
    const models = DEFAULT_MODELS[provider];
    update({
      aiProvider: provider,
      aiModel: models[0]?.value || '',
    });
    setCustomModelMode(false);
    setTestResult(null);
  };

  const presetValues = draft.aiProvider === 'custom' ? [] : DEFAULT_MODELS[draft.aiProvider].map((m) => m.value);
  const isCustomModelActive =
    draft.aiProvider !== 'custom' && (customModelMode || (Boolean(draft.aiModel) && !presetValues.includes(draft.aiModel)));

  const handleSave = async () => {
    const cleaned: AppSettings = {
      ...draft,
      aiModel: draft.aiModel.trim() || DEFAULT_MODELS[draft.aiProvider][0]?.value || '',
      aiCustomBaseUrl: draft.aiCustomBaseUrl.trim(),
    };
    setLocalDraft(cleaned);
    await replaceSettings(cleaned);
    setSaveNotice('All settings saved!');
    setTimeout(() => setSaveNotice(''), 2600);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testAIConnection(draft);
    setTestResult(res);
    setTesting(false);
  };

  const handleExportBackup = async () => {
    const json = await exportDatabaseBackup();
    downloadFile(json, `apiinspector-backup-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const handleClearDb = async () => {
    if (!confirm('Clear all saved collections, endpoints, session snapshots, replay history, and rules?')) return;
    await clearAllDatabaseData();
    setStats(await getStorageStats());
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-5xl px-6 py-8">
        {/* Top bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <img src={logoUrl} alt="APIInspector" className="h-10 w-10 rounded-xl border border-border shadow-sm" />
            <div>
              <h1 className="text-xl font-bold tracking-tight">APIInspector Settings</h1>
              <p className="text-xs text-muted-foreground">Configure AI providers, capture defaults, privacy redaction, themes, and local storage.</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {saveNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-500">
                <CheckCircle2 size={14} /> {saveNotice}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer shadow-sm"
            >
              <Save size={14} /> Save Changes
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6">
          {/* Sidebar */}
          <nav className="space-y-1">
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                    section === item.id
                      ? 'bg-primary/15 text-primary border border-primary/25'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground border border-transparent'
                  )}
                >
                  <Icon size={15} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Content Card */}
          <div className="rounded-xl border border-border bg-card p-6 space-y-6">
            {section === 'ai' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">AI Provider & Model</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Keys are sent directly from your browser to your chosen provider — never to any intermediary server.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {([
                    { id: 'gemini', title: 'Google Gemini', sub: 'Gemini 4 / 3.8 / Custom' },
                    { id: 'openai', title: 'OpenAI', sub: 'GPT-6 / GPT-5 / Custom' },
                    { id: 'custom', title: 'OpenAI-Compatible', sub: 'Ollama, Groq, OpenRouter' },
                  ] as const).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleProviderChange(p.id)}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-all cursor-pointer',
                        draft.aiProvider === p.id
                          ? 'border-primary bg-primary/10 shadow-sm'
                          : 'border-border bg-background hover:border-line-strong'
                      )}
                    >
                      <div className="text-xs font-semibold text-foreground">{p.title}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">{p.sub}</div>
                    </button>
                  ))}
                </div>

                {draft.aiProvider === 'custom' && (
                  <div>
                    <label htmlFor="ai-custom-url" className="mb-1 block text-xs font-medium">Custom Base URL</label>
                    <input
                      id="ai-custom-url"
                      name="ai-custom-url"
                      type="url"
                      value={draft.aiCustomBaseUrl}
                      onChange={(e) => update({ aiCustomBaseUrl: e.target.value })}
                      placeholder="http://localhost:11434/v1"
                      className="h-9 w-full rounded-lg border border-border bg-input px-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ai-model-field" className="mb-1 block text-xs font-medium">Model</label>
                    {draft.aiProvider !== 'custom' ? (
                      <div className="space-y-2">
                        <select
                          id="ai-model-field"
                          name="ai-model"
                          value={isCustomModelActive ? '__custom__' : draft.aiModel}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__custom__') {
                              setCustomModelMode(true);
                              if (presetValues.includes(draft.aiModel)) {
                                update({ aiModel: '' });
                              }
                            } else {
                              setCustomModelMode(false);
                              update({ aiModel: val });
                            }
                          }}
                          className="h-9 w-full rounded-lg border border-border bg-input px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                        >
                          {DEFAULT_MODELS[draft.aiProvider].map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                          <option value="__custom__">Custom model ID…</option>
                        </select>
                        {isCustomModelActive && (
                          <div className="space-y-1">
                            <input
                              id="ai-custom-model-id"
                              name="ai-custom-model-id"
                              aria-label="Custom model ID"
                              type="text"
                              value={draft.aiModel}
                              onChange={(e) => update({ aiModel: e.target.value })}
                              placeholder={
                                draft.aiProvider === 'gemini'
                                  ? 'e.g., gemini-4-argon or gemini-flash-latest'
                                  : 'e.g., gpt-6.2-cyber or gpt-5.4'
                              }
                              className="h-9 w-full rounded-lg border border-primary/40 bg-input px-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <p className="text-[10.5px] text-muted-foreground">
                              Enter any active {draft.aiProvider === 'gemini' ? 'Gemini API' : 'OpenAI API'} model ID.
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <input
                        id="ai-model-field"
                        name="ai-model"
                        type="text"
                        value={draft.aiModel}
                        onChange={(e) => update({ aiModel: e.target.value })}
                        placeholder="llama-3.3-70b-versatile"
                        className="h-9 w-full rounded-lg border border-border bg-input px-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    )}
                  </div>

                  <div>
                    <label htmlFor="ai-temperature" className="mb-1 block text-xs font-medium">Temperature ({draft.aiTemperature})</label>
                    <input
                      id="ai-temperature"
                      name="ai-temperature"
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={draft.aiTemperature}
                      onChange={(e) => update({ aiTemperature: Number(e.target.value) })}
                      className="mt-2 w-full accent-indigo-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="ai-api-key" className="mb-1 block text-xs font-medium">
                    API Key {draft.aiProvider === 'custom' && <span className="text-muted-foreground">(optional for local Ollama)</span>}
                  </label>
                  <div className="relative">
                    <input
                      id="ai-api-key"
                      name="ai-api-key"
                      autoComplete="off"
                      type={showKey ? 'text' : 'password'}
                      value={draft.aiApiKey}
                      onChange={(e) => update({ aiApiKey: e.target.value })}
                      placeholder="Paste your API key…"
                      className="h-9 w-full rounded-lg border border-border bg-input pl-3 pr-10 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label={showKey ? 'Hide key' : 'Show key'}
                    >
                      {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Stored in {draft.storageMode === 'local' ? 'chrome.storage.local (stays on this device)' : 'chrome.storage.sync (syncs across your Chrome profile)'}. Gemini keys are sent via <code className="font-mono">x-goog-api-key</code> header, never in the URL.
                  </p>
                </div>

                <div>
                  <label htmlFor="ai-max-body-chars" className="mb-1 block text-xs font-medium">Max Body Context Sent to AI (characters)</label>
                  <input
                    id="ai-max-body-chars"
                    name="ai-max-body-chars"
                    type="number"
                    min={500}
                    max={50000}
                    step={500}
                    value={draft.aiMaxBodyChars}
                    onChange={(e) => update({ aiMaxBodyChars: Math.max(500, Number(e.target.value) || 8000) })}
                    className="h-9 w-48 rounded-lg border border-border bg-input px-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={() => void handleTest()}
                    disabled={testing}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-medium hover:bg-accent disabled:opacity-50 cursor-pointer"
                  >
                    {testing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} className="text-violet-400" />}
                    Test AI Connection
                  </button>

                  {testResult && (
                    <div
                      className={cn(
                        'inline-flex items-center gap-1.5 text-xs',
                        testResult.ok ? 'text-emerald-500' : 'text-rose-500'
                      )}
                    >
                      {testResult.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                      <span>{testResult.message} ({testResult.latencyMs} ms)</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'capture' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">Capture & Performance Defaults</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Tune memory caps, waterfall display, and slow request thresholds.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Max Requests Kept in Memory</label>
                    <select
                      value={draft.maxRequests}
                      onChange={(e) => update({ maxRequests: Number(e.target.value) })}
                      className="h-9 w-full rounded-lg border border-border bg-input px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value={1000}>1,000 requests</option>
                      <option value={2500}>2,500 requests</option>
                      <option value={5000}>5,000 requests (recommended)</option>
                      <option value={10000}>10,000 requests</option>
                      <option value={20000}>20,000 requests</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Slow Request Threshold (ms)</label>
                    <input
                      type="number"
                      min={50}
                      max={10000}
                      step={50}
                      value={draft.slowThresholdMs}
                      onChange={(e) => update({ slowThresholdMs: Number(e.target.value) || 500 })}
                      className="h-9 w-full rounded-lg border border-border bg-input px-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>

                <ToggleRow
                  label="Preserve log on navigation by default"
                  description="Keep previously captured requests when the inspected page reloads or navigates."
                  checked={draft.preserveLogDefault}
                  onChange={(v) => update({ preserveLogDefault: v })}
                />
                <ToggleRow
                  label="Show mini waterfall column"
                  description="Display a relative timing bar for each row in the request list."
                  checked={draft.showWaterfallColumn}
                  onChange={(v) => update({ showWaterfallColumn: v })}
                />
                <ToggleRow
                  label="Auto-scroll to newest request"
                  description="Keep the request list pinned to the bottom as traffic arrives."
                  checked={draft.autoScroll}
                  onChange={(v) => update({ autoScroll: v })}
                />
              </div>
            )}

            {section === 'privacy' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">Privacy & Secret Redaction</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Protect tokens, cookies, and API keys before sharing or sending to AI models.</p>
                </div>

                <ToggleRow
                  label="Redact secrets before sending to AI"
                  description="Automatically mask Authorization, Cookie, X-API-Key, query tokens, and sensitive JSON fields."
                  checked={draft.aiRedactSecrets}
                  onChange={(v) => update({ aiRedactSecrets: v })}
                />
                <ToggleRow
                  label="Redact secrets when exporting HAR files"
                  description="Strip auth headers, cookies, and password/token fields from downloaded .har archives."
                  checked={draft.redactInHarExport}
                  onChange={(v) => update({ redactInHarExport: v })}
                />

                <div>
                  <label className="mb-1 block text-xs font-medium">Settings Storage Location</label>
                  <select
                    value={draft.storageMode}
                    onChange={(e) => update({ storageMode: e.target.value as 'local' | 'sync' })}
                    className="h-9 w-full max-w-sm rounded-lg border border-border bg-input px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="local">Local Only (recommended — stays on this device)</option>
                    <option value="sync">Chrome Sync (syncs across signed-in devices)</option>
                  </select>
                </div>
              </div>
            )}

            {section === 'appearance' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">Appearance & Density</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Choose your preferred workspace palette and table density.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        update({ theme: t.id });
                        void replaceSettings({ ...draft, theme: t.id });
                      }}
                      className={cn(
                        'flex items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer',
                        draft.theme === t.id
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-background hover:border-line-strong'
                      )}
                    >
                      <span
                        className="h-8 w-8 shrink-0 rounded-lg border border-border/80 shadow-inner"
                        style={{ background: t.swatch }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground">{t.label}</div>
                        <div className="text-[10.5px] text-muted-foreground truncate">{t.description}</div>
                      </div>
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium">Request Table Density</label>
                  <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                    {(['comfortable', 'compact'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => update({ density: d })}
                        className={cn(
                          'rounded-md px-3.5 py-1.5 text-xs font-medium capitalize cursor-pointer',
                          draft.density === d ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {section === 'storage' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold">Local IndexedDB Storage</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">All collections, session snapshots, replay history, and rules live locally in your browser.</p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <StatBox label="Collections" value={stats.collections} />
                  <StatBox label="Saved APIs" value={stats.savedRequests} />
                  <StatBox label="Sessions" value={stats.sessions} />
                  <StatBox label="Replays" value={stats.replayHistory} />
                  <StatBox label="Rules" value={stats.rules} />
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={() => void handleExportBackup()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-4 text-xs font-medium hover:bg-accent cursor-pointer"
                  >
                    <Download size={14} /> Export Full Backup (JSON)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearDb()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 text-xs font-medium text-rose-500 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 size={14} /> Clear All Local Data
                  </button>
                </div>
              </div>
            )}

            {section === 'about' && (
              <div className="space-y-4 text-xs leading-relaxed text-muted-foreground">
                <div className="flex items-center gap-3">
                  <img src={logoUrl} alt="APIInspector" className="h-12 w-12 rounded-xl border border-border" />
                  <div>
                    <h2 className="text-base font-bold text-foreground">{APP_INFO.name} v{APP_INFO.version}</h2>
                    <p>Professional Chrome DevTools API debugging & traffic analysis platform.</p>
                  </div>
                </div>

                {/* Author & Repository Card */}
                <div className="rounded-xl border border-border bg-background p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/25">
                      <User size={16} />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-foreground">{APP_INFO.author}</div>
                      <a
                        href={APP_INFO.githubProfileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-mono text-primary hover:underline"
                      >
                        github.com/{APP_INFO.authorHandle}
                      </a>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={APP_INFO.githubRepoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
                    >
                      GitHub Repo <ExternalLink size={12} />
                    </a>
                    <a
                      href={APP_INFO.githubIssuesUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-accent transition-colors"
                    >
                      Report Issue
                    </a>
                  </div>
                </div>

                <p>
                  Built with React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, TanStack Virtual, and Dexie IndexedDB. Licensed under <strong className="text-foreground">{APP_INFO.license}</strong>.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  {[
                    'Virtualized high-throughput traffic list',
                    'Interactive Request Composer & Replay',
                    'Structural JSON & Header Diff viewer',
                    'MV3 declarativeNetRequest Rules & Overrides',
                    'RFC Base64URL JWT decoder & security audit',
                    'GraphQL query, mutation, batch & error parser',
                    'TypeScript, Zod & JSON Schema generators',
                    'Multi-provider AI debugging with redaction',
                  ].map((feat) => (
                    <div key={feat} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                      <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
          <span>
            {APP_INFO.name} v{APP_INFO.version} · Built by{' '}
            <a href={APP_INFO.githubProfileUrl} target="_blank" rel="noreferrer" className="font-medium text-foreground hover:text-primary hover:underline">
              {APP_INFO.author}
            </a>
          </span>
          <a href={APP_INFO.githubRepoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
            {APP_INFO.githubRepoUrl.replace('https://', '')} <ExternalLink size={11} />
          </a>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background px-4 py-3">
      <div>
        <div className="text-xs font-medium text-foreground">{label}</div>
        <div className="text-[11px] text-muted-foreground mt-0.5">{description}</div>
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer',
          checked ? 'bg-primary' : 'bg-muted'
        )}
        aria-pressed={checked}
      >
        <span
          className={cn(
            'inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-4.5' : 'translate-x-1'
          )}
        />
      </button>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3 text-center">
      <div className="font-mono text-lg font-bold tabular-nums text-foreground">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{label}</div>
    </div>
  );
}
