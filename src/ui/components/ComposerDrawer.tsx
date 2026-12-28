import { useState } from 'react';
import {
  Send,
  X,
  Plus,
  Trash2,
  Loader2,
  BookmarkPlus,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Clock,
  HardDrive,
} from 'lucide-react';
import type { KeyValuePair, NetworkRequest, ReplayResult } from '../../types/network';
import { useRequestStore } from '../../stores/requestStore';
import { db } from '../../stores/db';
import { formatBytes, formatDuration, inferResourceType, tryParseJson } from '../../utils/format';
import { JsonViewer } from './JsonViewer';
import { KeyValueTable } from './KeyValueTable';
import { StatusBadge } from './Badge';
import { cn } from '../../utils/cn';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

interface EditableRow {
  id: string;
  enabled: boolean;
  name: string;
  value: string;
}

function toEditable(pairs: KeyValuePair[] | undefined, filterPseudo = false): EditableRow[] {
  const rows = (pairs || [])
    .filter((p) => (!filterPseudo || !p.name.startsWith(':')))
    .map((p) => ({ id: crypto.randomUUID(), enabled: true, name: p.name, value: p.value }));
  return rows.length > 0 ? rows : [{ id: crypto.randomUUID(), enabled: true, name: '', value: '' }];
}

export function ComposerDrawer() {
  const isOpen = useRequestStore((s) => s.isComposerOpen);
  const seed = useRequestStore((s) => s.composerRequest);
  if (!isOpen) return null;
  return <ComposerDrawerInner key={seed?.id ?? 'new'} seed={seed} />;
}

