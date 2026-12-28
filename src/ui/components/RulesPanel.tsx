import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2, ShieldBan, ArrowRightLeft, Sparkles, Info } from 'lucide-react';
import type { HeaderOperation, RequestRule, RuleType } from '../../types/network';
import { db } from '../../stores/db';
import { useRequestStore } from '../../stores/requestStore';
import { getNextNumericRuleId, syncRulesToChrome } from '../../interceptors/rulesManager';
import { cn } from '../../utils/cn';

const RULE_PRESETS: { label: string; rule: Omit<RequestRule, 'id' | 'numericId' | 'createdAt' | 'enabled'> }[] = [
  {
    label: 'Block Analytics / Telemetry',
    rule: {
      name: 'Block Google Analytics',
      type: 'block',
      urlFilter: '*google-analytics.com*',
    },
  },
  {
    label: 'Inject Custom Debug Header',
    rule: {
      name: 'Add X-Debug-Mode header',
      type: 'modify_request_header',
      urlFilter: '*localhost*',
      headerOperation: 'set',
      headerName: 'X-Debug-Mode',
      headerValue: 'true',
    },
  },
  {
    label: 'Permissive CORS (Dev Only)',
    rule: {
      name: 'Allow CORS wildcard response',
      type: 'modify_response_header',
      urlFilter: '*api*',
      headerOperation: 'set',
      headerName: 'Access-Control-Allow-Origin',
      headerValue: '*',
    },
  },
];

function buildRuleRecord(
  base: Omit<RequestRule, 'id' | 'numericId' | 'createdAt' | 'enabled'>,
  existing: RequestRule[]
): RequestRule {
  return {
    ...base,
    id: crypto.randomUUID(),
    numericId: getNextNumericRuleId(existing),
    enabled: true,
    createdAt: Date.now(),
  };
}

