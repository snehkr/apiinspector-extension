import { useEffect, useMemo, useRef, useState } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  BookmarkPlus,
  Pin,
  Copy,
  Check,
  GitCompare,
  Sparkles,
  ChevronDown,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Info,
  Loader2,
  Square,
  Code2,
  Lock,
  ExternalLink,
  Trash2,
  FileCode2,
} from 'lucide-react';
import type { NetworkRequest } from '../types/network';
import { useRequestStore } from '../stores/requestStore';
import { useSettingsStore } from '../stores/settingsStore';
import { exportAsCurl } from '../exporters/curl';
import {
  exportAsAxios,
  exportAsFetch,
  exportAsGo,
  exportAsHTTPie,
  exportAsMarkdownReport,
  exportAsPython,
  type SnippetFormat,
} from '../exporters/snippets';
import { isGraphQLRequest, parseGraphQLOperations, parseGraphQLResponse } from '../analyzers/graphql';
import { extractTokensFromRequest, parseJWT } from '../analyzers/jwt';
import { AI_PRESETS, buildAIPrompt, getAIExplanation, type AIPresetId } from '../ai/client';
import { runRequestAudit, getAuditScore } from '../utils/securityAudit';
import { generateJsonSchema, generateTypeScriptInterfaces, generateZodSchema } from '../utils/schemaGenerator';
import {
  formatBytes,
  formatDuration,
  formatTimestamp,
  getResponseSize,
  getStatusLabel,
  inferMimeType,
  parseUrlParts,
  tryParseJson,
} from '../utils/format';
import { copyToClipboard } from '../utils/download';
import { resolveTheme } from '../utils/theme';
import { MethodBadge, StatusBadge, TypeChip } from './components/Badge';
import { KeyValueTable } from './components/KeyValueTable';
import { JsonViewer } from './components/JsonViewer';
import { TimingWaterfall } from './components/TimingWaterfall';
import { cn } from '../utils/cn';

type InspectorTab =
  | 'overview'
  | 'headers'
  | 'params'
  | 'payload'
  | 'response'
  | 'cookies'
  | 'timing'
  | 'graphql'
  | 'auth'
  | 'audit'
  | 'schema'
  | 'ai';

const COPY_OPTIONS: { id: SnippetFormat; label: string; group: string }[] = [
  { id: 'curl', label: 'cURL (Bash)', group: 'CLI' },
  { id: 'curl-ps', label: 'cURL (PowerShell)', group: 'CLI' },
  { id: 'httpie', label: 'HTTPie', group: 'CLI' },
  { id: 'fetch', label: 'Fetch API (JS/TS)', group: 'Code' },
  { id: 'axios', label: 'Axios', group: 'Code' },
  { id: 'python', label: 'Python requests', group: 'Code' },
  { id: 'go', label: 'Go net/http', group: 'Code' },
  { id: 'markdown', label: 'Markdown Report', group: 'Docs' },
];

function makeInsightEntry(
  content: string,
  promptLabel: string,
  model: string,
  provider: 'openai' | 'gemini' | 'custom'
) {
  return { content, promptLabel, model, provider, timestamp: Date.now() };
}

