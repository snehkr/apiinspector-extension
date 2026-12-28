import { useMemo, useState } from 'react';
import { Copy, Check, Eye, EyeOff, Search } from 'lucide-react';
import type { KeyValuePair } from '../../types/network';
import { isSensitiveHeader, maskSecret } from '../../utils/redact';
import { copyToClipboard } from '../../utils/download';
import { cn } from '../../utils/cn';

interface KeyValueTableProps {
  items: KeyValuePair[];
  title?: string;
  emptyText?: string;
  detectSensitive?: boolean;
  defaultRevealSensitive?: boolean;
  searchable?: boolean;
  onCopy?: (label: string) => void;
}

export function KeyValueTable({
  items,
  title,
  emptyText = 'No entries',
  detectSensitive = true,
  defaultRevealSensitive = false,
  searchable = false,
  onCopy,
}: KeyValueTableProps) {
  const [query, setQuery] = useState('');
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [revealAll, setRevealAll] = useState(defaultRevealSensitive);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) => item.name.toLowerCase().includes(q) || item.value.toLowerCase().includes(q)
    );
  }, [items, query]);

  const hasSensitive = useMemo(
    () => detectSensitive && items.some((i) => isSensitiveHeader(i.name)),
    [items, detectSensitive]
  );

  const handleCopy = async (text: string, id: string, label: string) => {
    await copyToClipboard(text);
    setCopiedKey(id);
    onCopy?.(label);
    setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1400);
  };

  const toggleRowReveal = (key: string) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      {(title || searchable || hasSensitive) && (
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-2/60 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            {title && <h4 className="text-xs font-semibold text-foreground truncate">{title}</h4>}
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-muted-foreground">
              {filtered.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {searchable && items.length > 4 && (
              <div className="relative">
                <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter..."
                  className="h-6 w-36 rounded border border-border bg-input pl-6 pr-2 text-[11px] focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            )}
            {hasSensitive && (
              <button
                type="button"
                onClick={() => setRevealAll((v) => !v)}
                className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title={revealAll ? 'Mask sensitive values' : 'Reveal sensitive values'}
              >
                {revealAll ? <EyeOff size={11} /> : <Eye size={11} />}
                <span>{revealAll ? 'Mask' : 'Reveal'}</span>
              </button>
            )}
            {items.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    items.map((i) => `${i.name}: ${i.value}`).join('\n'),
                    '__all__',
                    'Copied all entries'
                  )
                }
                className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                {copiedKey === '__all__' ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                <span>Copy all</span>
              </button>
            )}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="px-3 py-5 text-center text-xs text-muted-foreground">{emptyText}</div>
      ) : (
        <div className="divide-y divide-border/60">
          {filtered.map((item, idx) => {
            const rowKey = `${item.name}-${idx}`;
            const sensitive = detectSensitive && isSensitiveHeader(item.name);
            const isMasked = sensitive && !revealAll && !revealed.has(rowKey);
            const displayValue = isMasked ? maskSecret(item.value) : item.value;

            return (
              <div
                key={rowKey}
                className="group grid grid-cols-[minmax(120px,32%)_1fr_auto] items-start gap-2 px-3 py-1.5 text-xs hover:bg-accent/50 transition-colors"
              >
                <div
                  className={cn(
                    'font-mono font-medium break-all leading-relaxed',
                    item.name.startsWith(':') ? 'text-primary' : 'text-muted-foreground'
                  )}
                >
                  {item.name}
                </div>
                <div className="font-mono text-foreground break-all leading-relaxed select-text">
                  {displayValue || <span className="italic text-muted-foreground">(empty)</span>}
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity pt-0.5">
                  {sensitive && !revealAll && (
                    <button
                      type="button"
                      onClick={() => toggleRowReveal(rowKey)}
                      className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                      title={isMasked ? 'Reveal value' : 'Mask value'}
                      aria-label={isMasked ? 'Reveal value' : 'Mask value'}
                    >
                      {isMasked ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy(item.value, rowKey, `Copied ${item.name}`)}
                    className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    title="Copy value"
                    aria-label={`Copy ${item.name}`}
                  >
                    {copiedKey === rowKey ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
