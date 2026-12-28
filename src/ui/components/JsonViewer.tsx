import { useMemo, useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  Search,
  WrapText,
  Maximize2,
  Minimize2,
  Code2,
  FolderTree,
  Eye,
  X,
} from 'lucide-react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { copyToClipboard } from '../../utils/download';
import { formatBytes, prettyPrintBody, tryParseJson } from '../../utils/format';
import { useSettingsStore } from '../../stores/settingsStore';
import { resolveTheme } from '../../utils/theme';
import { cn } from '../../utils/cn';

interface JsonViewerProps {
  body?: string;
  mimeType?: string;
  encoding?: string;
  emptyText?: string;
  defaultMode?: 'tree' | 'raw' | 'preview';
  onCopy?: (message: string) => void;
}

interface JsonNodeProps {
  name?: string;
  value: unknown;
  path: string;
  depth: number;
  defaultExpandedDepth: number;
  search: string;
  onCopyPath: (path: string) => void;
  onCopyValue: (val: unknown) => void;
}

function matchesSearch(key: string | undefined, value: unknown, q: string): boolean {
  if (!q) return true;
  if (key && key.toLowerCase().includes(q)) return true;
  if (value === null) return 'null'.includes(q);
  if (typeof value !== 'object') return String(value).toLowerCase().includes(q);
  try {
    return JSON.stringify(value).toLowerCase().includes(q);
  } catch {
    return false;
  }
}

function JsonTreeNode({
  name,
  value,
  path,
  depth,
  defaultExpandedDepth,
  search,
  onCopyPath,
  onCopyValue,
}: JsonNodeProps) {
  const isObject = value !== null && typeof value === 'object';
  const isArray = Array.isArray(value);
  const entries = useMemo(() => {
    if (!isObject) return [];
    return isArray
      ? (value as unknown[]).map((v, i) => [String(i), v] as const)
      : Object.entries(value as Record<string, unknown>);
  }, [isObject, isArray, value]);

  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const isExpanded = search ? true : manualExpanded !== null ? manualExpanded : depth < defaultExpandedDepth;

  if (search && !matchesSearch(name, value, search)) {
    return null;
  }

  const renderPrimitive = (v: unknown) => {
    if (v === null) return <span className="text-rose-500 dark:text-rose-400 italic">null</span>;
    if (typeof v === 'boolean') return <span className="text-amber-600 dark:text-amber-400 font-semibold">{String(v)}</span>;
    if (typeof v === 'number') return <span className="text-sky-600 dark:text-sky-400 tabular-nums">{String(v)}</span>;
    if (typeof v === 'string') {
      const isUrl = /^https?:\/\//.test(v);
      return (
        <span className={cn('text-emerald-700 dark:text-emerald-400 break-all', isUrl && 'underline decoration-emerald-500/40')}>
          &quot;{v}&quot;
        </span>
      );
    }
    return <span className="text-muted-foreground">{String(v)}</span>;
  };

  if (!isObject) {
    return (
      <div className="group flex items-start gap-1 rounded px-1.5 py-0.5 font-mono text-xs leading-relaxed hover:bg-accent/50">
        <span className="w-3.5 shrink-0" />
        {name !== undefined && (
          <span className="text-violet-700 dark:text-indigo-300 shrink-0">&quot;{name}&quot;:</span>
        )}
        <span className="min-w-0 flex-1">{renderPrimitive(value)}</span>
        <span className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0 transition-opacity">
          <button
            type="button"
            onClick={() => onCopyPath(path)}
            className="rounded px-1 py-0 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            title={`Copy path: ${path}`}
          >
            path
          </button>
          <button
            type="button"
            onClick={() => onCopyValue(value)}
            className="rounded px-1 py-0 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            title="Copy value"
          >
            val
          </button>
        </span>
      </div>
    );
  }

  const openBracket = isArray ? '[' : '{';
  const closeBracket = isArray ? ']' : '}';
  const countLabel = isArray ? `${entries.length} item${entries.length === 1 ? '' : 's'}` : `${entries.length} key${entries.length === 1 ? '' : 's'}`;

  return (
    <div className="font-mono text-xs">
      <div
        onClick={() => setManualExpanded(!isExpanded)}
        className="group flex items-center gap-1 rounded px-1.5 py-0.5 leading-relaxed cursor-pointer hover:bg-accent/50 select-none"
      >
        <span className="w-3.5 shrink-0 text-muted-foreground">
          {entries.length > 0 ? (isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : null}
        </span>
        {name !== undefined && (
          <span className="text-violet-700 dark:text-indigo-300 shrink-0">&quot;{name}&quot;:</span>
        )}
        <span className="text-muted-foreground">{openBracket}</span>
        {(!isExpanded || entries.length === 0) && (
          <>
            {entries.length > 0 && (
              <span className="mx-1 rounded bg-muted px-1.5 py-0 text-[10px] text-muted-foreground font-sans">
                {countLabel}
              </span>
            )}
            <span className="text-muted-foreground">{closeBracket}</span>
          </>
        )}
        {isExpanded && entries.length > 0 && (
          <span className="ml-1 text-[10px] text-muted-foreground/70 font-sans">{countLabel}</span>
        )}
        <span className="ml-auto opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0 transition-opacity">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCopyPath(path);
            }}
            className="rounded px-1 py-0 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            path
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCopyValue(value);
            }}
            className="rounded px-1 py-0 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            json
          </button>
        </span>
      </div>
      {isExpanded && entries.length > 0 && (
        <div className="ml-4 border-l border-border/70 pl-2">
          {entries.slice(0, 500).map(([k, v]) => {
            const childPath = isArray
              ? `${path}[${k}]`
              : /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)
                ? `${path}.${k}`
                : `${path}["${k}"]`;
            return (
              <JsonTreeNode
                key={childPath}
                name={isArray ? undefined : k}
                value={v}
                path={childPath}
                depth={depth + 1}
                defaultExpandedDepth={defaultExpandedDepth}
                search={search}
                onCopyPath={onCopyPath}
                onCopyValue={onCopyValue}
              />
            );
          })}
          {entries.length > 500 && (
            <div className="px-4 py-1 text-[11px] font-sans italic text-muted-foreground">
              … {entries.length - 500} more items truncated in tree view (use Raw view to see all)
            </div>
          )}
          <div className="px-1.5 py-0.5 text-muted-foreground pl-5">{closeBracket}</div>
        </div>
      )}
    </div>
  );
}

