import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  HardDrive,
  Repeat,
  ShieldAlert,
  Gauge,
} from 'lucide-react';
import { useRequestStore } from '../../stores/requestStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  formatBytes,
  formatDuration,
  getRequestFingerprint,
  getResponseSize,
  parseUrlParts,
  percentile,
} from '../../utils/format';
import { runRequestAudit } from '../../utils/securityAudit';
import { MethodBadge, StatusBadge } from './Badge';
import { cn } from '../../utils/cn';

export function AnalyticsView() {
  const requests = useRequestStore((s) => s.requests);
  const selectRequest = useRequestStore((s) => s.selectRequest);
  const setActiveView = useRequestStore((s) => s.setActiveView);
  const slowThresholdMs = useSettingsStore((s) => s.settings.slowThresholdMs);

  const stats = useMemo(() => {
    const times = requests.map((r) => r.time || 0);
    const totalBytes = requests.reduce((sum, r) => sum + getResponseSize(r), 0);
    const errorCount = requests.filter((r) => r.status === 0 || r.status >= 400).length;
    const avgTime = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
    const p95 = percentile(times, 95);

    const byMethod = new Map<string, number>();
    const byStatus = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, err: 0 };
    const byDomain = new Map<string, { count: number; errors: number; totalTime: number; bytes: number }>();
    const fingerprints = new Map<string, { count: number; sample: (typeof requests)[number] }>();

    let criticalFindings = 0;
    let warningFindings = 0;

    for (const r of requests) {
      const m = r.method.toUpperCase();
      byMethod.set(m, (byMethod.get(m) || 0) + 1);

      if (r.status === 0) byStatus.err += 1;
      else if (r.status >= 200 && r.status < 300) byStatus['2xx'] += 1;
      else if (r.status >= 300 && r.status < 400) byStatus['3xx'] += 1;
      else if (r.status >= 400 && r.status < 500) byStatus['4xx'] += 1;
      else if (r.status >= 500) byStatus['5xx'] += 1;

      const host = parseUrlParts(r.url).host || 'unknown';
      const entry = byDomain.get(host) || { count: 0, errors: 0, totalTime: 0, bytes: 0 };
      entry.count += 1;
      if (r.status === 0 || r.status >= 400) entry.errors += 1;
      entry.totalTime += r.time || 0;
      entry.bytes += getResponseSize(r);
      byDomain.set(host, entry);

      const fp = getRequestFingerprint(r);
      const dup = fingerprints.get(fp) || { count: 0, sample: r };
      dup.count += 1;
      fingerprints.set(fp, dup);

      const issues = runRequestAudit(r, slowThresholdMs);
      for (const issue of issues) {
        if (issue.severity === 'critical') criticalFindings += 1;
        if (issue.severity === 'warning') warningFindings += 1;
      }
    }

    const slowest = [...requests].sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, 6);
    const duplicates = Array.from(fingerprints.values())
      .filter((d) => d.count > 1)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    const domains = Array.from(byDomain.entries())
      .map(([host, v]) => ({ host, ...v, avgTime: v.totalTime / v.count }))
      .sort((a, b) => b.count - a.count);

    return {
      total: requests.length,
      errorCount,
      errorRate: requests.length ? (errorCount / requests.length) * 100 : 0,
      avgTime,
      p95,
      totalBytes,
      byMethod: Array.from(byMethod.entries()).sort((a, b) => b[1] - a[1]),
      byStatus,
      domains,
      slowest,
      duplicates,
      criticalFindings,
      warningFindings,
    };
  }, [requests, slowThresholdMs]);

  const jumpToRequest = (id: string) => {
    selectRequest(id);
    setActiveView('traffic');
  };

  if (requests.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
        <Gauge size={32} className="mb-2 opacity-25" />
        <h3 className="text-sm font-medium text-foreground">No traffic data yet</h3>
        <p className="mt-1 text-xs max-w-sm">
          Capture live network requests, import a HAR file, or load the sample session to inspect traffic analytics.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-auto bg-background p-4 gap-4">
      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard icon={<Activity size={14} />} label="Total Requests" value={String(stats.total)} accent="text-primary" />
        <KpiCard
          icon={<AlertTriangle size={14} />}
          label="Error Rate"
          value={`${stats.errorRate.toFixed(1)}%`}
          sub={`${stats.errorCount} failed`}
          accent={stats.errorRate > 0 ? 'text-rose-500' : 'text-emerald-500'}
        />
        <KpiCard icon={<Clock size={14} />} label="Avg Latency" value={formatDuration(stats.avgTime)} accent="text-sky-400" />
        <KpiCard
          icon={<Gauge size={14} />}
          label="P95 Latency"
          value={formatDuration(stats.p95)}
          accent={stats.p95 > slowThresholdMs ? 'text-amber-500' : 'text-emerald-500'}
        />
        <KpiCard icon={<HardDrive size={14} />} label="Payload Size" value={formatBytes(stats.totalBytes)} accent="text-violet-400" />
        <KpiCard
          icon={<ShieldAlert size={14} />}
          label="Audit Findings"
          value={String(stats.criticalFindings + stats.warningFindings)}
          sub={`${stats.criticalFindings} critical · ${stats.warningFindings} warn`}
          accent={stats.criticalFindings > 0 ? 'text-rose-500' : 'text-amber-500'}
        />
      </div>

      {/* Distribution Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status Distribution</h3>
          <div className="space-y-2.5">
            {[
              { label: '2xx Success', count: stats.byStatus['2xx'], color: 'bg-emerald-500' },
              { label: '3xx Redirect / Cache', count: stats.byStatus['3xx'], color: 'bg-sky-500' },
              { label: '4xx Client Error', count: stats.byStatus['4xx'], color: 'bg-amber-500' },
              { label: '5xx Server Error', count: stats.byStatus['5xx'], color: 'bg-rose-500' },
              { label: 'Failed / Aborted (0)', count: stats.byStatus.err, color: 'bg-rose-700' },
            ].map((row) => {
              const pct = stats.total ? (row.count / stats.total) * 100 : 0;
              return (
                <div key={row.label} className="grid grid-cols-[140px_1fr_72px] items-center gap-3 text-xs">
                  <span className="text-foreground/90">{row.label}</span>
                  <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                    <div className={cn('h-full rounded-full transition-all', row.color)} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                    {row.count} ({Math.round(pct)}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">HTTP Methods</h3>
          <div className="space-y-2.5">
            {stats.byMethod.map(([method, count]) => {
              const pct = stats.total ? (count / stats.total) * 100 : 0;
              const barColor =
                method === 'GET' ? 'bg-emerald-500'
                  : method === 'POST' ? 'bg-sky-500'
                    : method === 'PUT' ? 'bg-amber-500'
                      : method === 'PATCH' ? 'bg-violet-500'
                        : method === 'DELETE' ? 'bg-rose-500'
                          : 'bg-slate-500';
              return (
                <div key={method} className="grid grid-cols-[80px_1fr_72px] items-center gap-3 text-xs">
                  <MethodBadge method={method} compact />
                  <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                    <div className={cn('h-full rounded-full transition-all', barColor)} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                    {count} ({Math.round(pct)}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Slowest + Duplicates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="border-b border-border bg-surface-2/60 px-4 py-2.5 text-xs font-semibold">
            Slowest Endpoints
          </div>
          <div className="divide-y divide-border/60">
            {stats.slowest.map((req) => (
              <button
                key={req.id}
                type="button"
                onClick={() => jumpToRequest(req.id)}
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs hover:bg-accent/50 transition-colors cursor-pointer"
              >
                <MethodBadge method={req.method} compact />
                <span className="flex-1 min-w-0 truncate font-mono text-[11px]">{parseUrlParts(req.url).pathWithQuery}</span>
                <StatusBadge status={req.status} />
                <span className={cn('w-16 text-right font-mono text-[11px] font-semibold tabular-nums', req.time >= slowThresholdMs ? 'text-rose-500' : 'text-muted-foreground')}>
                  {formatDuration(req.time)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center gap-1.5 border-b border-border bg-surface-2/60 px-4 py-2.5 text-xs font-semibold">
            <Repeat size={13} className="text-amber-500" />
            Duplicate Requests (Possible N+1)
          </div>
          {stats.duplicates.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">No duplicate requests detected.</div>
          ) : (
            <div className="divide-y divide-border/60">
              {stats.duplicates.map((dup) => (
                <button
                  key={dup.sample.id}
                  type="button"
                  onClick={() => jumpToRequest(dup.sample.id)}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs hover:bg-accent/50 transition-colors cursor-pointer"
                >
                  <MethodBadge method={dup.sample.method} compact />
                  <span className="flex-1 min-w-0 truncate font-mono text-[11px]">{parseUrlParts(dup.sample.url).pathWithQuery}</span>
                  <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0 text-[10px] font-mono font-bold text-amber-500">
                    ×{dup.count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Domains table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border bg-surface-2/60 px-4 py-2.5 text-xs font-semibold">
          Breakdown by Host / Domain
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-surface-1 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Domain</th>
                <th className="px-4 py-2 font-medium text-right">Requests</th>
                <th className="px-4 py-2 font-medium text-right">Errors</th>
                <th className="px-4 py-2 font-medium text-right">Avg Time</th>
                <th className="px-4 py-2 font-medium text-right">Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono">
              {stats.domains.map((d) => (
                <tr key={d.host} className="hover:bg-accent/40 transition-colors">
                  <td className="px-4 py-2 font-medium text-foreground">{d.host}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{d.count}</td>
                  <td className={cn('px-4 py-2 text-right tabular-nums', d.errors > 0 ? 'text-rose-500 font-semibold' : 'text-muted-foreground')}>
                    {d.errors}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatDuration(d.avgTime)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatBytes(d.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3.5">
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{label}</span>
        <span className={accent}>{icon}</span>
      </div>
      <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-foreground">{value}</div>
      {sub && <div className="mt-0.5 text-[10px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
