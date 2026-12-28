import type { RequestRule } from '../types/network';
import { db } from '../stores/db';

const ALL_RESOURCE_TYPES = [
  'main_frame',
  'sub_frame',
  'stylesheet',
  'script',
  'image',
  'font',
  'object',
  'xmlhttprequest',
  'ping',
  'csp_report',
  'media',
  'websocket',
  'other',
] as chrome.declarativeNetRequest.ResourceType[];

function toChromeRule(rule: RequestRule): chrome.declarativeNetRequest.Rule | null {
  if (!rule.enabled || !rule.urlFilter.trim()) return null;

  const resourceTypes = (
    rule.resourceTypes && rule.resourceTypes.length > 0 ? rule.resourceTypes : ALL_RESOURCE_TYPES
  ) as chrome.declarativeNetRequest.ResourceType[];

  if (rule.type === 'block') {
    return {
      id: rule.numericId,
      priority: 1,
      action: { type: 'block' },
      condition: {
        urlFilter: rule.urlFilter.trim(),
        resourceTypes,
      },
    };
  }

  if (rule.type === 'modify_request_header' && rule.headerName?.trim()) {
    const operation = rule.headerOperation || 'set';
    const headerInfo: chrome.declarativeNetRequest.ModifyHeaderInfo =
      operation === 'remove'
        ? { header: rule.headerName.trim(), operation: 'remove' }
        : { header: rule.headerName.trim(), operation, value: rule.headerValue ?? '' };

    return {
      id: rule.numericId,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [headerInfo],
      },
      condition: {
        urlFilter: rule.urlFilter.trim(),
        resourceTypes,
      },
    };
  }

  if (rule.type === 'modify_response_header' && rule.headerName?.trim()) {
    const operation = rule.headerOperation || 'set';
    const headerInfo: chrome.declarativeNetRequest.ModifyHeaderInfo =
      operation === 'remove'
        ? { header: rule.headerName.trim(), operation: 'remove' }
        : { header: rule.headerName.trim(), operation, value: rule.headerValue ?? '' };

    return {
      id: rule.numericId,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        responseHeaders: [headerInfo],
      },
      condition: {
        urlFilter: rule.urlFilter.trim(),
        resourceTypes,
      },
    };
  }

  return null;
}

export async function syncRulesToChrome(rules: RequestRule[]): Promise<{ synced: boolean; count: number; error?: string }> {
  const enabledCount = rules.filter((r) => r.enabled).length;
  if (typeof chrome === 'undefined' || !chrome.declarativeNetRequest?.updateDynamicRules) {
    return { synced: false, count: enabledCount };
  }

  try {
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existing.map((r) => r.id);
    const addRules = rules.map(toChromeRule).filter((r): r is chrome.declarativeNetRequest.Rule => r !== null);

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules,
    });

    // Notify popup/background badge of active count
    if (chrome.storage?.local) {
      await chrome.storage.local.set({ apiinspector_active_rules_count: addRules.length });
    }

    return { synced: true, count: addRules.length };
  } catch (err) {
    return {
      synced: false,
      count: enabledCount,
      error: err instanceof Error ? err.message : 'Failed to sync dynamic rules.',
    };
  }
}

export async function loadAndSyncRules(): Promise<RequestRule[]> {
  try {
    const rules = await db.rules.orderBy('createdAt').reverse().toArray();
    await syncRulesToChrome(rules);
    return rules;
  } catch {
    return [];
  }
}

export function getNextNumericRuleId(existing: RequestRule[]): number {
  const used = new Set(existing.map((r) => r.numericId));
  let id = 1;
  while (used.has(id)) id += 1;
  return id;
}
