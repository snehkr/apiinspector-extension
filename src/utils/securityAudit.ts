import type { AuditIssue, NetworkRequest } from '../types/network';
import { getHeaderValue, getResponseSize } from './format';
import { extractTokensFromRequest, parseJWT } from '../analyzers/jwt';
import { parseGraphQLRequest, parseGraphQLResponse } from '../analyzers/graphql';

const SECRET_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'Private Key Block', regex: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { label: 'Stripe Live Secret Key', regex: /\bsk_live_[0-9a-zA-Z]{16,}\b/ },
  { label: 'GitHub Personal Token', regex: /\bgh[pousr]_[0-9A-Za-z]{30,}\b/ },
  { label: 'Google API Key', regex: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  { label: 'Slack Token', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
];

export function runRequestAudit(request: NetworkRequest, slowThresholdMs = 500): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const lowerUrl = request.url.toLowerCase();
  const isHttps = lowerUrl.startsWith('https://');
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(request.url);
  const resHeaders = request.responseHeaders || [];
  const reqHeaders = request.requestHeaders || [];
  const size = getResponseSize(request);

  // 1. Transport security
  if (!isHttps && !isLocalhost && lowerUrl.startsWith('http://')) {
    issues.push({
      id: 'insecure-http',
      severity: 'critical',
      category: 'security',
      title: 'Unencrypted HTTP request',
      description: 'Traffic sent over plain HTTP can be intercepted or modified in transit (MITM).',
      recommendation: 'Switch this endpoint to HTTPS and enforce TLS 1.2+.',
      evidence: request.url,
    });
  }

  // 2. Query string secrets
  if (request.queryString) {
    const leakyParams = request.queryString.filter((p) =>
      /(token|api_?key|secret|password|auth|jwt|session)/i.test(p.name)
    );
    if (leakyParams.length > 0) {
      issues.push({
        id: 'secret-in-url',
        severity: 'warning',
        category: 'security',
        title: 'Sensitive parameter in URL query string',
        description: 'Credentials or tokens in query parameters are logged by proxies, servers, CDNs, and browser history.',
        recommendation: 'Move sensitive values into Authorization headers or request bodies over HTTPS.',
        evidence: leakyParams.map((p) => p.name).join(', '),
      });
    }
  }

  // 3. CORS audit
  const acao = getHeaderValue(resHeaders, 'access-control-allow-origin');
  const acac = getHeaderValue(resHeaders, 'access-control-allow-credentials');
  if (acao === '*' && acac?.toLowerCase() === 'true') {
    issues.push({
      id: 'cors-wildcard-creds',
      severity: 'critical',
      category: 'security',
      title: 'CORS allows wildcard origin with credentials',
      description: 'Combining Access-Control-Allow-Origin: * with Allow-Credentials: true is invalid/unsafe and signals a misconfigured CORS policy.',
      recommendation: 'Explicitly allowlist trusted origins instead of returning a wildcard.',
      evidence: `ACAO: ${acao}, ACAC: ${acac}`,
    });
  } else if (acao === '*') {
    issues.push({
      id: 'cors-wildcard',
      severity: 'info',
      category: 'security',
      title: 'Wildcard CORS origin (*)',
      description: 'Any website can read this response via browser fetch/XHR.',
      recommendation: 'Verify this endpoint is intentionally public; otherwise restrict to known origins.',
      evidence: `Access-Control-Allow-Origin: ${acao}`,
    });
  }

  // 4. Security response headers (for HTML documents & APIs)
  if (isHttps && request.status > 0 && request.status < 400) {
    const contentType = getHeaderValue(resHeaders, 'content-type') || '';
    if (!getHeaderValue(resHeaders, 'strict-transport-security')) {
      issues.push({
        id: 'missing-hsts',
        severity: 'info',
        category: 'security',
        title: 'Missing Strict-Transport-Security (HSTS) header',
        description: 'Without HSTS, browsers may attempt downgrade HTTP connections on first visit.',
        recommendation: 'Add Strict-Transport-Security: max-age=31536000; includeSubDomains.',
      });
    }
    if (!getHeaderValue(resHeaders, 'x-content-type-options')) {
      issues.push({
        id: 'missing-xcto',
        severity: 'info',
        category: 'security',
        title: 'Missing X-Content-Type-Options header',
        description: 'Browsers could MIME-sniff responses and execute untrusted content.',
        recommendation: 'Return X-Content-Type-Options: nosniff.',
      });
    }
    if (contentType.includes('text/html') && !getHeaderValue(resHeaders, 'content-security-policy')) {
      issues.push({
        id: 'missing-csp',
        severity: 'warning',
        category: 'security',
        title: 'Missing Content-Security-Policy (CSP)',
        description: 'HTML document does not declare a CSP, increasing XSS blast radius.',
        recommendation: 'Configure a restrictive Content-Security-Policy header.',
      });
    }
  }

  // 5. Server fingerprinting
  const serverHdr = getHeaderValue(resHeaders, 'server');
  const poweredBy = getHeaderValue(resHeaders, 'x-powered-by');
  if (poweredBy || (serverHdr && /\d+\.\d+/.test(serverHdr))) {
    issues.push({
      id: 'version-disclosure',
      severity: 'info',
      category: 'security',
      title: 'Server technology/version exposed',
      description: 'Response headers reveal backend software or version details that help attackers target known CVEs.',
      recommendation: 'Strip X-Powered-By and minimize Server header version tokens.',
      evidence: [serverHdr && `Server: ${serverHdr}`, poweredBy && `X-Powered-By: ${poweredBy}`].filter(Boolean).join(' · '),
    });
  }

  // 6. Set-Cookie flags
  const setCookieHeaders = resHeaders.filter((h) => h.name.toLowerCase() === 'set-cookie');
  for (const sc of setCookieHeaders) {
    const val = sc.value;
    const cookieName = val.split('=')[0] || 'cookie';
    const missingFlags: string[] = [];
    if (isHttps && !/;\s*secure\b/i.test(val)) missingFlags.push('Secure');
    if (!/;\s*httponly\b/i.test(val) && /(session|token|auth|sid|jwt)/i.test(cookieName)) {
      missingFlags.push('HttpOnly');
    }
    if (!/;\s*samesite=/i.test(val)) missingFlags.push('SameSite');
    if (missingFlags.length > 0) {
      issues.push({
        id: `cookie-flags-${cookieName}`,
        severity: missingFlags.includes('HttpOnly') || missingFlags.includes('Secure') ? 'warning' : 'info',
        category: 'security',
        title: `Cookie "${cookieName}" missing attributes`,
        description: `Missing recommended cookie flag(s): ${missingFlags.join(', ')}.`,
        recommendation: `Add ${missingFlags.join(', ')} to protect cookies from XSS and CSRF.`,
        evidence: `${cookieName}=...`,
      });
    }
  }

  // 7. Potential secrets leaked in response body
  if (request.responseBody) {
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.regex.test(request.responseBody)) {
        issues.push({
          id: `secret-leak-${pattern.label}`,
          severity: 'critical',
          category: 'security',
          title: `Possible ${pattern.label} in response`,
          description: 'A pattern matching a high-privilege credential or key was detected inside the response body.',
          recommendation: 'Rotate the exposed credential immediately and never return secrets to client browsers.',
          evidence: pattern.label,
        });
      }
    }
  }

  // 8. JWT audit
  const tokens = extractTokensFromRequest(request);
  for (const tok of tokens) {
    const jwt = parseJWT(tok.token);
    if (jwt && jwt.issues.length > 0) {
      for (const issueText of jwt.issues) {
        issues.push({
          id: `jwt-${tok.source}-${issueText.slice(0, 16)}`,
          severity: issueText.toLowerCase().includes('none') || issueText.toLowerCase().includes('expired') ? 'warning' : 'info',
          category: 'security',
          title: `JWT issue (${tok.name})`,
          description: issueText,
          recommendation: 'Ensure strong asymmetric signing (RS256/ES256), valid expiration claims, and prompt token refresh.',
          evidence: `Source: ${tok.source}`,
        });
      }
    }
  }

  // 9. GraphQL errors on HTTP 200
  if (parseGraphQLRequest(request.url, request.postData)) {
    const gqlRes = parseGraphQLResponse(request.responseBody);
    if (gqlRes?.errors && gqlRes.errors.length > 0) {
      issues.push({
        id: 'graphql-errors',
        severity: 'warning',
        category: 'reliability',
        title: `GraphQL returned ${gqlRes.errors.length} error(s) with HTTP ${request.status}`,
        description: gqlRes.errors[0].message || 'GraphQL execution reported errors in the JSON payload.',
        recommendation: 'Inspect the GraphQL tab for full error details, paths, and extensions.',
        evidence: `HTTP ${request.status} · ${gqlRes.errors.length} error(s)`,
      });
    }
  }

  // 10. HTTP Status & Reliability
  if (request.status === 0) {
    issues.push({
      id: 'status-zero',
      severity: 'critical',
      category: 'reliability',
      title: 'Request failed or aborted',
      description: 'Status 0 typically indicates a CORS block, DNS failure, offline state, SSL error, or cancelled request.',
      recommendation: 'Check browser console CORS messages, network connectivity, and active block rules.',
    });
  } else if (request.status >= 500) {
    issues.push({
      id: 'server-error',
      severity: 'critical',
      category: 'reliability',
      title: `Server error (${request.status})`,
      description: 'The backend encountered an internal error while handling this request.',
      recommendation: 'Check server logs around the request timestamp or inspect the response payload for stack/trace IDs.',
    });
  } else if (request.status === 429) {
    const retryAfter = getHeaderValue(resHeaders, 'retry-after');
    issues.push({
      id: 'rate-limited',
      severity: 'warning',
      category: 'reliability',
      title: 'Rate limited (HTTP 429)',
      description: 'The client exceeded the server rate limit threshold.',
      recommendation: 'Implement exponential backoff and deduplicate repeated requests.',
      evidence: retryAfter ? `Retry-After: ${retryAfter}` : undefined,
    });
  } else if (request.status === 401 || request.status === 403) {
    issues.push({
      id: 'auth-error',
      severity: 'warning',
      category: 'reliability',
      title: `Authorization failure (${request.status})`,
      description: request.status === 401 ? 'Missing or invalid authentication credentials.' : 'Authenticated identity lacks permission for this resource.',
      recommendation: 'Verify Authorization header, token expiration (Auth / JWT tab), cookies, and user scopes.',
    });
  }

  // 11. Performance checks
  if (request.time >= slowThresholdMs) {
    issues.push({
      id: 'slow-response',
      severity: request.time >= slowThresholdMs * 3 ? 'critical' : 'warning',
      category: 'performance',
      title: `Slow response (${Math.round(request.time)} ms)`,
      description: `Request exceeded the configured slow threshold of ${slowThresholdMs} ms.`,
      recommendation: 'Profile backend TTFB in the Timing tab, check database queries, pagination, or caching.',
      evidence: `${Math.round(request.time)} ms`,
    });
  }

  const wait = request.timings?.wait;
  if (typeof wait === 'number' && wait > 400) {
    issues.push({
      id: 'high-ttfb',
      severity: 'warning',
      category: 'performance',
      title: `High server TTFB (${Math.round(wait)} ms)`,
      description: 'Most latency is spent waiting for the first byte from the server.',
      recommendation: 'Optimize backend computation, DB indexing, edge caching, or cold starts.',
    });
  }

  const encoding = getHeaderValue(resHeaders, 'content-encoding');
  if (size > 20 * 1024 && !encoding && !/(image|video|audio|font|zip|gzip)/.test(getHeaderValue(resHeaders, 'content-type') || '')) {
    issues.push({
      id: 'missing-compression',
      severity: 'warning',
      category: 'performance',
      title: 'Large uncompressed response',
      description: `Payload is ${Math.round(size / 1024)} KB without gzip/brotli Content-Encoding.`,
      recommendation: 'Enable Brotli (br) or gzip compression on the server or CDN.',
      evidence: `${Math.round(size / 1024)} KB`,
    });
  }

  if (size > 512 * 1024) {
    issues.push({
      id: 'huge-payload',
      severity: 'warning',
      category: 'performance',
      title: `Oversized payload (${Math.round(size / 1024)} KB)`,
      description: 'Large API responses increase parse time, memory usage, and mobile load latency.',
      recommendation: 'Add pagination, field projection, or streaming responses.',
    });
  }

  if (request.method.toUpperCase() === 'GET' && request.status === 200) {
    const cacheControl = getHeaderValue(resHeaders, 'cache-control');
    if (!cacheControl && !getHeaderValue(resHeaders, 'etag')) {
      issues.push({
        id: 'missing-cache',
        severity: 'info',
        category: 'best-practice',
        title: 'No caching headers on GET 200',
        description: 'Neither Cache-Control nor ETag headers are present.',
        recommendation: 'Set Cache-Control or ETag/Last-Modified if this response can be cached or revalidated.',
      });
    }
  }

  // Request missing Content-Type with JSON-looking body
  if (request.postData?.text && !getHeaderValue(reqHeaders, 'content-type')) {
    issues.push({
      id: 'missing-req-ct',
      severity: 'info',
      category: 'best-practice',
      title: 'Missing request Content-Type header',
      description: 'Request sends a body payload without explicitly setting Content-Type.',
      recommendation: 'Set Content-Type (e.g., application/json) explicitly.',
    });
  }

  // Sort by severity
  const order = { critical: 0, warning: 1, info: 2, pass: 3 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function getAuditScore(issues: AuditIssue[]): number {
  let score = 100;
  for (const issue of issues) {
    if (issue.severity === 'critical') score -= 22;
    else if (issue.severity === 'warning') score -= 10;
    else if (issue.severity === 'info') score -= 3;
  }
  return Math.max(0, Math.min(100, score));
}
