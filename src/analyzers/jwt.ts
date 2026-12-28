import type { KeyValuePair, NetworkRequest } from '../types/network';

export interface JWTData {
  raw: string;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  algorithm: string;
  isExpired: boolean;
  isNotYetValid: boolean;
  expiresAt?: string;
  issuedAt?: string;
  notBefore?: string;
  timeRemaining?: string;
  issues: string[];
}

export interface ExtractedToken {
  name: string;
  source: 'header' | 'cookie' | 'query' | 'response';
  token: string;
}

const JWT_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/;

function decodeBase64Url(segment: string): string {
  // Convert Base64URL to standard Base64 with proper padding and UTF-8 support
  let base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (base64.length % 4)) % 4;
  if (padLen > 0) base64 += '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function formatTimeDelta(deltaMs: number): string {
  const absSec = Math.floor(Math.abs(deltaMs) / 1000);
  if (absSec < 60) return deltaMs >= 0 ? `in ${absSec}s` : `${absSec}s ago`;
  const absMin = Math.floor(absSec / 60);
  if (absMin < 60) return deltaMs >= 0 ? `in ${absMin}m` : `${absMin}m ago`;
  const absHr = Math.floor(absMin / 60);
  if (absHr < 48) return deltaMs >= 0 ? `in ${absHr}h ${absMin % 60}m` : `${absHr}h ${absMin % 60}m ago`;
  const absDays = Math.floor(absHr / 24);
  return deltaMs >= 0 ? `in ${absDays}d` : `${absDays}d ago`;
}

export function looksLikeJWT(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 24) return false;
  return JWT_REGEX.test(trimmed);
}

export function parseJWT(token: string): JWTData | null {
  try {
    const cleanToken = token.trim().replace(/^Bearer\s+/i, '');
    const parts = cleanToken.split('.');
    if (parts.length !== 3) return null;

    const header = JSON.parse(decodeBase64Url(parts[0])) as Record<string, unknown>;
    const payload = JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;

    if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') {
      return null;
    }

    const now = Date.now();
    const algorithm = String(header.alg || 'unknown');
    const issues: string[] = [];
    let isExpired = false;
    let isNotYetValid = false;
    let expiresAt: string | undefined;
    let issuedAt: string | undefined;
    let notBefore: string | undefined;
    let timeRemaining: string | undefined;

    if (typeof payload.exp === 'number') {
      const expMs = payload.exp * 1000;
      expiresAt = new Date(expMs).toISOString();
      const delta = expMs - now;
      timeRemaining = formatTimeDelta(delta);
      if (delta < 0) {
        isExpired = true;
        issues.push(`Token expired ${formatTimeDelta(delta)}.`);
      } else if (delta > 1000 * 60 * 60 * 24 * 30) {
        issues.push('Long-lived token (expires in more than 30 days).');
      }
    } else {
      issues.push('Missing "exp" (expiration) claim.');
    }

    if (typeof payload.iat === 'number') {
      issuedAt = new Date(payload.iat * 1000).toISOString();
    }

    if (typeof payload.nbf === 'number') {
      const nbfMs = payload.nbf * 1000;
      notBefore = new Date(nbfMs).toISOString();
      if (nbfMs > now) {
        isNotYetValid = true;
        issues.push(`Token is not valid yet (nbf: ${notBefore}).`);
      }
    }

    if (algorithm.toLowerCase() === 'none') {
      issues.push('Insecure algorithm "none" — signature verification can be bypassed.');
    } else if (algorithm.startsWith('HS')) {
      issues.push(`Symmetric HMAC algorithm (${algorithm}) — ensure strong high-entropy secret and do not leak to clients.`);
    }

    if (!parts[2]) {
      issues.push('Token has an empty signature segment.');
    }

    return {
      raw: cleanToken,
      header,
      payload,
      signature: parts[2],
      algorithm,
      isExpired,
      isNotYetValid,
      expiresAt,
      issuedAt,
      notBefore,
      timeRemaining,
      issues,
    };
  } catch {
    return null;
  }
}

export function extractTokensFromHeaders(headers: KeyValuePair[]): ExtractedToken[] {
  const seen = new Set<string>();
  const tokens: ExtractedToken[] = [];

  for (const header of headers) {
    const lowerName = header.name.toLowerCase();
    const val = header.value.trim();

    if (lowerName === 'authorization' && val.toLowerCase().startsWith('bearer ')) {
      const candidate = val.slice(7).trim();
      if (looksLikeJWT(candidate) && !seen.has(candidate)) {
        seen.add(candidate);
        tokens.push({ name: header.name, source: 'header', token: candidate });
      }
    } else if (['x-auth-token', 'x-access-token', 'x-id-token', 'id-token'].includes(lowerName)) {
      const candidate = val.replace(/^Bearer\s+/i, '').trim();
      if (looksLikeJWT(candidate) && !seen.has(candidate)) {
        seen.add(candidate);
        tokens.push({ name: header.name, source: 'header', token: candidate });
      }
    }
  }

  return tokens;
}

export function extractTokensFromRequest(req: NetworkRequest): ExtractedToken[] {
  const seen = new Set<string>();
  const results: ExtractedToken[] = [];

  const pushUnique = (item: ExtractedToken) => {
    if (!seen.has(item.token) && parseJWT(item.token)) {
      seen.add(item.token);
      results.push(item);
    }
  };

  for (const tok of extractTokensFromHeaders(req.requestHeaders || [])) {
    pushUnique(tok);
  }

  for (const cookie of req.requestCookies || []) {
    if (looksLikeJWT(cookie.value)) {
      pushUnique({ name: cookie.name, source: 'cookie', token: cookie.value.trim() });
    }
  }

  for (const q of req.queryString || []) {
    if (looksLikeJWT(q.value)) {
      pushUnique({ name: q.name, source: 'query', token: q.value.trim() });
    }
  }

  if (req.responseBody && req.responseBody.length < 200_000) {
    const matches = req.responseBody.match(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g);
    if (matches) {
      for (const m of matches.slice(0, 3)) {
        pushUnique({ name: 'responseBody', source: 'response', token: m });
      }
    }
  }

  return results;
}
