import type { NetworkRequest } from '../../types/network';
import { formatDuration } from '../../utils/format';

interface PhaseSpec {
  key: string;
  label: string;
  color: string;
  description: string;
}

const PHASES: PhaseSpec[] = [
  { key: 'blocked_queueing', label: 'Queueing', color: 'bg-slate-400', description: 'Waiting in browser request queue' },
  { key: 'blocked', label: 'Stalled / Blocked', color: 'bg-slate-500', description: 'Proxy negotiation or socket pool wait' },
  { key: 'dns', label: 'DNS Lookup', color: 'bg-cyan-500', description: 'Resolving hostname to IP address' },
  { key: 'connect', label: 'Initial Connection', color: 'bg-amber-500', description: 'TCP handshake time (includes TLS)' },
  { key: 'ssl', label: 'TLS / SSL', color: 'bg-violet-500', description: 'TLS handshake subset of connection' },
  { key: 'send', label: 'Request Sent', color: 'bg-sky-500', description: 'Uploading HTTP request headers and body' },
  { key: 'wait', label: 'Waiting (TTFB)', color: 'bg-emerald-500', description: 'Time waiting for first response byte' },
  { key: 'receive', label: 'Content Download', color: 'bg-indigo-500', description: 'Reading response payload bytes' },
];

export function TimingWaterfall({ request, slowThresholdMs = 500 }: { request: NetworkRequest; slowThresholdMs?: number }) {
  const timings = request.timings || {};
  const visiblePhases = PHASES.map((phase) => ({
    ...phase,
    value: typeof timings[phase.key] === 'number' && (timings[phase.key] as number) > 0 ? (timings[phase.key] as number) : 0,
  })).filter((p) => p.value > 0);

  if (visiblePhases.length === 0 && !request.time) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
        No detailed timing information available for this request.
      </div>
    );
  }

  // Compute cumulative timeline offsets purely (SSL runs inside connect in HAR 1.2)
  const { bars, totalCursor } = visiblePhases.reduce<{
    bars: (PhaseSpec & { value: number; start: number })[];
    totalCursor: number;
  }>(
    (acc, phase) => {
      if (phase.key === 'ssl') {
        const connectVal = typeof timings.connect === 'number' && timings.connect > 0 ? timings.connect : 0;
        const start = Math.max(0, acc.totalCursor - phase.value);
        const nextCursor = connectVal === 0 ? acc.totalCursor + phase.value : acc.totalCursor;
        return { bars: [...acc.bars, { ...phase, start }], totalCursor: nextCursor };
      }
      return {
        bars: [...acc.bars, { ...phase, start: acc.totalCursor }],
        totalCursor: acc.totalCursor + phase.value,
      };
    },
    { bars: [], totalCursor: 0 }
  );

  const totalScale = Math.max(totalCursor, request.time || 1, 1);
  const ttfb = typeof timings.wait === 'number' && timings.wait > 0 ? timings.wait : 0;
  const health =
    request.time < slowThresholdMs * 0.4
      ? { label: 'Fast', cls: 'text-emerald-500 bg-emerald-500/12 border-emerald-500/25' }
      : request.time < slowThresholdMs
        ? { label: 'Moderate', cls: 'text-amber-500 bg-amber-500/12 border-amber-500/25' }
        : { label: 'Slow', cls: 'text-rose-500 bg-rose-500/12 border-rose-500/25' };

  return (
    <div className="space-y-4">
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[11px] text-muted-foreground">Total Time</div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-base font-bold font-mono tabular-nums">{formatDuration(request.time)}</span>
            <span className={`rounded border px-1.5 py-0 text-[10px] font-semibold ${health.cls}`}>{health.label}</span>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[11px] text-muted-foreground">TTFB (Server Wait)</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-500">
            {ttfb > 0 ? formatDuration(ttfb) : '—'}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[11px] text-muted-foreground">DNS + Connect</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums">
            {formatDuration(
              Math.max(0, timings.dns || 0) + Math.max(0, timings.connect || 0)
            )}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="text-[11px] text-muted-foreground">Download</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-indigo-400">
            {timings.receive && timings.receive > 0 ? formatDuration(timings.receive) : '—'}
          </div>
        </div>
      </div>

      {/* Visual Gantt Waterfall */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-surface-2/60 px-3 py-2">
          <h4 className="text-xs font-semibold">Connection & Request Waterfall</h4>
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Scale: 0 — {formatDuration(totalScale)}
          </span>
        </div>

        <div className="p-3 space-y-2.5">
          {bars.map((phase) => {
            const leftPct = Math.min(99, (phase.start / totalScale) * 100);
            const widthPct = Math.max(1.2, Math.min(100 - leftPct, (phase.value / totalScale) * 100));
            return (
              <div key={phase.key} className="grid grid-cols-[140px_1fr_76px] items-center gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-foreground truncate" title={phase.description}>
                    {phase.label}
                  </div>
                </div>
                <div className="relative h-5 rounded bg-muted/60 overflow-hidden">
                  <div
                    className={`absolute top-1 bottom-1 rounded-sm ${phase.color} transition-all`}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    title={`${phase.label}: ${formatDuration(phase.value)} — ${phase.description}`}
                  />
                </div>
                <div className="text-right font-mono tabular-nums text-muted-foreground">
                  {formatDuration(phase.value)}
                </div>
              </div>
            );
          })}

          {bars.length === 0 && (
            <div className="grid grid-cols-[140px_1fr_76px] items-center gap-3 text-xs">
              <div className="font-medium text-foreground">Total Request</div>
              <div className="relative h-5 rounded bg-muted/60 overflow-hidden">
                <div className="absolute inset-y-1 left-0 right-0 rounded-sm bg-primary" />
              </div>
              <div className="text-right font-mono tabular-nums text-muted-foreground">
                {formatDuration(request.time)}
              </div>
            </div>
          )}

          {/* Legend */}
          <div className="mt-3 flex flex-wrap gap-3 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
            {bars.map((phase) => (
              <span key={phase.key} className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-sm ${phase.color}`} />
                <span>{phase.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