function ComposerDrawerInner({ seed }: { seed: NetworkRequest | null }) {
  const closeComposer = useRequestStore((s) => s.closeComposer);
  const addRequest = useRequestStore((s) => s.addRequest);
  const addReplayResult = useRequestStore((s) => s.addReplayResult);
  const selectRequest = useRequestStore((s) => s.selectRequest);
  const openSaveModal = useRequestStore((s) => s.openSaveModal);
  const pushToast = useRequestStore((s) => s.pushToast);

  const [method, setMethod] = useState(() => (seed ? seed.method.toUpperCase() : 'GET'));
  const [url, setUrl] = useState(() => seed?.url || 'https://jsonplaceholder.typicode.com/todos/1');
  const [headers, setHeaders] = useState<EditableRow[]>(() =>
    seed
      ? toEditable(seed.requestHeaders, true)
      : [{ id: crypto.randomUUID(), enabled: true, name: 'Accept', value: 'application/json' }]
  );
  const [body, setBody] = useState(() => {
    const rawBody = seed?.postData?.text || '';
    const parsed = tryParseJson(rawBody);
    return parsed.ok ? JSON.stringify(parsed.value, null, 2) : rawBody;
  });
  const [credentials, setCredentials] = useState<RequestCredentials>('omit');
  const [timeoutMs, setTimeoutMs] = useState(30000);
  const [reqTab, setReqTab] = useState<'headers' | 'body' | 'settings'>(() =>
    seed?.postData?.text ? 'body' : 'headers'
  );
  const [resTab, setResTab] = useState<'body' | 'headers'>('body');
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState<ReplayResult | null>(null);

  const updateHeader = (id: string, patch: Partial<EditableRow>) => {
    setHeaders((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const formatBodyJson = () => {
    const parsed = tryParseJson(body);
    if (parsed.ok) {
      setBody(JSON.stringify(parsed.value, null, 2));
      pushToast({ type: 'success', title: 'JSON formatted' });
    } else {
      pushToast({ type: 'warning', title: 'Body is not valid JSON' });
    }
  };

  const buildPayload = () => ({
    url: url.trim(),
    method,
    requestHeaders: headers
      .filter((h) => h.enabled && h.name.trim())
      .map((h) => ({ name: h.name.trim(), value: h.value })),
    postData:
      body && method !== 'GET' && method !== 'HEAD'
        ? { mimeType: 'application/json', text: body }
        : undefined,
    credentials,
    timeoutMs,
  });

  const handleSend = async () => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      pushToast({ type: 'warning', title: 'Enter a request URL' });
      return;
    }

    setIsSending(true);
    const payload = buildPayload();

    const finishWithResult = async (res: ReplayResult) => {
      setResult(res);
      addReplayResult(res);
      try {
        await db.replayHistory.put(res);
      } catch {
        // Ignore IndexedDB unavailability
      }

      if (res.success && typeof res.status === 'number') {
        const now = Date.now();
        let queryString: KeyValuePair[] = [];
        try {
          const parsedUrl = new URL(payload.url);
          queryString = Array.from(parsedUrl.searchParams.entries()).map(([name, value]) => ({ name, value }));
        } catch {
          // Ignore
        }
        const synthetic: NetworkRequest = {
          id: crypto.randomUUID(),
          url: res.finalUrl || payload.url,
          method: payload.method,
          status: res.status,
          statusText: res.statusText,
          time: res.duration || 0,
          timestamp: now,
          startedDateTime: new Date(now).toISOString(),
          requestHeaders: payload.requestHeaders,
          responseHeaders: res.headers || [],
          queryString,
          requestCookies: [],
          responseCookies: [],
          postData: payload.postData,
          responseBody: res.body,
          responseSize: res.size,
          resourceType: inferResourceType({ url: payload.url, responseHeaders: res.headers || [] }),
          isReplayed: true,
          source: 'replay',
        };
        addRequest(synthetic);
        selectRequest(synthetic.id);
        pushToast({
          type: res.status < 400 ? 'success' : 'warning',
          title: `Replay completed (${res.status})`,
          description: `${formatDuration(res.duration)} · ${formatBytes(res.size)}`,
        });
      } else {
        pushToast({
          type: 'error',
          title: 'Replay failed',
          description: res.error || 'Could not complete request',
        });
      }
      setIsSending(false);
    };

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ action: 'REPLAY_REQUEST', request: payload }, (response) => {
        if (chrome.runtime.lastError || !response) {
          void finishWithResult({
            id: crypto.randomUUID(),
            originalRequestId: seed?.id,
            request: payload,
            success: false,
            error: chrome.runtime.lastError?.message || 'Background worker did not respond.',
            timestamp: Date.now(),
          });
          return;
        }
        void finishWithResult({
          id: crypto.randomUUID(),
          originalRequestId: seed?.id,
          request: payload,
          success: Boolean(response.success),
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
          body: response.body,
          duration: response.duration,
          size: response.size,
          finalUrl: response.finalUrl,
          redirected: response.redirected,
          error: response.error,
          timestamp: Date.now(),
        });
      });
    } else {
      // Fallback for standalone web preview (vite dev)
      const start = performance.now();
      try {
        const init: RequestInit = {
          method: payload.method,
          headers: payload.requestHeaders.reduce<Record<string, string>>((acc, h) => {
            acc[h.name] = h.value;
            return acc;
          }, {}),
          credentials: payload.credentials,
        };
        if (payload.postData?.text) init.body = payload.postData.text;
        const r = await fetch(payload.url, init);
        const text = await r.text();
        const resHeaders: KeyValuePair[] = [];
        r.headers.forEach((v, k) => resHeaders.push({ name: k, value: v }));
        await finishWithResult({
          id: crypto.randomUUID(),
          originalRequestId: seed?.id,
          request: payload,
          success: true,
          status: r.status,
          statusText: r.statusText,
          headers: resHeaders,
          body: text,
          duration: Math.round(performance.now() - start),
          size: new Blob([text]).size,
          finalUrl: r.url,
          redirected: r.redirected,
          timestamp: Date.now(),
        });
      } catch (err) {
        await finishWithResult({
          id: crypto.randomUUID(),
          originalRequestId: seed?.id,
          request: payload,
          success: false,
          error: err instanceof Error ? err.message : 'Network error (likely CORS in browser preview)',
          duration: Math.round(performance.now() - start),
          timestamp: Date.now(),
        });
      }
    }
  };

  const handleSave = () => {
    const payload = buildPayload();
    const now = Date.now();
    openSaveModal({
      id: crypto.randomUUID(),
      url: payload.url,
      method: payload.method,
      status: result?.status || seed?.status || 0,
      time: result?.duration || seed?.time || 0,
      timestamp: now,
      startedDateTime: new Date(now).toISOString(),
      requestHeaders: payload.requestHeaders,
      responseHeaders: result?.headers || seed?.responseHeaders || [],
      queryString: [],
      requestCookies: [],
      responseCookies: [],
      postData: payload.postData,
      responseBody: result?.body ?? seed?.responseBody,
      source: 'replay',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="animate-modal-in flex h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-surface-1 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {seed ? 'Edit & Replay Request' : 'Request Composer'}
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Modify method, URL, headers, or body and execute through the extension service worker.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-accent cursor-pointer"
            >
              <BookmarkPlus size={13} />
              Save
            </button>
            <button
              type="button"
              onClick={closeComposer}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              aria-label="Close composer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* URL bar */}
        <div className="flex items-center gap-2 border-b border-border bg-background p-3">
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-9 rounded-md border border-border bg-input px-2.5 font-mono text-xs font-bold focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                void handleSend();
              }
            }}
            placeholder="https://api.example.com/v1/resource"
            className="h-9 flex-1 min-w-0 rounded-md border border-border bg-input px-3 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isSending}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer shrink-0"
          >
            {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
            <span>{isSending ? 'Sending…' : 'Send'}</span>
          </button>
        </div>

        {/* Split body: Request | Response */}
        <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden">
          {/* Request side */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center gap-1 border-b border-border bg-surface-2/50 px-3 pt-2">
              {(['headers', 'body', 'settings'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setReqTab(tab)}
                  className={cn(
                    'border-b-2 px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer',
                    reqTab === tab
                      ? 'border-primary text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab === 'headers'
                    ? `Headers (${headers.filter((h) => h.enabled && h.name.trim()).length})`
                    : tab}
                </button>
              ))}
              {reqTab === 'body' && (
                <button
                  type="button"
                  onClick={formatBodyJson}
                  className="ml-auto mb-1 inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-primary hover:bg-primary/10 cursor-pointer"
                >
                  <Sparkles size={11} />
                  Format JSON
                </button>
              )}
            </div>

            <div className="flex-1 overflow-auto p-3">
              {reqTab === 'headers' && (
                <div className="space-y-2">
                  {headers.map((row) => (
                    <div key={row.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={(e) => updateHeader(row.id, { enabled: e.target.checked })}
                        className="h-3.5 w-3.5 accent-indigo-500 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateHeader(row.id, { name: e.target.value })}
                        placeholder="Header name"
                        className="h-8 w-44 rounded border border-border bg-input px-2 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                      <input
                        type="text"
                        value={row.value}
                        onChange={(e) => updateHeader(row.id, { value: e.target.value })}
                        placeholder="Value"
                        className="h-8 flex-1 min-w-0 rounded border border-border bg-input px-2 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setHeaders((rows) => rows.filter((r) => r.id !== row.id))}
                        className="rounded p-1.5 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                        aria-label="Remove header"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setHeaders((rows) => [...rows, { id: crypto.randomUUID(), enabled: true, name: '', value: '' }])
                    }
                    className="mt-1 inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:border-primary hover:text-foreground cursor-pointer"
                  >
                    <Plus size={13} />
                    Add header
                  </button>
                  <p className="pt-2 text-[11px] text-muted-foreground">
                    Note: Browsers automatically strip forbidden fetch headers (e.g., <code className="font-mono">Host</code>, <code className="font-mono">Cookie</code>, <code className="font-mono">Origin</code>).
                  </p>
                </div>
              )}

              {reqTab === 'body' && (
                <div className="flex h-full flex-col gap-2">
                  {(method === 'GET' || method === 'HEAD') && (
                    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-300">
                      {method} requests do not send a body. Change the method to POST, PUT, or PATCH to send payload data.
                    </div>
                  )}
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder='{"key": "value"}'
                    spellCheck={false}
                    className="flex-1 min-h-[260px] w-full resize-none rounded-lg border border-border bg-input p-3 font-mono text-xs leading-relaxed focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              )}

              {reqTab === 'settings' && (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="mb-1 block font-medium text-foreground">Credentials Mode</label>
                    <select
                      value={credentials}
                      onChange={(e) => setCredentials(e.target.value as RequestCredentials)}
                      className="h-8 w-full max-w-xs rounded border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="omit">Omit cookies (default)</option>
                      <option value="same-origin">Same-origin</option>
                      <option value="include">Include credentials / cookies</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-foreground">Request Timeout (ms)</label>
                    <input
                      type="number"
                      min={1000}
                      max={120000}
                      step={1000}
                      value={timeoutMs}
                      onChange={(e) => setTimeoutMs(Number(e.target.value) || 30000)}
                      className="h-8 w-44 rounded border border-border bg-input px-2.5 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Response side */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-background/40">
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-2/50 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold">Response</span>
                {result?.success && typeof result.status === 'number' && (
                  <StatusBadge status={result.status} statusText={result.statusText} />
                )}
                {result && !result.success && (
                  <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-medium text-rose-500">
                    <AlertCircle size={11} /> Error
                  </span>
                )}
              </div>
              {result && (
                <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={11} />
                    {formatDuration(result.duration)}
                  </span>
                  {result.size !== undefined && (
                    <span className="inline-flex items-center gap-1">
                      <HardDrive size={11} />
                      {formatBytes(result.size)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {result?.success && (
              <div className="flex items-center gap-1 border-b border-border bg-surface-2/30 px-3">
                {(['body', 'headers'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setResTab(t)}
                    className={cn(
                      'border-b-2 px-3 py-1.5 text-xs font-medium capitalize cursor-pointer',
                      resTab === t
                        ? 'border-primary text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {t === 'headers' ? `Headers (${result.headers?.length || 0})` : 'Body'}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-auto p-3">
              {!result && !isSending && (
                <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
                  <Send size={26} className="mb-2 opacity-30" />
                  <p className="text-xs font-medium">Ready to send</p>
                  <p className="mt-1 text-[11px]">Press <kbd className="rounded border border-border bg-muted px-1 font-mono">Ctrl+Enter</kbd> to replay immediately.</p>
                </div>
              )}
              {isSending && (
                <div className="flex h-full flex-col items-center justify-center text-muted-foreground">
                  <Loader2 size={22} className="animate-spin text-primary mb-2" />
                  <span className="text-xs">Executing request…</span>
                </div>
              )}
              {result && !result.success && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-500 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertCircle size={14} /> Request failed
                  </div>
                  <p className="font-mono break-all text-foreground/90">{result.error}</p>
                </div>
              )}
              {result?.success && resTab === 'body' && (
                <div className="space-y-2">
                  {result.redirected && result.finalUrl && (
                    <div className="flex items-center gap-1.5 rounded border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-400 font-mono truncate">
                      <CheckCircle2 size={12} className="shrink-0" /> Redirected → {result.finalUrl}
                    </div>
                  )}
                  <JsonViewer
                    key={result.id}
                    body={result.body}
                    mimeType={result.headers?.find((h) => h.name.toLowerCase() === 'content-type')?.value}
                    onCopy={(msg) => pushToast({ type: 'success', title: msg })}
                  />
                </div>
              )}
              {result?.success && resTab === 'headers' && (
                <KeyValueTable
                  items={result.headers || []}
                  title="Response Headers"
                  searchable
                  onCopy={(msg) => pushToast({ type: 'success', title: msg })}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