export function RulesPanel() {
  const pushToast = useRequestStore((s) => s.pushToast);
  const setActiveRulesCount = useRequestStore((s) => s.setActiveRulesCount);

  const rawRules = useLiveQuery(() => db.rules.orderBy('createdAt').reverse().toArray(), []);
  const rules = useMemo(() => rawRules ?? [], [rawRules]);
  const [name, setName] = useState('');
  const [type, setType] = useState<RuleType>('block');
  const [urlFilter, setUrlFilter] = useState('');
  const [headerOp, setHeaderOp] = useState<HeaderOperation>('set');
  const [headerName, setHeaderName] = useState('');
  const [headerValue, setHeaderValue] = useState('');

  const isExtension = typeof chrome !== 'undefined' && Boolean(chrome.declarativeNetRequest?.updateDynamicRules);

  useEffect(() => {
    setActiveRulesCount(rules.filter((r) => r.enabled).length);
  }, [rules, setActiveRulesCount]);

  const persistAndSync = async (updatedList: RequestRule[]) => {
    const res = await syncRulesToChrome(updatedList);
    setActiveRulesCount(res.count);
    if (res.error) {
      pushToast({ type: 'error', title: 'Chrome rule sync warning', description: res.error });
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlFilter.trim()) {
      pushToast({ type: 'warning', title: 'URL filter pattern is required' });
      return;
    }
    if (type !== 'block' && !headerName.trim()) {
      pushToast({ type: 'warning', title: 'Header name is required' });
      return;
    }

    const newRule: RequestRule = {
      id: crypto.randomUUID(),
      numericId: getNextNumericRuleId(rules),
      name: name.trim() || `${type === 'block' ? 'Block' : 'Override'} ${urlFilter.trim()}`,
      enabled: true,
      type,
      urlFilter: urlFilter.trim(),
      headerOperation: type === 'block' ? undefined : headerOp,
      headerName: type === 'block' ? undefined : headerName.trim(),
      headerValue: type === 'block' || headerOp === 'remove' ? undefined : headerValue,
      createdAt: Date.now(),
    };

    await db.rules.put(newRule);
    await persistAndSync([newRule, ...rules]);

    setName('');
    setUrlFilter('');
    setHeaderName('');
    setHeaderValue('');
    pushToast({ type: 'success', title: 'Rule created & activated' });
  };

  const handleToggle = async (rule: RequestRule) => {
    const updated = { ...rule, enabled: !rule.enabled };
    await db.rules.put(updated);
    await persistAndSync(rules.map((r) => (r.id === rule.id ? updated : r)));
  };

  const handleDelete = async (rule: RequestRule) => {
    await db.rules.delete(rule.id);
    await persistAndSync(rules.filter((r) => r.id !== rule.id));
    pushToast({ type: 'info', title: `Deleted rule "${rule.name}"` });
  };

  const handleApplyPreset = async (preset: (typeof RULE_PRESETS)[number]) => {
    const newRule = buildRuleRecord(preset.rule, rules);
    await db.rules.put(newRule);
    await persistAndSync([newRule, ...rules]);
    pushToast({ type: 'success', title: `Added preset: ${preset.label}` });
  };

  return (
    <div className="flex h-full flex-col overflow-auto bg-background p-4 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Network Rules & Header Overrides</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Powered by Chrome MV3 <code className="font-mono">declarativeNetRequest</code> — block URLs or modify request/response headers in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {RULE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => void handleApplyPreset(p)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 cursor-pointer transition-colors"
            >
              <Sparkles size={11} className="text-primary" />
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!isExtension && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-400">
          <Info size={14} className="shrink-0" />
          <span>Running in standalone preview — rules are stored locally and activate automatically when loaded as a Chrome Extension.</span>
        </div>
      )}

      {/* Create Rule Form */}
      <form onSubmit={handleAddRule} className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Rule Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Block tracking scripts"
              className="h-8 w-full rounded-md border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Action Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as RuleType)}
              className="h-8 w-full rounded-md border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="block">Block Request URL</option>
              <option value="modify_request_header">Modify Request Header</option>
              <option value="modify_response_header">Modify Response Header</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">URL Filter Pattern</label>
            <input
              type="text"
              value={urlFilter}
              onChange={(e) => setUrlFilter(e.target.value)}
              placeholder="*api.example.com/v1/*"
              className="h-8 w-full rounded-md border border-border bg-input px-2.5 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              required
            />
          </div>
        </div>

        {type !== 'block' && (
          <div className="grid grid-cols-1 md:grid-cols-[140px_1fr_1fr] gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Operation</label>
              <select
                value={headerOp}
                onChange={(e) => setHeaderOp(e.target.value as HeaderOperation)}
                className="h-8 w-full rounded-md border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="set">Set / Override</option>
                <option value="append">Append</option>
                <option value="remove">Remove</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Header Name</label>
              <input
                type="text"
                value={headerName}
                onChange={(e) => setHeaderName(e.target.value)}
                placeholder="Authorization or X-Env"
                className="h-8 w-full rounded-md border border-border bg-input px-2.5 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                required
              />
            </div>
            {headerOp !== 'remove' && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Header Value</label>
                <input
                  type="text"
                  value={headerValue}
                  onChange={(e) => setHeaderValue(e.target.value)}
                  placeholder="Header value"
                  className="h-8 w-full rounded-md border border-border bg-input px-2.5 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <Plus size={13} /> Add & Enable Rule
          </button>
        </div>
      </form>

      {/* Active Rules List */}
      <div className="space-y-2">
        {rules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
            No rules configured yet. Use a quick preset above or create a custom URL block / header override rule.
          </div>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 transition-colors',
                rule.enabled ? 'border-border' : 'border-border/50 opacity-60'
              )}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => void handleToggle(rule)}
                  className={cn(
                    'mt-0.5 relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer',
                    rule.enabled ? 'bg-primary' : 'bg-muted'
                  )}
                  aria-label={rule.enabled ? 'Disable rule' : 'Enable rule'}
                >
                  <span
                    className={cn(
                      'inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform',
                      rule.enabled ? 'translate-x-4.5' : 'translate-x-1'
                    )}
                  />
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {rule.type === 'block' ? (
                      <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/12 px-1.5 py-0 text-[10px] font-semibold uppercase text-rose-500">
                        <ShieldBan size={10} /> Block
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded border border-indigo-500/30 bg-indigo-500/12 px-1.5 py-0 text-[10px] font-semibold uppercase text-indigo-400">
                        <ArrowRightLeft size={10} /> {rule.type === 'modify_request_header' ? 'Req Header' : 'Res Header'}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-foreground">{rule.name}</span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-muted-foreground break-all">
                    <span>Pattern: {rule.urlFilter}</span>
                    {rule.headerName && (
                      <span className="ml-3 text-foreground/80">
                        {rule.headerOperation?.toUpperCase()} {rule.headerName}
                        {rule.headerOperation !== 'remove' ? `: ${rule.headerValue ?? ''}` : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleDelete(rule)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                title="Delete rule"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
