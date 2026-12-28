import { cn } from '../../utils/cn';
import type { ResourceType } from '../../types/network';
import { getMethodBadgeClass, getStatusBadgeClass } from '../../utils/styles';

export function MethodBadge({ method, compact = false, className }: { method: string; compact?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded border font-mono font-semibold uppercase tracking-wide shrink-0',
        compact ? 'px-1.5 py-0 text-[10px] leading-4 min-w-[42px]' : 'px-1.5 py-0.5 text-[10px] leading-4 min-w-[48px]',
        getMethodBadgeClass(method),
        className
      )}
    >
      {method.toUpperCase().slice(0, 7)}
    </span>
  );
}

export function StatusBadge({ status, statusText, className }: { status: number; statusText?: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums leading-4 shrink-0',
        getStatusBadgeClass(status),
        className
      )}
    >
      <span>{status === 0 ? 'ERR' : status}</span>
      {statusText && <span className="font-sans font-medium opacity-85 truncate max-w-[140px]">{statusText}</span>}
    </span>
  );
}

export function TypeChip({ type }: { type?: ResourceType }) {
  if (!type || type === 'other') return null;
  const label = type === 'stylesheet' ? 'css' : type === 'document' ? 'doc' : type === 'websocket' ? 'ws' : type;
  return (
    <span className="inline-flex items-center rounded bg-muted/80 px-1.5 py-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground border border-border/60 shrink-0">
      {label}
    </span>
  );
}
