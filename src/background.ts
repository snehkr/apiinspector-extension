import type { KeyValuePair, ReplayRequestPayload } from './types/network';

const FORBIDDEN_REQUEST_HEADERS = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
]);

function isForbiddenHeader(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith(':')) return true;
  if (lower.startsWith('proxy-') || lower.startsWith('sec-')) return true;
  return FORBIDDEN_REQUEST_HEADERS.has(lower);
}

interface ReplayMessage {
  action: 'REPLAY_REQUEST';
  request: ReplayRequestPayload;
}

chrome.runtime.onMessage.addListener((message: ReplayMessage, _sender, sendResponse) => {
  if (message?.action === 'REPLAY_REQUEST' && message.request) {
    const { request } = message;
    const headers = new Headers();

    for (const h of request.requestHeaders || []) {
      if (!h?.name || isForbiddenHeader(h.name)) continue;
      try {
        headers.append(h.name, h.value ?? '');
      } catch {
        // Ignore browser-rejected header
      }
    }

    const controller = new AbortController();
    const timeoutMs = typeof request.timeoutMs === 'number' && request.timeoutMs > 0 ? request.timeoutMs : 30000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const init: RequestInit = {
      method: (request.method || 'GET').toUpperCase(),
      headers,
      credentials: request.credentials || 'omit',
      signal: controller.signal,
    };

    if (request.postData?.text && init.method !== 'GET' && init.method !== 'HEAD') {
      init.body = request.postData.text;
    }

    const startTime = performance.now();

    fetch(request.url, init)
      .then(async (res) => {
        const body = await res.text();
        const duration = Math.round(performance.now() - startTime);
        const responseHeaders: KeyValuePair[] = [];
        res.headers.forEach((value, name) => {
          responseHeaders.push({ name, value });
        });
        sendResponse({
          success: true,
          status: res.status,
          statusText: res.statusText,
          headers: responseHeaders,
          body,
          duration,
          size: new Blob([body]).size,
          finalUrl: res.url,
          redirected: res.redirected,
        });
      })
      .catch((error: unknown) => {
        const duration = Math.round(performance.now() - startTime);
        const errMessage =
          error instanceof DOMException && error.name === 'AbortError'
            ? `Request timed out after ${timeoutMs} ms`
            : error instanceof Error
              ? error.message
              : 'Network request failed';
        sendResponse({
          success: false,
          error: errMessage,
          duration,
        });
      })
      .finally(() => {
        clearTimeout(timer);
      });

    return true;
  }

  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  console.log('APIInspector v2.0 installed.');
});