export function RequestDetails({ request }: { request: NetworkRequest }) {
  const settings = useSettingsStore((s) => s.settings);
  const isLight = resolveTheme(settings.theme) === 'light';

  const openComposer = useRequestStore((s) => s.openComposer);
  const openSaveModal = useRequestStore((s) => s.openSaveModal);
  const togglePin = useRequestStore((s) => s.togglePin);
  const setRequestNotes = useRequestStore((s) => s.setRequestNotes);
  const setCompareTarget = useRequestStore((s) => s.setCompareTarget);
  const compareRequestIds = useRequestStore((s) => s.compareRequestIds);
  const aiInsightsByRequestId = useRequestStore((s) => s.aiInsightsByRequestId);
  const addAiInsight = useRequestStore((s) => s.addAiInsight);
  const clearAiInsights = useRequestStore((s) => s.clearAiInsights);
  const pushToast = useRequestStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<InspectorTab>('response');
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [schemaMode, setSchemaMode] = useState<'ts' | 'zod' | 'json-schema'>('ts');
  const [selectedTokenIdx, setSelectedTokenIdx] = useState(0);

  // Per-request AI state (never leaks between requests!)
  const [aiPreset, setAiPreset] = useState<AIPresetId>('explain');
  const [customQuestion, setCustomQuestion] = useState('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const copyMenuRef = useRef<HTMLDivElement>(null);

  const isGraphQL = useMemo(() => isGraphQLRequest(request.url, request.postData), [request.url, request.postData]);
  const graphQLOps = useMemo(() => (isGraphQL ? parseGraphQLOperations(request.url, request.postData) : []), [isGraphQL, request.url, request.postData]);
  const graphQLRes = useMemo(() => (isGraphQL ? parseGraphQLResponse(request.responseBody) : null), [isGraphQL, request.responseBody]);

  const extractedTokens = useMemo(() => extractTokensFromRequest(request), [request]);
  const activeJwt = useMemo(() => {
    const tok = extractedTokens[selectedTokenIdx] || extractedTokens[0];
    return tok ? { ...tok, parsed: parseJWT(tok.token) } : null;
  }, [extractedTokens, selectedTokenIdx]);

  const auditIssues = useMemo(
    () => runRequestAudit(request, settings.slowThresholdMs),
    [request, settings.slowThresholdMs]
  );
  const auditScore = useMemo(() => getAuditScore(auditIssues), [auditIssues]);

  const parsedResponseJson = useMemo(() => tryParseJson(request.responseBody), [request.responseBody]);
  const generatedSchema = useMemo(() => {
    if (!parsedResponseJson.ok) return '';
    const lastSeg = parseUrlParts(request.url).filename.replace(/[^a-zA-Z0-9]/g, '');
    const baseName = lastSeg ? lastSeg.charAt(0).toUpperCase() + lastSeg.slice(1) : 'Api';
    if (schemaMode === 'ts') return generateTypeScriptInterfaces(parsedResponseJson.value, `${baseName}Response`);
    if (schemaMode === 'zod') return generateZodSchema(parsedResponseJson.value, `${baseName}Schema`);
    return JSON.stringify(generateJsonSchema(parsedResponseJson.value, `${baseName}Response`), null, 2);
  }, [parsedResponseJson, request.url, schemaMode]);

  const requestInsights = aiInsightsByRequestId[request.id] || [];

  // Abort any in-flight AI request on unmount (parent keys RequestDetails by request.id)
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const effectiveTab: InspectorTab =
    (activeTab === 'graphql' && !isGraphQL) ||
    (activeTab === 'auth' && extractedTokens.length === 0) ||
    (activeTab === 'schema' && !parsedResponseJson.ok)
      ? 'response'
      : activeTab;

  // Close copy dropdown on outside click
  useEffect(() => {
    if (!copyMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (copyMenuRef.current && !copyMenuRef.current.contains(e.target as Node)) {
        setCopyMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [copyMenuOpen]);

  const handleCopySnippet = async (format: SnippetFormat) => {
    let code = '';
    if (format === 'curl') code = exportAsCurl(request, 'bash');
    if (format === 'curl-ps') code = exportAsCurl(request, 'powershell');
    if (format === 'httpie') code = exportAsHTTPie(request);
    if (format === 'fetch') code = exportAsFetch(request);
    if (format === 'axios') code = exportAsAxios(request);
    if (format === 'python') code = exportAsPython(request);
    if (format === 'go') code = exportAsGo(request);
    if (format === 'markdown') code = exportAsMarkdownReport(request);

    if (code) {
      await copyToClipboard(code);
      const label = COPY_OPTIONS.find((o) => o.id === format)?.label || format;
      pushToast({ type: 'success', title: `Copied as ${label}` });
    }
    setCopyMenuOpen(false);
  };

  const handleRunAI = async (presetOverride?: AIPresetId) => {
    const preset = presetOverride || aiPreset;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAiLoading(true);
    setAiError('');
    try {
      const prompt = buildAIPrompt(request, preset, settings, customQuestion);
      const res = await getAIExplanation(prompt, { signal: controller.signal });
      const label =
        preset === 'custom'
          ? customQuestion.trim().slice(0, 42) || 'Custom Question'
          : AI_PRESETS.find((p) => p.id === preset)?.label || preset;
      addAiInsight(request.id, makeInsightEntry(res.content, label, res.model, res.provider));
      if (preset === 'custom') setCustomQuestion('');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setAiError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setIsAiLoading(false);
    }
  };

  const responseMime = inferMimeType(request);
  const statusLabel = getStatusLabel(request.status, request.statusText);
  const responseSize = getResponseSize(request);
  const critCount = auditIssues.filter((i) => i.severity === 'critical').length;
  const warnCount = auditIssues.filter((i) => i.severity === 'warning').length;

  const tabs: { id: InspectorTab; label: string; badge?: string | number; accent?: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'headers', label: 'Headers', badge: request.requestHeaders.length + request.responseHeaders.length },
    ...(request.queryString.length > 0 ? [{ id: 'params' as const, label: 'Params', badge: request.queryString.length }] : []),
    ...(request.postData ? [{ id: 'payload' as const, label: 'Payload' }] : []),
    { id: 'response', label: 'Response' },
    ...(request.requestCookies.length + request.responseCookies.length > 0
      ? [{ id: 'cookies' as const, label: 'Cookies', badge: request.requestCookies.length + request.responseCookies.length }]
      : []),
    { id: 'timing', label: 'Timing' },
    ...(isGraphQL ? [{ id: 'graphql' as const, label: 'GraphQL', badge: graphQLOps.length || undefined, accent: 'text-fuchsia-500' }] : []),
    ...(extractedTokens.length > 0 ? [{ id: 'auth' as const, label: 'Auth / JWT', badge: extractedTokens.length, accent: 'text-cyan-500' }] : []),
    {
      id: 'audit',
      label: 'Audit',
      badge: critCount + warnCount > 0 ? critCount + warnCount : undefined,
      accent: critCount > 0 ? 'text-rose-500' : warnCount > 0 ? 'text-amber-500' : 'text-emerald-500',
    },
    ...(parsedResponseJson.ok ? [{ id: 'schema' as const, label: 'Schema' }] : []),
    { id: 'ai', label: 'AI Insights', accent: 'text-violet-400' },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Top Request Summary Banner */}
      <div className="flex flex-col gap-2 border-b border-border bg-surface-1 px-3.5 py-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MethodBadge method={request.method} />
          <StatusBadge status={request.status} statusText={statusLabel} />
          <TypeChip type={request.resourceType} />
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums shrink-0">
            {formatDuration(request.time)}
          </span>
          {responseSize > 0 && (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums shrink-0 hidden sm:inline">
              {formatBytes(responseSize)}
            </span>
          )}

          {/* Primary Actions */}
          <div className="ml-auto flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => openComposer(request)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-accent cursor-pointer transition-colors"
              title="Edit & Replay in Composer (R)"
            >
              <Send size={11} />
              <span className="hidden md:inline">Replay</span>
            </button>

            <button
              type="button"
              onClick={() => setCompareTarget(request.id)}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors cursor-pointer',
                compareRequestIds[0] === request.id
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-500'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
              title="Compare with another request"
            >
              <GitCompare size={12} />
            </button>

            <button
              type="button"
              onClick={() => openSaveModal(request)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer transition-colors"
              title="Save to Collection"
            >
              <BookmarkPlus size={12} />
            </button>

            <button
              type="button"
              onClick={() => togglePin(request.id)}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors cursor-pointer',
                request.pinned
                  ? 'border-primary/40 bg-primary/15 text-primary'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
              title={request.pinned ? 'Unpin request (P)' : 'Pin request (P)'}
            >
              <Pin size={12} className={request.pinned ? 'fill-primary' : ''} />
            </button>

            {/* Copy-as Dropdown */}
            <div className="relative" ref={copyMenuRef}>
              <button
                type="button"
                onClick={() => setCopyMenuOpen((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90 cursor-pointer transition-opacity"
              >
                <Code2 size={12} />
                <span className="hidden sm:inline">Copy as</span>
                <ChevronDown size={11} />
              </button>
              {copyMenuOpen && (
                <div className="absolute right-0 top-8 z-40 w-48 rounded-lg border border-border bg-surface-2 p-1 shadow-2xl text-xs">
                  {COPY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void handleCopySnippet(opt.id)}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-foreground hover:bg-accent cursor-pointer"
                    >
                      <span>{opt.label}</span>
                      <span className="text-[10px] text-muted-foreground">{opt.group}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* URL bar */}
        <div className="group flex items-center gap-2 rounded-md border border-border/70 bg-input px-2.5 py-1.5 min-w-0">
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground select-text" title={request.url}>
            {request.url}
          </span>
          <button
            type="button"
            onClick={async () => {
              await copyToClipboard(request.url);
              setCopiedUrl(true);
              pushToast({ type: 'success', title: 'Copied URL' });
              setTimeout(() => setCopiedUrl(false), 1400);
            }}
            className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            title="Copy URL"
          >
            {copiedUrl ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
          </button>
          <a
            href={request.url}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground shrink-0"
            title="Open URL in new tab"
          >
            <ExternalLink size={12} />
          </a>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="flex items-center gap-0.5 overflow-x-auto scrollbar-hide border-b border-border bg-surface-1/60 px-2 shrink-0">
        {tabs.map((tab) => {
          const isActive = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'relative inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                isActive
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.id === 'ai' && <Sparkles size={12} className="text-violet-400" />}
              {tab.id === 'auth' && <Lock size={11} className="text-cyan-500" />}
              <span className={cn(!isActive && tab.accent)}>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0 font-mono text-[9.5px] leading-4 tabular-nums',
                    tab.id === 'audit' && critCount > 0
                      ? 'bg-rose-500/20 text-rose-500'
                      : tab.id === 'audit' && warnCount > 0
                        ? 'bg-amber-500/20 text-amber-500'
                        : 'bg-muted text-muted-foreground'
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-auto p-4">
        {effectiveTab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <OverviewStat label="Captured At" value={formatTimestamp(request.timestamp)} />
              <OverviewStat label="Protocol" value={request.httpVersion || '—'} />
              <OverviewStat label="Server IP" value={request.serverIPAddress || '—'} />
              <OverviewStat label="Audit Score" value={`${auditScore} / 100`} accent={auditScore >= 85 ? 'text-emerald-500' : auditScore >= 60 ? 'text-amber-500' : 'text-rose-500'} />
            </div>

            <KeyValueTable
              title="General Metadata"
              detectSensitive={false}
              items={[
                { name: 'Request URL', value: request.url },
                { name: 'Method', value: request.method.toUpperCase() },
                { name: 'Status', value: `${request.status} ${statusLabel}`.trim() },
                { name: 'MIME Type', value: responseMime },
                { name: 'Resource Type', value: request.resourceType || 'other' },
                { name: 'Duration', value: formatDuration(request.time) },
                { name: 'Response Size', value: formatBytes(responseSize) },
                ...(request.transferSize !== undefined ? [{ name: 'Transfer Size', value: formatBytes(request.transferSize) }] : []),
                ...(request.redirectURL ? [{ name: 'Redirect URL', value: request.redirectURL }] : []),
                ...(request.initiator ? [{ name: 'Initiator', value: request.initiator }] : []),
              ]}
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />

            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <label className="text-xs font-semibold text-foreground block">Developer Notes</label>
              <textarea
                value={request.notes || ''}
                onChange={(e) => setRequestNotes(request.id, e.target.value)}
                rows={3}
                placeholder="Add debugging notes or observations for this request…"
                className="w-full rounded-md border border-border bg-input p-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary resize-y"
              />
            </div>
          </div>
        )}

        {effectiveTab === 'headers' && (
          <div className="space-y-4">
            <KeyValueTable
              title="Response Headers"
              items={request.responseHeaders}
              emptyText="No response headers captured"
              searchable
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />
            <KeyValueTable
              title="Request Headers"
              items={request.requestHeaders}
              emptyText="No request headers captured"
              searchable
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />
          </div>
        )}

        {effectiveTab === 'params' && (
          <KeyValueTable
            title="Query String Parameters"
            items={request.queryString}
            emptyText="No query parameters"
            searchable
            onCopy={(m) => pushToast({ type: 'success', title: m })}
          />
        )}

        {effectiveTab === 'payload' && (
          <div className="space-y-4">
            {request.postData?.params && request.postData.params.length > 0 && (
              <KeyValueTable
                title="Form Data Parameters"
                items={request.postData.params.map((p) => ({
                  name: p.name,
                  value: p.fileName ? `[File: ${p.fileName}]` : p.value || '',
                }))}
                onCopy={(m) => pushToast({ type: 'success', title: m })}
              />
            )}
            <JsonViewer
              key={`payload-${request.id}`}
              body={request.postData?.text}
              mimeType={request.postData?.mimeType}
              emptyText="No request payload body"
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />
          </div>
        )}

        {effectiveTab === 'response' && (
          request.responsePending && !request.responseBody ? (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-8 text-xs text-muted-foreground">
              <Loader2 size={15} className="animate-spin text-primary" />
              Fetching response body…
            </div>
          ) : (
            <JsonViewer
              key={`res-${request.id}`}
              body={request.responseBody}
              mimeType={responseMime}
              encoding={request.responseEncoding}
              emptyText={request.status === 204 ? '204 No Content — empty response body' : 'No response body captured'}
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />
          )
        )}

        {effectiveTab === 'cookies' && (
          <div className="space-y-4">
            <KeyValueTable
              title="Request Cookies"
              items={request.requestCookies}
              emptyText="No request cookies"
              searchable
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />
            <KeyValueTable
              title="Response Cookies"
              items={request.responseCookies}
              emptyText="No response cookies"
              searchable
              onCopy={(m) => pushToast({ type: 'success', title: m })}
            />
          </div>
        )}

        {effectiveTab === 'timing' && (
          <TimingWaterfall request={request} slowThresholdMs={settings.slowThresholdMs} />
        )}

        {effectiveTab === 'graphql' && isGraphQL && (
          <div className="space-y-4">
            {graphQLRes?.errors && graphQLRes.errors.length > 0 && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-500">
                  <AlertTriangle size={14} />
                  GraphQL returned {graphQLRes.errors.length} error(s)
                </div>
                {graphQLRes.errors.map((err, i) => (
                  <div key={i} className="rounded bg-background/60 px-2.5 py-1.5 font-mono text-xs text-foreground">
                    {err.message}
                    {err.path && <div className="mt-0.5 text-[10px] text-muted-foreground">path: {err.path.join('.')}</div>}
                  </div>
                ))}
              </div>
            )}

            {graphQLOps.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
                URL matches GraphQL pattern, but no parseable GraphQL operation was found in the payload or query string.
              </div>
            ) : (
              graphQLOps.map((op, i) => (
                <div key={i} className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-border bg-surface-2/70 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-fuchsia-500/15 border border-fuchsia-500/30 px-1.5 py-0 font-mono text-[10px] font-bold uppercase text-fuchsia-500">
                        {op.operationType}
                      </span>
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {op.operationName || `Anonymous Operation #${i + 1}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await copyToClipboard(op.query);
                        pushToast({ type: 'success', title: 'Copied GraphQL query' });
                      }}
                      className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] hover:bg-accent cursor-pointer"
                    >
                      <Copy size={11} /> Copy
                    </button>
                  </div>
                  <div className="syntax-clean">
                    <SyntaxHighlighter
                      language="graphql"
                      style={isLight ? oneLight : oneDark}
                      codeTagProps={{ style: { background: 'transparent', textShadow: 'none' } }}
                      customStyle={{ margin: 0, padding: '12px', fontSize: '12px', background: 'transparent' }}
                    >
                      {op.query}
                    </SyntaxHighlighter>
                  </div>
                  {op.variables !== undefined && (
                    <div className="syntax-clean border-t border-border">
                      <div className="bg-surface-2/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Variables
                      </div>
                      <SyntaxHighlighter
                        language="json"
                        style={isLight ? oneLight : oneDark}
                        codeTagProps={{ style: { background: 'transparent', textShadow: 'none' } }}
                        customStyle={{ margin: 0, padding: '12px', fontSize: '12px', background: 'transparent' }}
                      >
                        {JSON.stringify(op.variables, null, 2)}
                      </SyntaxHighlighter>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {effectiveTab === 'auth' && activeJwt?.parsed && (
          <div className="space-y-4">
            {extractedTokens.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {extractedTokens.map((t, idx) => (
                  <button
                    key={`${t.source}-${t.name}-${idx}`}
                    type="button"
                    onClick={() => setSelectedTokenIdx(idx)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs font-mono cursor-pointer',
                      idx === selectedTokenIdx ? 'border-primary bg-primary/15 text-primary' : 'border-border bg-card text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {t.source}: {t.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <OverviewStat label="Algorithm" value={activeJwt.parsed.algorithm} />
              <OverviewStat
                label="Status"
                value={activeJwt.parsed.isExpired ? 'Expired' : activeJwt.parsed.isNotYetValid ? 'Not Yet Valid' : 'Active'}
                accent={activeJwt.parsed.isExpired ? 'text-rose-500' : 'text-emerald-500'}
              />
              <OverviewStat label="Expires" value={activeJwt.parsed.timeRemaining || 'No exp'} />
              <OverviewStat label="Source" value={`${activeJwt.source} (${activeJwt.name})`} />
            </div>

            {activeJwt.parsed.issues.length > 0 && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-amber-500">
                  <AlertTriangle size={14} /> Token Warnings
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-foreground/90">
                  {activeJwt.parsed.issues.map((iss, idx) => (
                    <li key={idx}>{iss}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="syntax-clean rounded-lg border border-border bg-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-surface-2/70 px-3 py-2">
                <span className="text-xs font-semibold">Decoded Payload Claims</span>
                <button
                  type="button"
                  onClick={async () => {
                    await copyToClipboard(JSON.stringify(activeJwt.parsed!.payload, null, 2));
                    pushToast({ type: 'success', title: 'Copied JWT payload' });
                  }}
                  className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] hover:bg-accent cursor-pointer"
                >
                  <Copy size={11} /> Copy
                </button>
              </div>
              <SyntaxHighlighter
                language="json"
                style={isLight ? oneLight : oneDark}
                codeTagProps={{ style: { background: 'transparent', textShadow: 'none' } }}
                customStyle={{ margin: 0, padding: '12px', fontSize: '12px', background: 'transparent' }}
              >
                {JSON.stringify(activeJwt.parsed.payload, null, 2)}
              </SyntaxHighlighter>
            </div>

            <div className="syntax-clean rounded-lg border border-border bg-card overflow-hidden">
              <div className="border-b border-border bg-surface-2/70 px-3 py-2 text-xs font-semibold">Decoded Header</div>
              <SyntaxHighlighter
                language="json"
                style={isLight ? oneLight : oneDark}
                codeTagProps={{ style: { background: 'transparent', textShadow: 'none' } }}
                customStyle={{ margin: 0, padding: '12px', fontSize: '12px', background: 'transparent' }}
              >
                {JSON.stringify(activeJwt.parsed.header, null, 2)}
              </SyntaxHighlighter>
            </div>
          </div>
        )}

        {effectiveTab === 'audit' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
              <div>
                <h3 className="text-sm font-semibold">Security & Performance Audit</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Automated local checks for transport security, CORS, cookie flags, secret leaks, latency, and caching.
                </p>
              </div>
              <div className="text-right">
                <div
                  className={cn(
                    'font-mono text-2xl font-bold tabular-nums',
                    auditScore >= 85 ? 'text-emerald-500' : auditScore >= 60 ? 'text-amber-500' : 'text-rose-500'
                  )}
                >
                  {auditScore}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Score / 100</div>
              </div>
            </div>

            {auditIssues.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-xs text-emerald-500 font-medium">
                <ShieldCheck size={18} />
                All automated security, reliability, and performance checks passed.
              </div>
            ) : (
              <div className="space-y-2.5">
                {auditIssues.map((issue) => (
                  <div
                    key={issue.id}
                    className={cn(
                      'rounded-xl border p-3.5 space-y-1.5',
                      issue.severity === 'critical' && 'border-rose-500/35 bg-rose-500/[0.06]',
                      issue.severity === 'warning' && 'border-amber-500/35 bg-amber-500/[0.06]',
                      issue.severity === 'info' && 'border-sky-500/25 bg-sky-500/[0.04]'
                    )}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      {issue.severity === 'critical' && <ShieldAlert size={14} className="text-rose-500" />}
                      {issue.severity === 'warning' && <AlertTriangle size={14} className="text-amber-500" />}
                      {issue.severity === 'info' && <Info size={14} className="text-sky-400" />}
                      <span className="text-xs font-semibold text-foreground">{issue.title}</span>
                      <span className="ml-auto rounded border border-border bg-background/70 px-1.5 py-0 text-[10px] font-mono uppercase text-muted-foreground">
                        {issue.category}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{issue.description}</p>
                    <p className="text-xs text-foreground/90">
                      <strong className="font-semibold">Fix:</strong> {issue.recommendation}
                    </p>
                    {issue.evidence && (
                      <div className="rounded bg-background/60 px-2 py-1 font-mono text-[11px] text-muted-foreground break-all">
                        {issue.evidence}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {effectiveTab === 'schema' && parsedResponseJson.ok && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-1 p-0.5">
                {[
                  { id: 'ts', label: 'TypeScript Interfaces' },
                  { id: 'zod', label: 'Zod Schema' },
                  { id: 'json-schema', label: 'JSON Schema' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSchemaMode(m.id as typeof schemaMode)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors',
                      schemaMode === m.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={async () => {
                  await copyToClipboard(generatedSchema);
                  pushToast({ type: 'success', title: 'Copied generated schema' });
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent cursor-pointer"
              >
                <FileCode2 size={12} /> Copy Code
              </button>
            </div>
            <div className="syntax-clean rounded-lg border border-border bg-card overflow-hidden">
              <SyntaxHighlighter
                language={schemaMode === 'json-schema' ? 'json' : 'typescript'}
                style={isLight ? oneLight : oneDark}
                showLineNumbers
                codeTagProps={{ style: { background: 'transparent', textShadow: 'none' } }}
                customStyle={{ margin: 0, padding: '14px', fontSize: '12px', background: 'transparent' }}
              >
                {generatedSchema}
              </SyntaxHighlighter>
            </div>
          </div>
        )}

        {effectiveTab === 'ai' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.05] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Sparkles size={14} className="text-violet-400" />
                    AI Request Debugger
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Provider: <strong className="text-foreground capitalize">{settings.aiProvider}</strong> · Model: <code className="font-mono">{settings.aiModel}</code>
                    {settings.aiRedactSecrets && ' · Secrets redacted'}
                  </p>
                </div>
                {requestInsights.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearAiInsights(request.id)}
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 size={11} /> Clear history
                  </button>
                )}
              </div>

              {/* Preset chips */}
              <div className="flex flex-wrap gap-1.5">
                {AI_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isAiLoading}
                    onClick={() => {
                      setAiPreset(preset.id);
                      void handleRunAI(preset.id);
                    }}
                    title={preset.description}
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50',
                      aiPreset === preset.id && isAiLoading
                        ? 'border-violet-500 bg-violet-500/20 text-violet-300'
                        : 'border-border bg-background text-foreground hover:border-violet-500/40 hover:bg-violet-500/10'
                    )}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>

              {/* Custom question input */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && customQuestion.trim() && !isAiLoading) {
                      void handleRunAI('custom');
                    }
                  }}
                  placeholder="Ask anything about this request (e.g., Why did it return 401?)…"
                  className="h-8 flex-1 rounded-md border border-border bg-input px-3 text-xs focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
                {isAiLoading ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex h-8 items-center gap-1 rounded-md bg-rose-500 px-3 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Square size={11} /> Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRunAI(customQuestion.trim() ? 'custom' : aiPreset)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-violet-600 px-3.5 text-xs font-semibold text-white hover:bg-violet-500 transition-colors cursor-pointer"
                  >
                    <Sparkles size={12} /> Analyze
                  </button>
                )}
              </div>
            </div>

            {isAiLoading && (
              <div className="flex items-center gap-2.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-xs text-violet-300">
                <Loader2 size={14} className="animate-spin" />
                Analyzing request with {settings.aiModel}…
              </div>
            )}

            {aiError && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-500">
                <strong>Error:</strong> {aiError}
              </div>
            )}

            {requestInsights.map((entry, idx) => (
              <div key={`${entry.timestamp}-${idx}`} className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-border bg-surface-2/60 px-4 py-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">{entry.promptLabel}</span>
                    <span className="rounded bg-muted px-1.5 py-0 font-mono text-[10px] text-muted-foreground">
                      {entry.model}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">{formatTimestamp(entry.timestamp)}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await copyToClipboard(entry.content);
                        pushToast({ type: 'success', title: 'Copied AI response' });
                      }}
                      className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Copy Markdown"
                    >
                      <Copy size={12} />
                    </button>
                  </div>
                </div>
                <div className="p-4 prose prose-sm dark:prose-invert max-w-none prose-pre:bg-surface-0 prose-pre:border prose-pre:border-border prose-code:text-primary">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{entry.content}</ReactMarkdown>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OverviewStat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn('mt-1 truncate font-mono text-xs font-semibold text-foreground', accent)} title={value}>
        {value}
      </div>
    </div>
  );
}
