import type { KeyValuePair, NetworkRequest, ResourceType } from '../types/network';

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatDuration(ms?: number): string {
  if (ms === undefined || ms === null || Number.isNaN(ms) || ms < 0) {
    return '—';
  }
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export interface ParsedUrlInfo {
  host: string;
  origin: string;
  path: string;
  pathWithQuery: string;
  filename: string;
  protocol: string;
  search: string;
}

export function parseUrlParts(rawUrl: string): ParsedUrlInfo {
  try {
    const u = new URL(rawUrl);
    const segments = u.pathname.split('/').filter(Boolean);
    const filename = segments[segments.length - 1] || '/';
    return {
      host: u.host,
      origin: u.origin,
      path: u.pathname || '/',
      pathWithQuery: `${u.pathname || '/'}${u.search}`,
      filename,
      protocol: u.protocol.replace(':', ''),
      search: u.search,
    };
  } catch {
    return {
      host: '',
      origin: '',
      path: rawUrl,
      pathWithQuery: rawUrl,
      filename: rawUrl,
      protocol: '',
      search: '',
    };
  }
}

export function getHeaderValue(headers: KeyValuePair[] | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === target)?.value;
}

export function inferMimeType(req: NetworkRequest): string {
  if (req.responseMimeType) return req.responseMimeType.split(';')[0].trim().toLowerCase();
  const ct = getHeaderValue(req.responseHeaders, 'content-type');
  if (ct) return ct.split(';')[0].trim().toLowerCase();
  if (req.responseBody) {
    const trimmed = req.responseBody.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      return 'application/json';
    }
    if (trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html')) {
      return 'text/html';
    }
    if (trimmed.startsWith('<?xml') || trimmed.startsWith('<svg')) {
      return 'application/xml';
    }
  }
  return 'text/plain';
}

export function inferResourceType(req: Partial<NetworkRequest>, mimeType?: string): ResourceType {
  if (req.resourceType && req.resourceType !== 'other') return req.resourceType;
  const url = (req.url || '').toLowerCase();
  if (url.startsWith('ws://') || url.startsWith('wss://')) return 'websocket';

  const mime = (mimeType || req.responseMimeType || getHeaderValue(req.responseHeaders, 'content-type') || '').toLowerCase();
  if (mime.includes('json') || mime.includes('graphql')) return 'fetch';
  if (mime.includes('html')) return 'document';
  if (mime.includes('css')) return 'stylesheet';
  if (mime.includes('javascript') || mime.includes('ecmascript')) return 'script';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('font/') || mime.includes('woff')) return 'font';
  if (mime.startsWith('audio/') || mime.startsWith('video/')) return 'media';
  if (mime.includes('manifest')) return 'manifest';

  if (/\.(png|jpe?g|gif|webp|svg|ico|avif)(\?|$)/.test(url)) return 'image';
  if (/\.(css)(\?|$)/.test(url)) return 'stylesheet';
  if (/\.(mjs|js|jsx|ts|tsx)(\?|$)/.test(url)) return 'script';
  if (/\.(woff2?|ttf|otf|eot)(\?|$)/.test(url)) return 'font';
  if (/\.(mp4|webm|mp3|wav|ogg)(\?|$)/.test(url)) return 'media';
  if (url.includes('/api/') || url.includes('/graphql') || url.includes('/v1/') || url.includes('/v2/')) return 'fetch';

  return 'other';
}

export function getResponseSize(req: NetworkRequest): number {
  if (typeof req.responseSize === 'number' && req.responseSize >= 0) return req.responseSize;
  if (typeof req.transferSize === 'number' && req.transferSize >= 0) return req.transferSize;
  if (req.responseBody) {
    return new Blob([req.responseBody]).size;
  }
  const cl = getHeaderValue(req.responseHeaders, 'content-length');
  if (cl && !Number.isNaN(Number(cl))) return Number(cl);
  return 0;
}

export function tryParseJson(input?: string): { ok: true; value: unknown } | { ok: false } {
  if (!input) return { ok: false };
  const trimmed = input.trim();
  if (!trimmed) return { ok: false };
  const first = trimmed[0];
  if (first !== '{' && first !== '[' && first !== '"' && first !== '-' && !(first >= '0' && first <= '9') && trimmed !== 'true' && trimmed !== 'false' && trimmed !== 'null') {
    return { ok: false };
  }
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false };
  }
}

export function prettyPrintBody(body?: string, mimeType?: string): { formatted: string; language: string; isJson: boolean } {
  if (!body) return { formatted: '', language: 'text', isJson: false };
  const parsed = tryParseJson(body);
  if (parsed.ok) {
    return {
      formatted: JSON.stringify(parsed.value, null, 2),
      language: 'json',
      isJson: true,
    };
  }
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('html') || body.trim().startsWith('<!DOCTYPE') || body.trim().startsWith('<html')) {
    return { formatted: body, language: 'html', isJson: false };
  }
  if (mime.includes('xml') || mime.includes('svg')) {
    return { formatted: body, language: 'xml', isJson: false };
  }
  if (mime.includes('javascript') || mime.includes('ecmascript')) {
    return { formatted: body, language: 'javascript', isJson: false };
  }
  if (mime.includes('css')) {
    return { formatted: body, language: 'css', isJson: false };
  }
  if (mime.includes('graphql')) {
    return { formatted: body, language: 'graphql', isJson: false };
  }
  return { formatted: body, language: 'text', isJson: false };
}

export function getStatusLabel(status: number, statusText?: string): string {
  if (statusText) return statusText;
  const map: Record<number, string> = {
    0: 'Failed / Aborted',
    100: 'Continue',
    101: 'Switching Protocols',
    200: 'OK',
    201: 'Created',
    202: 'Accepted',
    204: 'No Content',
    206: 'Partial Content',
    301: 'Moved Permanently',
    302: 'Found',
    304: 'Not Modified',
    307: 'Temporary Redirect',
    308: 'Permanent Redirect',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    408: 'Request Timeout',
    409: 'Conflict',
    422: 'Unprocessable Entity',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return map[status] || '';
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function getRequestFingerprint(req: NetworkRequest): string {
  return `${req.method.toUpperCase()} ${req.url} ${req.postData?.text || ''}`;
}