export function JsonViewer({
  body,
  mimeType,
  encoding,
  emptyText = 'No body content',
  defaultMode = 'tree',
  onCopy,
}: JsonViewerProps) {
  const theme = useSettingsStore((s) => s.settings.theme);
  const isLight = resolveTheme(theme) === 'light';

  const parsed = useMemo(() => tryParseJson(body), [body]);
  const pretty = useMemo(() => prettyPrintBody(body, mimeType), [body, mimeType]);
  const isImage = Boolean(mimeType?.toLowerCase().startsWith('image/'));
  const isHtml = Boolean(mimeType?.toLowerCase().includes('text/html'));

  const initialMode: 'tree' | 'raw' | 'preview' =
    isImage ? 'preview' : parsed.ok ? defaultMode === 'preview' ? 'tree' : defaultMode : isHtml ? 'preview' : 'raw';

  const [mode, setMode] = useState<'tree' | 'raw' | 'preview'>(initialMode);
  const [search, setSearch] = useState('');
  const [wrap, setWrap] = useState(true);
  const [expandDepth, setExpandDepth] = useState(3);
  const [treeKey, setTreeKey] = useState(0);
  const [copied, setCopied] = useState(false);

  const normalizedSearch = search.trim().toLowerCase();
  const matchCount = useMemo(() => {
    if (!body || !normalizedSearch) return 0;
    const hay = pretty.formatted.toLowerCase();
    let count = 0;
    let idx = 0;
    while ((idx = hay.indexOf(normalizedSearch, idx)) !== -1 && count < 999) {
      count += 1;
      idx += normalizedSearch.length;
    }
    return count;
  }, [body, normalizedSearch, pretty.formatted]);

  if (!body) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
        {emptyText}
      </div>
    );
  }

  const bodySize = new Blob([body]).size;
  const lineCount = pretty.formatted.split('\n').length;
  const rawTooHuge = pretty.formatted.length > 180_000;

  const handleCopyAll = async () => {
    await copyToClipboard(pretty.formatted || body);
    setCopied(true);
    onCopy?.('Copied body');
    setTimeout(() => setCopied(false), 1400);
  };

  const handleCopyPath = async (path: string) => {
    await copyToClipboard(path);
    onCopy?.(`Copied path: ${path}`);
  };

  const handleCopyValue = async (val: unknown) => {
    const str = typeof val === 'string' ? val : JSON.stringify(val, null, 2);
    await copyToClipboard(str);
    onCopy?.('Copied value');
  };

  const imageSrc = isImage
    ? encoding === 'base64'
      ? `data:${mimeType};base64,${body}`
      : body.startsWith('data:')
        ? body
        : undefined
    : undefined;

  return (
    <div className="flex flex-col rounded-lg border border-border bg-card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2/70 px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          {parsed.ok && (
            <button
              type="button"
              onClick={() => setMode('tree')}
              className={cn(
                'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer',
                mode === 'tree'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <FolderTree size={12} />
              Tree
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('raw')}
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer',
              mode === 'raw'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            <Code2 size={12} />
            {parsed.ok ? 'Pretty' : 'Raw'}
          </button>
          {(isImage || isHtml) && (
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={cn(
                'inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors cursor-pointer',
                mode === 'preview'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <Eye size={12} />
              Preview
            </button>
          )}

          <span className="ml-2 hidden sm:inline font-mono text-[10px] text-muted-foreground tabular-nums">
            {formatBytes(bodySize)} · {lineCount} ln{mimeType ? ` · ${mimeType.split(';')[0]}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {mode !== 'preview' && (
            <div className="relative">
              <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="h-6 w-36 rounded border border-border bg-input pl-6 pr-12 text-[11px] focus:outline-none focus:ring-1 focus:ring-primary"
              />
              {normalizedSearch && (
                <span className="absolute right-5 top-1/2 -translate-y-1/2 font-mono text-[9px] text-muted-foreground tabular-nums">
                  {matchCount >= 999 ? '999+' : matchCount}
                </span>
              )}
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Clear search"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          )}

          {mode === 'tree' && parsed.ok && (
            <>
              <button
                type="button"
                onClick={() => {
                  setExpandDepth(10);
                  setTreeKey((k) => k + 1);
                }}
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                title="Expand all"
                aria-label="Expand all"
              >
                <Maximize2 size={11} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpandDepth(1);
                  setTreeKey((k) => k + 1);
                }}
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                title="Collapse all"
                aria-label="Collapse all"
              >
                <Minimize2 size={11} />
              </button>
            </>
          )}

          {mode === 'raw' && (
            <button
              type="button"
              onClick={() => setWrap((w) => !w)}
              className={cn(
                'inline-flex h-6 w-6 items-center justify-center rounded border border-border cursor-pointer',
                wrap ? 'bg-primary/15 text-primary border-primary/30' : 'bg-background text-muted-foreground hover:text-foreground'
              )}
              title="Toggle word wrap"
              aria-label="Toggle word wrap"
            >
              <WrapText size={11} />
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
            <span>Copy</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="syntax-clean max-h-[65vh] overflow-auto bg-background/60">
        {mode === 'tree' && parsed.ok && (
          <div className="p-2.5" key={treeKey}>
            <JsonTreeNode
              value={parsed.value}
              path="$"
              depth={0}
              defaultExpandedDepth={expandDepth}
              search={normalizedSearch}
              onCopyPath={handleCopyPath}
              onCopyValue={handleCopyValue}
            />
          </div>
        )}

        {mode === 'raw' && (
          rawTooHuge ? (
            <pre
              className={cn(
                'p-3 font-mono text-xs leading-relaxed text-foreground select-text',
                wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
              )}
            >
              {pretty.formatted}
            </pre>
          ) : (
            <SyntaxHighlighter
              language={pretty.language}
              style={isLight ? oneLight : oneDark}
              wrapLines={wrap}
              wrapLongLines={wrap}
              showLineNumbers={lineCount > 1}
              codeTagProps={{ style: { background: 'transparent', textShadow: 'none' } }}
              customStyle={{
                margin: 0,
                padding: '12px',
                fontSize: '12px',
                lineHeight: '1.55',
                background: 'transparent',
              }}
              lineNumberStyle={{
                minWidth: '2.5em',
                paddingRight: '1em',
                opacity: 0.4,
                userSelect: 'none',
              }}
            >
              {pretty.formatted}
            </SyntaxHighlighter>
          )
        )}

        {mode === 'preview' && isImage && (
          <div className="flex flex-col items-center justify-center p-6 gap-2">
            {imageSrc ? (
              <img src={imageSrc} alt="Response preview" className="max-h-96 max-w-full rounded border border-border object-contain bg-[repeating-conic-gradient(rgba(128,128,128,0.12)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]" />
            ) : mimeType?.includes('svg') ? (
              <div className="p-4 text-xs text-muted-foreground">SVG source available in Raw view.</div>
            ) : (
              <div className="p-4 text-xs text-muted-foreground">Binary image preview unavailable.</div>
            )}
          </div>
        )}

        {mode === 'preview' && isHtml && !isImage && (
          <iframe
            title="HTML response preview"
            sandbox=""
            srcDoc={body}
            className="h-96 w-full bg-white border-0"
          />
        )}
      </div>
    </div>
  );
}
