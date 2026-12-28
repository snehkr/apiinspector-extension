import type { PostData } from '../types/network';

export interface GraphQLOperation {
  query: string;
  variables?: unknown;
  operationName?: string;
  operationType: 'query' | 'mutation' | 'subscription' | 'unknown';
}

export interface GraphQLResponseError {
  message: string;
  locations?: { line: number; column: number }[];
  path?: (string | number)[];
  extensions?: Record<string, unknown>;
}

export interface GraphQLResponseParsed {
  data?: unknown;
  errors?: GraphQLResponseError[];
  extensions?: Record<string, unknown>;
}

function detectOperationType(query: string): GraphQLOperation['operationType'] {
  const cleaned = query.replace(/#[^\n]*/g, '').trim();
  if (/^mutation\b/i.test(cleaned)) return 'mutation';
  if (/^subscription\b/i.test(cleaned)) return 'subscription';
  if (/^query\b/i.test(cleaned) || cleaned.startsWith('{')) return 'query';
  return 'unknown';
}

function extractOperationName(query: string): string | undefined {
  const cleaned = query.replace(/#[^\n]*/g, '').trim();
  const match = cleaned.match(/^(?:query|mutation|subscription)\s+([_A-Za-z][_0-9A-Za-z]*)/);
  return match?.[1];
}

function normalizeOperation(obj: Record<string, unknown>): GraphQLOperation | null {
  if (typeof obj.query !== 'string' || !obj.query.trim()) return null;
  const query = obj.query;
  const operationType = detectOperationType(query);
  const operationName =
    typeof obj.operationName === 'string' && obj.operationName.trim()
      ? obj.operationName
      : extractOperationName(query);

  let variables = obj.variables;
  if (typeof variables === 'string' && variables.trim()) {
    try {
      variables = JSON.parse(variables);
    } catch {
      // Leave raw string
    }
  }

  return {
    query,
    variables,
    operationName,
    operationType,
  };
}

export function parseGraphQLOperations(url: string, postData?: PostData): GraphQLOperation[] {
  // 1. Check POST JSON payload (supports single & batched arrays)
  if (postData?.text) {
    const mime = (postData.mimeType || '').toLowerCase();
    if (!mime || mime.includes('json') || postData.text.trim().startsWith('{') || postData.text.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(postData.text);
        if (Array.isArray(parsed)) {
          const ops = parsed
            .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
            .map(normalizeOperation)
            .filter((op): op is GraphQLOperation => op !== null);
          if (ops.length > 0) return ops;
        } else if (parsed && typeof parsed === 'object') {
          const op = normalizeOperation(parsed as Record<string, unknown>);
          if (op) return [op];
        }
      } catch {
        // Not valid JSON
      }
    }
  }

  // 2. Check GET query string (?query=...)
  try {
    const u = new URL(url);
    const queryParam = u.searchParams.get('query');
    if (queryParam) {
      const varsRaw = u.searchParams.get('variables');
      const op = normalizeOperation({
        query: queryParam,
        operationName: u.searchParams.get('operationName') || undefined,
        variables: varsRaw || undefined,
      });
      if (op) return [op];
    }
  } catch {
    // Invalid URL
  }

  return [];
}

export function parseGraphQLRequest(url: string, postData?: PostData): GraphQLOperation | null {
  const ops = parseGraphQLOperations(url, postData);
  return ops[0] || null;
}

export function isGraphQLRequest(url: string, postData?: PostData): boolean {
  if (/\/graphql(\/|\?|$)/i.test(url)) return true;
  return parseGraphQLOperations(url, postData).length > 0;
}

export function parseGraphQLResponse(responseBody?: string): GraphQLResponseParsed | null {
  if (!responseBody) return null;
  try {
    const parsed = JSON.parse(responseBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!('data' in obj) && !('errors' in obj)) return null;
    return {
      data: obj.data,
      errors: Array.isArray(obj.errors) ? (obj.errors as GraphQLResponseError[]) : undefined,
      extensions:
        obj.extensions && typeof obj.extensions === 'object'
          ? (obj.extensions as Record<string, unknown>)
          : undefined,
    };
  } catch {
    return null;
  }
}
