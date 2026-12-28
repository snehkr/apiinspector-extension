import { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Search,
  X,
  Download,
  RotateCw,
  Trash2,
  Pin,
  Filter,
  ArrowUp,
  ArrowDown,
  Copy,
  Send,
  BookmarkPlus,
  GitCompare,
  ShieldBan,
  Sparkles,
  Upload,
  Regex,
  SlidersHorizontal,
  Repeat,
  Lock,
} from 'lucide-react';
import { useRequestStore } from '../stores/requestStore';
import { useSettingsStore } from '../stores/settingsStore';
import { db } from '../stores/db';
import { getNextNumericRuleId, syncRulesToChrome } from '../interceptors/rulesManager';
import { isGraphQLRequest } from '../analyzers/graphql';
import { extractTokensFromRequest } from '../analyzers/jwt';
import { exportAsHAR } from '../exporters/har';
import { exportAsCurl } from '../exporters/curl';
import { exportAsFetch } from '../exporters/snippets';
import { copyToClipboard, downloadFile } from '../utils/download';
import {
  formatBytes,
  formatDuration,
  getRequestFingerprint,
  getResponseSize,
  parseUrlParts,
} from '../utils/format';
import { createSampleSession } from '../utils/sampleData';
import type { NetworkRequest, ResourceType, SortField, StatusBucket } from '../types/network';
import { getStatusTextClass } from '../utils/styles';
import { MethodBadge } from './components/Badge';
import { cn } from '../utils/cn';

const METHOD_OPTIONS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
const STATUS_BUCKETS: { id: StatusBucket; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: '2XX', label: '2xx' },
  { id: '3XX', label: '3xx' },
  { id: '4XX', label: '4xx' },
  { id: '5XX', label: '5xx' },
  { id: 'ERROR', label: 'Errors' },
  { id: 'PENDING', label: 'Failed (0)' },
];

interface ContextMenuState {
  x: number;
  y: number;
  request: NetworkRequest;
}

