import type { NetworkRequest, KeyValuePair, TimingPhases } from '../types/network';
import { getHeaderValue, getResponseSize, inferMimeType, inferResourceType } from '../utils/format';
import { redactRequestForExport } from '../utils/redact';

export function exportAsHAR(requests: NetworkRequest[], options?: { redact?: boolean }): string {
  const entries = requests.map((raw) => {
    const req = options?.redact ? redactRequestForExport(raw) : raw;
    const responseMime = inferMimeType(req);
    const bodySize = req.postData?.text ? new Blob([req.postData.text]).size : -1;
    const contentSize = getResponseSize(req);

    return {
      startedDateTime: req.startedDateTime || new Date(req.timestamp || Date.now()).toISOString(),
      time: req.time || 0,
      serverIPAddress: req.serverIPAddress || undefined,
      connection: req.connection || undefined,
      _resourceType: req.resourceType || inferResourceType(req, responseMime),
      request: {
        method: req.method,
        url: req.url,
        httpVersion: req.httpVersion || 'HTTP/1.1',
        cookies: req.requestCookies || [],
        headers: req.requestHeaders || [],
        queryString: req.queryString || [],
        postData: req.postData
          ? {
              mimeType: req.postData.mimeType || 'application/json',
              text: req.postData.text || '',
              params: req.postData.params,
            }
          : undefined,
        headersSize: req.headersSize ?? -1,
        bodySize,
      },
      response: {
        status: req.status,
        statusText: req.statusText || '',
        httpVersion: req.httpVersion || 'HTTP/1.1',
        cookies: req.responseCookies || [],
        headers: req.responseHeaders || [],
        content: {
          size: contentSize,
          mimeType: responseMime,
          text: req.responseBody || '',
          encoding: req.responseEncoding || undefined,
        },
        redirectURL: req.redirectURL || getHeaderValue(req.responseHeaders, 'location') || '',
        headersSize: -1,
        bodySize: req.transferSize ?? contentSize,
      },
      cache: {},
      timings: req.timings || {
        send: 0,
        wait: req.time || 0,
        receive: 0,
      },
    };
  });

  const har = {
    log: {
      version: '1.2',
      creator: {
        name: 'APIInspector',
        version: '2.0.0',
      },
      entries,
    },
  };

  return JSON.stringify(har, null, 2);
}

interface RawHarEntry {
  startedDateTime?: string;
  time?: number;
  serverIPAddress?: string;
  connection?: string;
  _resourceType?: string;
  request?: {
    method?: string;
    url?: string;
    httpVersion?: string;
    headers?: KeyValuePair[];
    queryString?: KeyValuePair[];
    cookies?: KeyValuePair[];
    headersSize?: number;
    bodySize?: number;
    postData?: {
      mimeType?: string;
      text?: string;
      params?: { name: string; value?: string; fileName?: string; contentType?: string }[];
    };
  };
  response?: {
    status?: number;
    statusText?: string;
    httpVersion?: string;
    headers?: KeyValuePair[];
    cookies?: KeyValuePair[];
    redirectURL?: string;
    bodySize?: number;
    content?: {
      size?: number;
      mimeType?: string;
      text?: string;
      encoding?: string;
    };
  };
  timings?: TimingPhases;
}

export function importFromHAR(jsonText: string): NetworkRequest[] {
  const parsed = JSON.parse(jsonText) as { log?: { entries?: RawHarEntry[] } };
  const entries = parsed?.log?.entries;
  if (!Array.isArray(entries)) {
    throw new Error('Invalid HAR file: missing log.entries array.');
  }

  return entries
    .filter((entry) => Boolean(entry?.request?.url))
    .map((entry) => {
      const reqPart = entry.request!;
      const resPart = entry.response;
      const startedDateTime = entry.startedDateTime || new Date().toISOString();
      const parsedTime = Date.parse(startedDateTime);
      const timestamp = Number.isNaN(parsedTime) ? Date.now() : parsedTime;
      const mimeType = resPart?.content?.mimeType || getHeaderValue(resPart?.headers, 'content-type') || '';

      const base: NetworkRequest = {
        id: crypto.randomUUID(),
        url: reqPart.url || '',
        method: (reqPart.method || 'GET').toUpperCase(),
        status: typeof resPart?.status === 'number' ? resPart.status : 0,
        statusText: resPart?.statusText || '',
        httpVersion: reqPart.httpVersion || resPart?.httpVersion || '',
        time: typeof entry.time === 'number' && entry.time >= 0 ? entry.time : 0,
        timestamp,
        startedDateTime,
        requestHeaders: Array.isArray(reqPart.headers) ? reqPart.headers : [],
        responseHeaders: Array.isArray(resPart?.headers) ? resPart.headers : [],
        queryString: Array.isArray(reqPart.queryString) ? reqPart.queryString : [],
        requestCookies: Array.isArray(reqPart.cookies) ? reqPart.cookies : [],
        responseCookies: Array.isArray(resPart?.cookies) ? resPart.cookies : [],
        timings: entry.timings,
        postData: reqPart.postData
          ? {
              mimeType: reqPart.postData.mimeType || 'text/plain',
              text: reqPart.postData.text,
              params: reqPart.postData.params,
            }
          : undefined,
        responseBody: resPart?.content?.text,
        responseEncoding: resPart?.content?.encoding,
        responseMimeType: mimeType || undefined,
        responseSize: typeof resPart?.content?.size === 'number' && resPart.content.size >= 0 ? resPart.content.size : undefined,
        transferSize: typeof resPart?.bodySize === 'number' && resPart.bodySize >= 0 ? resPart.bodySize : undefined,
        requestBodySize: typeof reqPart.bodySize === 'number' && reqPart.bodySize >= 0 ? reqPart.bodySize : undefined,
        headersSize: typeof reqPart.headersSize === 'number' && reqPart.headersSize >= 0 ? reqPart.headersSize : undefined,
        serverIPAddress: entry.serverIPAddress,
        connection: entry.connection,
        redirectURL: resPart?.redirectURL,
        source: 'har',
      };

      const validTypes = new Set([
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
      const rawType = (entry._resourceType || '').toLowerCase();
      base.resourceType = validTypes.has(rawType)
        ? (rawType as NetworkRequest['resourceType'])
        : inferResourceType(base, mimeType);

      return base;
    });
}
