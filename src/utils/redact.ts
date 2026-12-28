import type { NetworkRequest } from '../types/network';
import { getHeaderValue, parseUrlParts } from './format';

export const SENSITIVE_HEADER_NAMES = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
  'x-xsrf-token',
  'api-key',
  'apikey',
  'x-secret-key',
  'x-session-token',
];

const SENSITIVE_KEY_REGEX = /^(password|passwd|secret|token|access_?token|refresh_?token|id_?token|api_?key|apikey|client_?secret|private_?key|authorization|session_?id|credit_?card|card_?number|cvv|ssn)$/i;

export function isSensitiveHeader(name: string): boolean {
  const lower = name.toLowerCase();
  return SENSITIVE_HEADER_NAMES.includes(lower) || /(token|secret|key|auth|cookie|session)/i.test(lower);
}

export function maskSecret(value: string): string {
  if (!value) return value;
  const bearerMatch = value.match(/^(Bearer|Basic|Token)\s+(.+)$/i);
  if (bearerMatch) {
    const scheme = bearerMatch[1];
    const token = bearerMatch[2];
    if (token.length <= 8) return `${scheme} ••••••••`;
    return `${scheme} ${token.slice(0, 4)}••••${token.slice(-4)}`;
  }
  if (value.length <= 8) return '••••••••';
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}

export function redactUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.forEach((_, key) => {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        u.searchParams.set(key, '[REDACTED]');
      }
    });
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function redactJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactJsonValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(key) && typeof val === 'string') {
        result[key] = maskSecret(val);
      } else {
        result[key] = redactJsonValue(val, depth + 1);
      }
    }
    return result;
  }
  return value;
}

export function redactBodyString(body?: string): string | undefined {
  if (!body) return body;
  try {
    const parsed = JSON.parse(body);
    return JSON.stringify(redactJsonValue(parsed), null, 2);
  } catch {
    // Mask JWT-like strings in plain text
    return body.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');
  }
}

export function redactRequestForExport(req: NetworkRequest): NetworkRequest {
  return {
    ...req,
    url: redactUrl(req.url),
    requestHeaders: req.requestHeaders.map((h) =>
      isSensitiveHeader(h.name) ? { ...h, value: '[REDACTED]' } : h
    ),
    responseHeaders: req.responseHeaders.map((h) =>
      isSensitiveHeader(h.name) ? { ...h, value: '[REDACTED]' } : h
    ),
    requestCookies: req.requestCookies.map((c) => ({ ...c, value: '[REDACTED]' })),
    responseCookies: req.responseCookies.map((c) => ({ ...c, value: '[REDACTED]' })),
    queryString: req.queryString.map((q) =>
      SENSITIVE_KEY_REGEX.test(q.name) ? { ...q, value: '[REDACTED]' } : q
    ),
    postData: req.postData
      ? { ...req.postData, text: redactBodyString(req.postData.text) }
      : undefined,
    responseBody: redactBodyString(req.responseBody),
  };
}

export function buildSafeRequestSummary(req: NetworkRequest, maxBodyChars: number, redact: boolean) {
  const safeReq = redact ? redactRequestForExport(req) : req;
  const parts = parseUrlParts(safeReq.url);
  const contentType = getHeaderValue(safeReq.responseHeaders, 'content-type') || safeReq.responseMimeType || 'unknown';

  const truncate = (text?: string) => {
    if (!text) return 'None';
    if (text.length <= maxBodyChars) return text;
    return `${text.slice(0, maxBodyChars)}\n... [truncated ${text.length - maxBodyChars} chars]`;
  };

  return {
    url: safeReq.url,
    host: parts.host,
    method: safeReq.method,
    status: safeReq.status,
    statusText: safeReq.statusText || '',
    durationMs: Math.round(safeReq.time * 100) / 100,
    contentType,
    requestHeaders: safeReq.requestHeaders.filter((h) => !h.name.startsWith(':')),
    responseHeaders: safeReq.responseHeaders.filter((h) => !h.name.startsWith(':')),
    queryString: safeReq.queryString,
    timings: safeReq.timings,
    payload: truncate(safeReq.postData?.text),
    responseBody: truncate(safeReq.responseBody),
  };
}