export function RequestList({
  filterInputRef,
  onTriggerHarImport,
}: {
  filterInputRef?: React.RefObject<HTMLInputElement | null>;
  onTriggerHarImport?: () => void;
}) {
  const requests = useRequestStore((s) => s.requests);
  const selectedRequestId = useRequestStore((s) => s.selectedRequestId);
  const selectRequest = useRequestStore((s) => s.selectRequest);
  const clearRequests = useRequestStore((s) => s.clearRequests);
  const removeRequest = useRequestStore((s) => s.removeRequest);
  const togglePin = useRequestStore((s) => s.togglePin);
  const filters = useRequestStore((s) => s.filters);
  const setFilters = useRequestStore((s) => s.setFilters);
  const resetFilters = useRequestStore((s) => s.resetFilters);
  const toggleMethodFilter = useRequestStore((s) => s.toggleMethodFilter);
  const sortField = useRequestStore((s) => s.sortField);
  const sortDirection = useRequestStore((s) => s.sortDirection);
  const setSort = useRequestStore((s) => s.setSort);
  const openComposer = useRequestStore((s) => s.openComposer);
  const openSaveModal = useRequestStore((s) => s.openSaveModal);
  const setCompareTarget = useRequestStore((s) => s.setCompareTarget);
  const compareRequestIds = useRequestStore((s) => s.compareRequestIds);
  const addRequestsBulk = useRequestStore((s) => s.addRequestsBulk);
  const pushToast = useRequestStore((s) => s.pushToast);
  const setActiveRulesCount = useRequestStore((s) => s.setActiveRulesCount);

  const settings = useSettingsStore((s) => s.settings);
  const density = settings.density;
  const rowHeight = density === 'compact' ? 28 : 36;

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const parentRef = useRef<HTMLDivElement>(null);

  // Close context menu on outside click / escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Precompute metadata maps for O(1) filtering & indicators
  const meta = useMemo(() => {
    const gqlSet = new Set<string>();
    const jwtSet = new Set<string>();
    const domainSet = new Set<string>();
    const fpCounts = new Map<string, number>();

    let minTs = Infinity;
    let maxEndTs = -Infinity;

    for (const req of requests) {
      if (isGraphQLRequest(req.url, req.postData)) gqlSet.add(req.id);
      if (extractTokensFromRequest(req).length > 0) jwtSet.add(req.id);
      const host = parseUrlParts(req.url).host;
      if (host) domainSet.add(host);
      const fp = getRequestFingerprint(req);
      fpCounts.set(fp, (fpCounts.get(fp) || 0) + 1);
      if (req.timestamp < minTs) minTs = req.timestamp;
      const end = req.timestamp + (req.time || 0);
      if (end > maxEndTs) maxEndTs = end;
    }

    return {
      gqlSet,
      jwtSet,
      domains: Array.from(domainSet).sort(),
      fpCounts,
      minTs: minTs === Infinity ? 0 : minTs,
      timelineSpan: Math.max(100, maxEndTs - minTs),
    };
  }, [requests]);

  const regexError = useMemo(() => {
    if (!filters.useRegex || !filters.text.trim()) return null;
    try {
      new RegExp(filters.text.trim(), 'i');
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Invalid regex';
    }
  }, [filters.useRegex, filters.text]);

  const filteredRequests = useMemo(() => {
    let compiledRegex: RegExp | null = null;
    const textQuery = filters.text.trim();
    if (filters.useRegex && textQuery && !regexError) {
      compiledRegex = new RegExp(textQuery, 'i');
    }
    const lowerQuery = textQuery.toLowerCase();

    const matched = requests.filter((req) => {
      if (textQuery) {
        const hay = `${req.method} ${req.url} ${req.status} ${req.responseMimeType || ''}`;
        const hit = compiledRegex ? compiledRegex.test(hay) : hay.toLowerCase().includes(lowerQuery);
        if (filters.invert ? hit : !hit) return false;
      }

      if (filters.methods.length > 0 && !filters.methods.includes(req.method.toUpperCase())) return false;

      if (filters.statusBucket === '2XX' && (req.status < 200 || req.status >= 300)) return false;
      if (filters.statusBucket === '3XX' && (req.status < 300 || req.status >= 400)) return false;
      if (filters.statusBucket === '4XX' && (req.status < 400 || req.status >= 500)) return false;
      if (filters.statusBucket === '5XX' && req.status < 500) return false;
      if (filters.statusBucket === 'ERROR' && req.status !== 0 && req.status < 400) return false;
      if (filters.statusBucket === 'PENDING' && req.status !== 0) return false;

      if (filters.resourceType !== 'ALL' && (req.resourceType || 'other') !== filters.resourceType) return false;
      if (filters.domain && parseUrlParts(req.url).host !== filters.domain) return false;
      if (filters.onlyGraphQL && !meta.gqlSet.has(req.id)) return false;
      if (filters.onlyJWT && !meta.jwtSet.has(req.id)) return false;
      if (filters.onlySlow && (req.time || 0) < settings.slowThresholdMs) return false;
      if (filters.onlyPinned && !req.pinned) return false;
      if (filters.onlyReplayed && !req.isReplayed) return false;
      if (filters.minTimeMs !== null && (req.time || 0) < filters.minTimeMs) return false;

      return true;
    });

    const dir = sortDirection === 'asc' ? 1 : -1;
    matched.sort((a, b) => {
      // Always float pinned requests on default timestamp view? Keep pure sort for clarity.
      switch (sortField) {
        case 'method':
          return a.method.localeCompare(b.method) * dir;
        case 'url':
          return a.url.localeCompare(b.url) * dir;
        case 'status':
          return (a.status - b.status) * dir;
        case 'time':
          return ((a.time || 0) - (b.time || 0)) * dir;
        case 'size':
          return (getResponseSize(a) - getResponseSize(b)) * dir;
        case 'timestamp':
        default:
          return (a.timestamp - b.timestamp) * dir;
      }
    });

    return matched;
  }, [requests, filters, regexError, meta, settings.slowThresholdMs, sortField, sortDirection]);

  const rowVirtualizer = useVirtualizer({
    count: filteredRequests.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });

  // Re-measure on density change
  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, rowVirtualizer]);

  // Auto-scroll on new requests if enabled
  useEffect(() => {
    if (settings.autoScroll && filteredRequests.length > 0 && sortField === 'timestamp' && sortDirection === 'asc') {
      rowVirtualizer.scrollToIndex(filteredRequests.length - 1, { align: 'end' });
    }
  }, [filteredRequests.length, settings.autoScroll, sortField, sortDirection, rowVirtualizer]);

  // Keyboard navigation when focused inside list or globally via custom event
  const moveSelection = useCallback(
    (delta: number) => {
      if (filteredRequests.length === 0) return;
      const idx = filteredRequests.findIndex((r) => r.id === selectedRequestId);
      const nextIdx = idx === -1 ? 0 : Math.max(0, Math.min(filteredRequests.length - 1, idx + delta));
      selectRequest(filteredRequests[nextIdx].id);
      rowVirtualizer.scrollToIndex(nextIdx, { align: 'auto' });
    },
    [filteredRequests, selectedRequestId, selectRequest, rowVirtualizer]
  );

  useEffect(() => {
    const onMove = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      moveSelection(detail);
    };
    window.addEventListener('apiinspector:nav-request', onMove);
    return () => window.removeEventListener('apiinspector:nav-request', onMove);
  }, [moveSelection]);

  const hasActiveFilters =
    Boolean(filters.text) ||
    filters.methods.length > 0 ||
    filters.statusBucket !== 'ALL' ||
    filters.resourceType !== 'ALL' ||
    Boolean(filters.domain) ||
    filters.onlyGraphQL ||
    filters.onlyJWT ||
    filters.onlySlow ||
    filters.onlyPinned ||
    filters.onlyReplayed;

  const handleReload = () => {
    clearRequests(true);
    if (typeof chrome !== 'undefined' && chrome.devtools?.inspectedWindow) {
      chrome.devtools.inspectedWindow.reload({ ignoreCache: true });
      pushToast({ type: 'info', title: 'Reloading page (cache disabled)…' });
    }
  };

  const handleExportHAR = () => {
    const harData = exportAsHAR(filteredRequests, { redact: settings.redactInHarExport });
    downloadFile(harData, `apiinspector_session_${new Date().toISOString().replace(/[:.]/g, '-')}.har`);
    pushToast({
      type: 'success',
      title: `Exported ${filteredRequests.length} requests`,
      description: settings.redactInHarExport ? 'Secrets redacted in HAR export.' : undefined,
    });
  };

  const handleBlockHost = async (req: NetworkRequest) => {
    const host = parseUrlParts(req.url).host;
    if (!host) return;
    const existing = await db.rules.toArray();
    const rule = {
      id: crypto.randomUUID(),
      numericId: getNextNumericRuleId(existing),
      name: `Block ${host}`,
      enabled: true,
      type: 'block' as const,
      urlFilter: `*${host}*`,
      createdAt: Date.now(),
    };
    await db.rules.put(rule);
    const sync = await syncRulesToChrome([rule, ...existing]);
    setActiveRulesCount(sync.count);
    pushToast({ type: 'success', title: `Blocked domain: ${host}`, description: 'Manage in Rules tab.' });
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />;
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Filter Toolbar */}
      <div className="flex flex-col gap-2 border-b border-border bg-surface-1 px-2.5 py-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={filterInputRef}
              id="request-filter-input"
              name="request-filter"
              aria-label="Filter URL, method, status"
              type="text"
              value={filters.text}
              onChange={(e) => setFilters({ text: e.target.value })}
              placeholder={filters.useRegex ? 'Regex filter… e.g. /v2/(users|orders)' : 'Filter URL, method, status… (/)'}
              className={cn(
                'h-8 w-full rounded-md border bg-input pl-8 pr-16 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary',
                regexError ? 'border-rose-500 ring-1 ring-rose-500/40' : 'border-border'
              )}
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
              {filters.text && (
                <button
                  type="button"
                  onClick={() => setFilters({ text: '' })}
                  className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Clear filter"
                >
                  <X size={11} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setFilters({ useRegex: !filters.useRegex })}
                className={cn(
                  'rounded p-1 text-[10px] cursor-pointer transition-colors',
                  filters.useRegex ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
                title="Toggle Regex mode"
              >
                <Regex size={12} />
              </button>
              <button
                type="button"
                onClick={() => setFilters({ invert: !filters.invert })}
                className={cn(
                  'rounded px-1 py-0.5 font-mono text-[10px] font-bold cursor-pointer transition-colors',
                  filters.invert ? 'bg-amber-500/20 text-amber-500' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
                title="Invert filter (!match)"
              >
                !
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className={cn(
              'inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors cursor-pointer shrink-0',
              showAdvanced || hasActiveFilters
                ? 'border-primary/40 bg-primary/12 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent'
            )}
            title="Toggle advanced filters"
          >
            <SlidersHorizontal size={13} />
          </button>

          <button
            type="button"
            onClick={handleExportHAR}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
            title="Export filtered requests to HAR 1.2"
          >
            <Download size={12} />
            <span className="hidden xl:inline">HAR</span>
          </button>

          <button
            type="button"
            onClick={handleReload}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
            title="Clear unpinned & hard reload inspected page"
          >
            <RotateCw size={12} />
          </button>

          <button
            type="button"
            onClick={() => clearRequests(true)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:border-rose-500/40 hover:bg-rose-500/12 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
            title="Clear unpinned requests"
          >
            <Trash2 size={12} />
          </button>
        </div>

        {/* Quick Status + Smart Chips */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide pb-0.5">
          {STATUS_BUCKETS.map((bucket) => (
            <button
              key={bucket.id}
              type="button"
              onClick={() => setFilters({ statusBucket: bucket.id })}
              className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer shrink-0 border',
                filters.statusBucket === bucket.id
                  ? bucket.id === 'ERROR' || bucket.id === '5XX' || bucket.id === 'PENDING'
                    ? 'bg-rose-500/15 text-rose-500 border-rose-500/35'
                    : bucket.id === '4XX'
                      ? 'bg-amber-500/15 text-amber-500 border-amber-500/35'
                      : 'bg-primary/15 text-primary border-primary/35'
                  : 'bg-transparent text-muted-foreground border-transparent hover:bg-accent hover:text-foreground'
              )}
            >
              {bucket.label}
            </button>
          ))}

          <span className="mx-1 h-3 w-px bg-border shrink-0" />

          {[
            { key: 'onlyGraphQL' as const, label: 'GraphQL', activeClass: 'bg-fuchsia-500/15 text-fuchsia-500 border-fuchsia-500/35' },
            { key: 'onlyJWT' as const, label: 'JWT', activeClass: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/35' },
            { key: 'onlySlow' as const, label: `Slow >${settings.slowThresholdMs}ms`, activeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/35' },
            { key: 'onlyPinned' as const, label: 'Pinned', activeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/35' },
            { key: 'onlyReplayed' as const, label: 'Replayed', activeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35' },
          ].map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => setFilters({ [chip.key]: !filters[chip.key] })}
              className={cn(
                'rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer shrink-0',
                filters[chip.key]
                  ? chip.activeClass
                  : 'border-border/60 bg-background/60 text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
            >
              {chip.label}
            </button>
          ))}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
            >
              <X size={10} /> Reset
            </button>
          )}
        </div>

        {/* Advanced drawer: methods, resource types, domain */}
        {showAdvanced && (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-background/70 p-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Methods</span>
              {METHOD_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMethodFilter(m)}
                  className={cn(
                    'rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold cursor-pointer transition-colors',
                    filters.methods.includes(m)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border bg-surface-1 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={filters.resourceType}
                onChange={(e) => setFilters({ resourceType: e.target.value as 'ALL' | ResourceType })}
                className="h-7 rounded border border-border bg-input px-2 text-[11px] focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option value="ALL">All Resource Types</option>
                <option value="fetch">Fetch / API</option>
                <option value="xhr">XHR</option>
                <option value="document">Document</option>
                <option value="script">Script (JS)</option>
                <option value="stylesheet">Stylesheet (CSS)</option>
                <option value="image">Image</option>
                <option value="font">Font</option>
                <option value="media">Media</option>
                <option value="websocket">WebSocket</option>
                <option value="other">Other</option>
              </select>

              <select
                value={filters.domain}
                onChange={(e) => setFilters({ domain: e.target.value })}
                className="h-7 rounded border border-border bg-input px-2 text-[11px] focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option value="">All Hosts ({meta.domains.length})</option>
                {meta.domains.map((host) => (
                  <option key={host} value={host}>
                    {host}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Column Headers */}
      <div className="flex w-full items-center border-b border-border bg-surface-1/80 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground shrink-0 pr-2 select-none">
        <button
          type="button"
          onClick={() => setSort('method')}
          className="flex w-[64px] shrink-0 items-center gap-1 px-2.5 py-1.5 hover:text-foreground cursor-pointer"
        >
          Method {renderSortIcon('method')}
        </button>
        <button
          type="button"
          onClick={() => setSort('url')}
          className="flex flex-1 min-w-0 items-center gap-1 px-2 py-1.5 hover:text-foreground cursor-pointer"
        >
          Endpoint {renderSortIcon('url')}
        </button>
        <button
          type="button"
          onClick={() => setSort('status')}
          className="flex w-[52px] shrink-0 items-center justify-end gap-0.5 px-1.5 py-1.5 hover:text-foreground cursor-pointer"
        >
          Status {renderSortIcon('status')}
        </button>
        <button
          type="button"
          onClick={() => setSort('size')}
          className="hidden sm:flex w-[62px] shrink-0 items-center justify-end gap-0.5 px-1.5 py-1.5 hover:text-foreground cursor-pointer"
        >
          Size {renderSortIcon('size')}
        </button>
        <button
          type="button"
          onClick={() => setSort('time')}
          className="flex w-[62px] shrink-0 items-center justify-end gap-0.5 px-2 py-1.5 hover:text-foreground cursor-pointer"
        >
          Time {renderSortIcon('time')}
        </button>
        {settings.showWaterfallColumn && (
          <div className="hidden md:flex w-[84px] shrink-0 items-center justify-end px-2 py-1.5">
            Waterfall
          </div>
        )}
      </div>

      {/* Virtualized Rows */}
      <div ref={parentRef} className="relative flex-1 overflow-auto bg-background">
        {requests.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
              <Sparkles size={22} />
            </div>
            <h3 className="text-sm font-semibold text-foreground">Ready to inspect traffic</h3>
            <p className="mt-1 max-w-xs text-xs text-muted-foreground leading-relaxed">
              Navigate or trigger API calls in the inspected tab, import a <code className="font-mono">.har</code> file, or load a rich sample session to explore.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  addRequestsBulk(createSampleSession(), false);
                  pushToast({ type: 'success', title: 'Sample API session loaded', description: 'Explore GraphQL, JWT, errors, diffs & AI audit!' });
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                <Sparkles size={13} />
                Load Sample Session
              </button>
              {onTriggerHarImport && (
                <button
                  type="button"
                  onClick={onTriggerHarImport}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
                >
                  <Upload size={13} />
                  Import HAR
                </button>
              )}
            </div>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
            <Filter size={24} className="mb-2 opacity-30" />
            <p className="text-xs font-medium text-foreground">No requests match your active filters</p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-primary hover:bg-accent cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const req = filteredRequests[virtualRow.index];
              const isSelected = selectedRequestId === req.id;
              const isBaseCompare = compareRequestIds[0] === req.id;
              const isGql = meta.gqlSet.has(req.id);
              const isJwt = meta.jwtSet.has(req.id);
              const dupCount = meta.fpCounts.get(getRequestFingerprint(req)) || 1;
              const parts = parseUrlParts(req.url);
              const size = getResponseSize(req);
              const isSlow = (req.time || 0) >= settings.slowThresholdMs;
              const isError = req.status === 0 || req.status >= 400;

              const leftPct = Math.max(0, Math.min(96, ((req.timestamp - meta.minTs) / meta.timelineSpan) * 100));
              const widthPct = Math.max(2, Math.min(100 - leftPct, ((req.time || 0) / meta.timelineSpan) * 100));

              return (
                <div
                  key={req.id}
                  onClick={() => selectRequest(req.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    selectRequest(req.id);
                    setContextMenu({ x: e.clientX, y: e.clientY, request: req });
                  }}
                  style={{
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={cn(
                    'group absolute left-0 top-0 flex w-full cursor-pointer items-center border-b border-border/40 text-xs transition-colors',
                    isSelected
                      ? 'row-selected text-foreground'
                      : isError
                        ? 'bg-rose-500/[0.03] hover:bg-rose-500/[0.07]'
                        : 'hover:bg-accent/55'
                  )}
                >
                  {/* Method */}
                  <div className="flex w-[64px] shrink-0 items-center px-2">
                    <MethodBadge method={req.method} compact />
                  </div>

                  {/* URL + Indicators */}
                  <div className="flex flex-1 min-w-0 items-center gap-1.5 px-2">
                    {req.pinned && <Pin size={10} className="shrink-0 text-primary fill-primary" />}
                    {isBaseCompare && (
                      <span className="rounded bg-rose-500/20 px-1 py-0 text-[9px] font-bold text-rose-500 shrink-0">A</span>
                    )}
                    <div className="min-w-0 flex-1 truncate font-mono text-[11.5px]" title={req.url}>
                      <span className={cn(isError ? 'text-rose-500 dark:text-rose-400' : 'text-foreground')}>
                        {parts.pathWithQuery}
                      </span>
                      {parts.host && (
                        <span className="ml-1.5 hidden xl:inline text-[10px] text-muted-foreground/70">{parts.host}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isGql && (
                        <span className="rounded bg-fuchsia-500/15 border border-fuchsia-500/30 px-1 py-0 text-[9px] font-semibold text-fuchsia-500">
                          GQL
                        </span>
                      )}
                      {isJwt && (
                        <span title="Contains JWT token" className="text-cyan-500">
                          <Lock size={10} />
                        </span>
                      )}
                      {dupCount > 1 && (
                        <span
                          title={`Duplicate request (×${dupCount})`}
                          className="inline-flex items-center gap-0.5 rounded bg-amber-500/12 px-1 text-[9px] font-mono font-semibold text-amber-500"
                        >
                          <Repeat size={8} />
                          {dupCount}
                        </span>
                      )}
                      {req.isReplayed && (
                        <span className="rounded bg-emerald-500/15 px-1 py-0 text-[9px] font-semibold text-emerald-500">
                          RPL
                        </span>
                      )}
                      {req.fromCache && (
                        <span className="rounded bg-sky-500/12 px-1 py-0 text-[9px] font-medium text-sky-400">
                          cache
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Status */}
                  <div className={cn('w-[52px] shrink-0 px-1.5 text-right font-mono text-[11px] font-semibold tabular-nums', getStatusTextClass(req.status))}>
                    {req.status === 0 ? 'ERR' : req.status}
                  </div>

                  {/* Size */}
                  <div className="hidden sm:block w-[62px] shrink-0 px-1.5 text-right font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    {size > 0 ? formatBytes(size) : '—'}
                  </div>

                  {/* Time */}
                  <div className={cn('w-[62px] shrink-0 px-2 text-right font-mono text-[10.5px] tabular-nums', isSlow ? 'text-amber-500 font-semibold' : 'text-muted-foreground')}>
                    {formatDuration(req.time)}
                  </div>

                  {/* Mini Waterfall */}
                  {settings.showWaterfallColumn && (
                    <div className="hidden md:flex w-[84px] shrink-0 items-center px-2">
                      <div className="relative h-2 w-full rounded-full bg-muted/60 overflow-hidden">
                        <div
                          className={cn(
                            'absolute top-0 bottom-0 rounded-full',
                            isError ? 'bg-rose-500' : isSlow ? 'bg-amber-500' : 'bg-indigo-500/80'
                          )}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right-click Context Menu */}
      {contextMenu && (
        <div
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 210),
            top: Math.min(contextMenu.y, window.innerHeight - 290),
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[80] w-52 rounded-lg border border-border bg-surface-2 p-1 shadow-2xl text-xs"
        >
          <CtxItem
            icon={<Send size={13} />}
            label="Edit & Replay in Composer"
            onClick={() => {
              openComposer(contextMenu.request);
              setContextMenu(null);
            }}
          />
          <CtxItem
            icon={<BookmarkPlus size={13} />}
            label="Save to Collection"
            onClick={() => {
              openSaveModal(contextMenu.request);
              setContextMenu(null);
            }}
          />
          <CtxItem
            icon={<GitCompare size={13} />}
            label={compareRequestIds[0] ? 'Compare with Base (A)' : 'Select for Diff Compare'}
            onClick={() => {
              setCompareTarget(contextMenu.request.id);
              setContextMenu(null);
            }}
          />
          <CtxItem
            icon={<Pin size={13} />}
            label={contextMenu.request.pinned ? 'Unpin Request' : 'Pin Request'}
            onClick={() => {
              togglePin(contextMenu.request.id);
              setContextMenu(null);
            }}
          />
          <div className="my-1 h-px bg-border" />
          <CtxItem
            icon={<Copy size={13} />}
            label="Copy URL"
            onClick={async () => {
              await copyToClipboard(contextMenu.request.url);
              pushToast({ type: 'success', title: 'Copied URL' });
              setContextMenu(null);
            }}
          />
          <CtxItem
            icon={<Copy size={13} />}
            label="Copy as cURL"
            onClick={async () => {
              await copyToClipboard(exportAsCurl(contextMenu.request));
              pushToast({ type: 'success', title: 'Copied cURL command' });
              setContextMenu(null);
            }}
          />
          <CtxItem
            icon={<Copy size={13} />}
            label="Copy as Fetch"
            onClick={async () => {
              await copyToClipboard(exportAsFetch(contextMenu.request));
              pushToast({ type: 'success', title: 'Copied Fetch snippet' });
              setContextMenu(null);
            }}
          />
          <div className="my-1 h-px bg-border" />
          <CtxItem
            icon={<ShieldBan size={13} />}
            label="Block This Domain"
            onClick={() => {
              void handleBlockHost(contextMenu.request);
              setContextMenu(null);
            }}
          />
          <CtxItem
            icon={<Trash2 size={13} />}
            label="Delete Entry"
            danger
            onClick={() => {
              removeRequest(contextMenu.request.id);
              setContextMenu(null);
            }}
          />
        </div>
      )}
    </div>
  );
}

function CtxItem({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors cursor-pointer',
        danger
          ? 'text-rose-500 hover:bg-rose-500/12'
          : 'text-foreground hover:bg-accent'
      )}
    >
      <span className="opacity-75">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
