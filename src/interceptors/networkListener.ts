import { useRequestStore } from '../stores/requestStore';
import type { NetworkRequest, ResourceType, TimingPhases } from '../types/network';
import { inferResourceType } from '../utils/format';

let initialized = false;

interface ExtendedHarRequest {
  _resourceType?: string;
  _initiator?: { type?: string; url?: string; lineNumber?: number };
  _fromCache?: string | boolean;
  serverIPAddress?: string;
  connection?: string;
  startedDateTime?: string;
  time: number;
  timings?: TimingPhases;
  request: {
    url: string;
    method: string;
    httpVersion?: string;
    headers: { name: string; value: string }[];
    queryString: { name: string; value: string }[];
    cookies?: { name: string; value: string }[];
    headersSize?: number;
    bodySize?: number;
    postData?: {
      mimeType?: string;
      text?: string;
      params?: { name: string; value?: string; fileName?: string; contentType?: string }[];
    };
  };
  response: {
    status: number;
    statusText?: string;
    httpVersion?: string;
    headers: { name: string; value: string }[];
    cookies?: { name: string; value: string }[];
    redirectURL?: string;
    bodySize?: number;
    _transferSize?: number;
    content?: {
      size?: number;
      mimeType?: string;
    };
  };
  getContent: (cb: (body: string, encoding: string) => void) => void;
}

const VALID_TYPES = new Set<ResourceType>([
  'fetch',
  'xhr',
  'document',
  'stylesheet',
  'script',
  'image',
  'font',
  'media',
  'websocket',
  'manifest',
  'other',
]);

function normalizeResourceType(raw?: string, fallback?: ResourceType): ResourceType {
  if (!raw) return fallback || 'other';
  const lower = raw.toLowerCase() as ResourceType;
  if (VALID_TYPES.has(lower)) return lower;
  if (lower.includes('fetch')) return 'fetch';
  if (lower.includes('xhr')) return 'xhr';
  return fallback || 'other';
}

function formatInitiator(init?: { type?: string; url?: string; lineNumber?: number }): string | undefined {
  if (!init) return undefined;
  if (init.url) {
    return init.lineNumber !== undefined ? `${init.url}:${init.lineNumber}` : init.url;
  }
  return init.type;
}

export function startNetworkListener(): void {
  if (initialized) return;
  if (typeof chrome === 'undefined' || !chrome.devtools || !chrome.devtools.network) {
    return;
  }

  initialized = true;

  chrome.devtools.network.onRequestFinished.addListener((rawRequest) => {
    const request = rawRequest as unknown as ExtendedHarRequest;
    const store = useRequestStore.getState();
    if (!store.isRecording) return;

    const id = crypto.randomUUID();
    const startedDateTime = request.startedDateTime || new Date().toISOString();
    const parsedTs = Date.parse(startedDateTime);
    const timestamp = Number.isNaN(parsedTs) ? Date.now() : parsedTs;
    const responseMimeType = request.response.content?.mimeType || undefined;
    const inferredType = inferResourceType(
      { url: request.request.url, responseHeaders: request.response.headers || [] },
      responseMimeType
    );

    const networkRequest: NetworkRequest = {
      id,
      url: request.request.url,
      method: request.request.method,
      status: request.response.status,
      statusText: request.response.statusText || undefined,
      httpVersion: request.request.httpVersion || request.response.httpVersion || undefined,
      time: typeof request.time === 'number' && request.time >= 0 ? request.time : 0,
      timestamp,
      startedDateTime,
      requestHeaders: request.request.headers || [],
      responseHeaders: request.response.headers || [],
      queryString: request.request.queryString || [],
      requestCookies: request.request.cookies || [],
      responseCookies: request.response.cookies || [],
      timings: request.timings || {},
      postData: request.request.postData
        ? {
            mimeType: request.request.postData.mimeType || 'text/plain',
            text: request.request.postData.text,
            params: request.request.postData.params,
          }
        : undefined,
      responseMimeType,
      responseSize:
        typeof request.response.content?.size === 'number' && request.response.content.size >= 0
          ? request.response.content.size
          : undefined,
      transferSize:
        typeof request.response._transferSize === 'number' && request.response._transferSize >= 0
          ? request.response._transferSize
          : typeof request.response.bodySize === 'number' && request.response.bodySize >= 0
            ? request.response.bodySize
            : undefined,
      requestBodySize:
        typeof request.request.bodySize === 'number' && request.request.bodySize >= 0
          ? request.request.bodySize
          : undefined,
      headersSize:
        typeof request.request.headersSize === 'number' && request.request.headersSize >= 0
          ? request.request.headersSize
          : undefined,
      resourceType: normalizeResourceType(request._resourceType, inferredType),
      serverIPAddress: request.serverIPAddress || undefined,
      connection: request.connection || undefined,
      redirectURL: request.response.redirectURL || undefined,
      fromCache: Boolean(request._fromCache),
      initiator: formatInitiator(request._initiator),
      responsePending: true,
      source: 'live',
    };

    store.addRequest(networkRequest);

    try {
      request.getContent((body, encoding) => {
        useRequestStore.getState().updateRequest(id, {
          responseBody: body || undefined,
          responseEncoding: encoding || undefined,
          responsePending: false,
        });
      });
    } catch {
      useRequestStore.getState().updateRequest(id, { responsePending: false });
    }
  });

  if (chrome.devtools.network.onNavigated) {
    chrome.devtools.network.onNavigated.addListener(() => {
      const store = useRequestStore.getState();
      if (!store.preserveLog) {
        store.clearRequests(true);
      }
    });
  }
}
