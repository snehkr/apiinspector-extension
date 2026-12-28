import { useMemo, useState } from 'react';
import { X, ArrowLeftRight, Plus, Minus, RefreshCw } from 'lucide-react';
import { useRequestStore } from '../../stores/requestStore';
import { diffJson, diffKeyValues, formatDiffValue } from '../../utils/jsonDiff';
import { formatBytes, formatDuration, getResponseSize, parseUrlParts, tryParseJson } from '../../utils/format';
import { MethodBadge, StatusBadge } from './Badge';
import { cn } from '../../utils/cn';

export function CompareModal() {
  const isOpen = useRequestStore((s) => s.isCompareOpen);
  const [firstId, secondId] = useRequestStore((s) => s.compareRequestIds);
  const requests = useRequestStore((s) => s.requests);
  const setCompareOpen = useRequestStore((s) => s.setCompareOpen);
  const setComparePair = useRequestStore((s) => s.setComparePair);

  const [tab, setTab] = useState<'response' | 'reqHeaders' | 'resHeaders' | 'payload' | 'params'>('response');
  const [onlyChanges, setOnlyChanges] = useState(true);

  const left = useMemo(() => requests.find((r) => r.id === firstId) || null, [requests, firstId]);
  const right = useMemo(() => requests.find((r) => r.id === secondId) || null, [requests, secondId]);

  const jsonDiff = useMemo(() => {
    if (!left || !right) return null;
    const rawA = tab === 'payload' ? left.postData?.text : left.responseBody;
    const rawB = tab === 'payload' ? right.postData?.text : right.responseBody;
    const a = tryParseJson(rawA);
    const b = tryParseJson(rawB);
    if (a.ok && b.ok) {
      return { isJson: true as const, entries: diffJson(a.value, b.value), rawA, rawB };
    }
    return { isJson: false as const, entries: [], rawA: rawA || '', rawB: rawB || '' };
  }, [left, right, tab]);

  const kvDiff = useMemo(() => {
    if (!left || !right) return [];
    if (tab === 'reqHeaders') return diffKeyValues(left.requestHeaders, right.requestHeaders, true);
    if (tab === 'resHeaders') return diffKeyValues(left.responseHeaders, right.responseHeaders, true);
    if (tab === 'params') return diffKeyValues(left.queryString, right.queryString, false);
    return [];
  }, [left, right, tab]);

  if (!isOpen || !left || !right) return null;

  const sizeA = getResponseSize(left);
  const sizeB = getResponseSize(right);
  const timeDelta = right.time - left.time;
  const sizeDelta = sizeB - sizeA;

  const visibleKv = onlyChanges ? kvDiff.filter((e) => e.kind !== 'same') : kvDiff;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="animate-modal-in flex h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-surface-1 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Compare Requests</h2>
            <p className="text-[11px] text-muted-foreground">
              Side-by-side structural JSON diff, header delta, and latency comparison.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setComparePair(right.id, left.id, true)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs hover:bg-accent cursor-pointer"
            >
              <ArrowLeftRight size={12} /> Swap
            </button>
            <button
              type="button"
              onClick={() => setCompareOpen(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              aria-label="Close comparison"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2 items-center border-b border-border bg-background p-3">
          <div className="rounded-lg border border-border bg-card p-2.5 min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="rounded bg-rose-500/15 px-1.5 py-0 text-[10px] font-bold text-rose-500">A</span>
              <MethodBadge method={left.method} compact />
              <StatusBadge status={left.status} />
              <span className="ml-auto font-mono text-[11px] text-muted-foreground tabular-nums">{formatDuration(left.time)} · {formatBytes(sizeA)}</span>
            </div>
            <div className="truncate font-mono text-xs" title={left.url}>{parseUrlParts(left.url).pathWithQuery}</div>
          </div>

          <div className="flex flex-col items-center px-2 text-[10px] font-mono tabular-nums text-muted-foreground">
            <span className={cn(timeDelta > 0 ? 'text-rose-500' : timeDelta < 0 ? 'text-emerald-500' : '')}>
              {timeDelta > 0 ? '+' : ''}{Math.round(timeDelta)} ms
            </span>
            <span className={cn(sizeDelta > 0 ? 'text-amber-500' : sizeDelta < 0 ? 'text-emerald-500' : '')}>
              {sizeDelta > 0 ? '+' : ''}{formatBytes(Math.abs(sizeDelta))}
            </span>
          </div>

          <div className="rounded-lg border border-border bg-card p-2.5 min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="rounded bg-emerald-500/15 px-1.5 py-0 text-[10px] font-bold text-emerald-500">B</span>
              <MethodBadge method={right.method} compact />
              <StatusBadge status={right.status} />
              <span className="ml-auto font-mono text-[11px] text-muted-foreground tabular-nums">{formatDuration(right.time)} · {formatBytes(sizeB)}</span>
            </div>
            <div className="truncate font-mono text-xs" title={right.url}>{parseUrlParts(right.url).pathWithQuery}</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-border bg-surface-2/50 px-3">
          <div className="flex items-center gap-1">
            {[
              { id: 'response', label: 'Response Body' },
              { id: 'payload', label: 'Request Payload' },
              { id: 'resHeaders', label: 'Response Headers' },
              { id: 'reqHeaders', label: 'Request Headers' },
              { id: 'params', label: 'Query Params' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={cn(
                  'border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors',
                  tab === item.id
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          {(tab === 'reqHeaders' || tab === 'resHeaders' || tab === 'params') && (
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer pr-1">
              <input
                type="checkbox"
                checked={onlyChanges}
                onChange={(e) => setOnlyChanges(e.target.checked)}
                className="accent-indigo-500"
              />
              Only differences
            </label>
          )}
        </div>

        {/* Diff Body */}
        <div className="flex-1 overflow-auto p-4">
          {(tab === 'response' || tab === 'payload') && jsonDiff && (
            jsonDiff.isJson ? (
              jsonDiff.entries.length === 0 ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-6 text-center text-xs text-emerald-500 font-medium">
                  Bodies are structurally identical — 0 differences found.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] text-muted-foreground mb-2">
                    Found <strong className="text-foreground">{jsonDiff.entries.length}</strong> structural difference(s)
                  </div>
                  {jsonDiff.entries.map((entry, idx) => (
                    <div
                      key={`${entry.path}-${idx}`}
                      className={cn(
                        'rounded-lg border p-2.5 font-mono text-xs',
                        entry.kind === 'added' && 'border-emerald-500/30 bg-emerald-500/8',
                        entry.kind === 'removed' && 'border-rose-500/30 bg-rose-500/8',
                        (entry.kind === 'changed' || entry.kind === 'type_changed') && 'border-amber-500/30 bg-amber-500/8'
                      )}
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        {entry.kind === 'added' && <Plus size={12} className="text-emerald-500" />}
                        {entry.kind === 'removed' && <Minus size={12} className="text-rose-500" />}
                        {(entry.kind === 'changed' || entry.kind === 'type_changed') && <RefreshCw size={12} className="text-amber-500" />}
                        <span className="font-semibold text-foreground break-all">{entry.path}</span>
                        <span className="ml-auto rounded bg-background/70 px-1.5 py-0 text-[10px] font-sans uppercase tracking-wider text-muted-foreground">
                          {entry.kind.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {entry.kind !== 'added' && (
                          <div className="rounded bg-rose-500/10 px-2 py-1 text-rose-600 dark:text-rose-300 break-all">
                            <span className="opacity-60 mr-1.5">-</span>{formatDiffValue(entry.before)}
                          </div>
                        )}
                        {entry.kind !== 'removed' && (
                          <div className="rounded bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-300 break-all">
                            <span className="opacity-60 mr-1.5">+</span>{formatDiffValue(entry.after)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="border-b border-border bg-surface-2 px-3 py-1.5 text-[11px] font-semibold text-rose-500">Request A</div>
                  <pre className="max-h-[55vh] overflow-auto p-3 font-mono text-xs whitespace-pre-wrap break-all">{jsonDiff.rawA || '(empty)'}</pre>
                </div>
                <div className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="border-b border-border bg-surface-2 px-3 py-1.5 text-[11px] font-semibold text-emerald-500">Request B</div>
                  <pre className="max-h-[55vh] overflow-auto p-3 font-mono text-xs whitespace-pre-wrap break-all">{jsonDiff.rawB || '(empty)'}</pre>
                </div>
              </div>
            )
          )}

          {(tab === 'reqHeaders' || tab === 'resHeaders' || tab === 'params') && (
            visibleKv.length === 0 ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-6 text-center text-xs text-emerald-500 font-medium">
                No differences detected.
              </div>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border bg-card overflow-hidden">
                {visibleKv.map((entry) => (
                  <div
                    key={entry.name}
                    className={cn(
                      'grid grid-cols-[180px_1fr_1fr] gap-2 px-3 py-2 font-mono text-xs items-start',
                      entry.kind === 'added' && 'bg-emerald-500/8',
                      entry.kind === 'removed' && 'bg-rose-500/8',
                      entry.kind === 'changed' && 'bg-amber-500/8'
                    )}
                  >
                    <div className="font-semibold text-foreground break-all">{entry.name}</div>
                    <div className={cn('break-all', entry.kind === 'removed' || entry.kind === 'changed' ? 'text-rose-500' : 'text-muted-foreground')}>
                      {entry.before ?? '—'}
                    </div>
                    <div className={cn('break-all', entry.kind === 'added' || entry.kind === 'changed' ? 'text-emerald-500' : 'text-muted-foreground')}>
                      {entry.after ?? '—'}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
