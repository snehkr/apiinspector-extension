export type DiffKind = 'added' | 'removed' | 'changed' | 'type_changed';

export interface DiffEntry {
  path: string;
  kind: DiffKind;
  before?: unknown;
  after?: unknown;
}

export interface HeaderDiffEntry {
  name: string;
  kind: 'added' | 'removed' | 'changed' | 'same';
  before?: string;
  after?: string;
}

function getValueType(val: unknown): string {
  if (val === null) return 'null';
  if (Array.isArray(val)) return 'array';
  return typeof val;
}

export function diffJson(before: unknown, after: unknown, basePath = '$'): DiffEntry[] {
  const entries: DiffEntry[] = [];

  if (Object.is(before, after)) return entries;

  const typeA = getValueType(before);
  const typeB = getValueType(after);

  if (typeA !== typeB) {
    entries.push({ path: basePath, kind: 'type_changed', before, after });
    return entries;
  }

  if (typeA === 'array') {
    const arrA = before as unknown[];
    const arrB = after as unknown[];
    const maxLen = Math.max(arrA.length, arrB.length);
    for (let i = 0; i < maxLen; i += 1) {
      const nextPath = `${basePath}[${i}]`;
      if (i >= arrA.length) {
        entries.push({ path: nextPath, kind: 'added', after: arrB[i] });
      } else if (i >= arrB.length) {
        entries.push({ path: nextPath, kind: 'removed', before: arrA[i] });
      } else {
        entries.push(...diffJson(arrA[i], arrB[i], nextPath));
      }
    }
    return entries;
  }

  if (typeA === 'object') {
    const objA = before as Record<string, unknown>;
    const objB = after as Record<string, unknown>;
    const keys = new Set([...Object.keys(objA), ...Object.keys(objB)]);
    for (const key of Array.from(keys).sort()) {
      const escapedKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? `.${key}` : `["${key}"]`;
      const nextPath = `${basePath}${escapedKey}`;
      const hasA = Object.prototype.hasOwnProperty.call(objA, key);
      const hasB = Object.prototype.hasOwnProperty.call(objB, key);
      if (!hasA && hasB) {
        entries.push({ path: nextPath, kind: 'added', after: objB[key] });
      } else if (hasA && !hasB) {
        entries.push({ path: nextPath, kind: 'removed', before: objA[key] });
      } else {
        entries.push(...diffJson(objA[key], objB[key], nextPath));
      }
    }
    return entries;
  }

  entries.push({ path: basePath, kind: 'changed', before, after });
  return entries;
}

export function diffKeyValues(
  before: { name: string; value: string }[],
  after: { name: string; value: string }[],
  caseInsensitive = true
): HeaderDiffEntry[] {
  const mapA = new Map<string, { name: string; value: string }>();
  const mapB = new Map<string, { name: string; value: string }>();

  for (const item of before) {
    const key = caseInsensitive ? item.name.toLowerCase() : item.name;
    if (mapA.has(key)) {
      const prev = mapA.get(key)!;
      mapA.set(key, { name: prev.name, value: `${prev.value}; ${item.value}` });
    } else {
      mapA.set(key, item);
    }
  }

  for (const item of after) {
    const key = caseInsensitive ? item.name.toLowerCase() : item.name;
    if (mapB.has(key)) {
      const prev = mapB.get(key)!;
      mapB.set(key, { name: prev.name, value: `${prev.value}; ${item.value}` });
    } else {
      mapB.set(key, item);
    }
  }

  const allKeys = Array.from(new Set([...mapA.keys(), ...mapB.keys()])).sort();
  return allKeys.map((key) => {
    const a = mapA.get(key);
    const b = mapB.get(key);
    if (!a && b) {
      return { name: b.name, kind: 'added', after: b.value };
    }
    if (a && !b) {
      return { name: a.name, kind: 'removed', before: a.value };
    }
    if (a!.value !== b!.value) {
      return { name: b!.name, kind: 'changed', before: a!.value, after: b!.value };
    }
    return { name: a!.name, kind: 'same', before: a!.value, after: b!.value };
  });
}

export function formatDiffValue(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (typeof val === 'string') return JSON.stringify(val);
  try {
    const str = JSON.stringify(val);
    return str.length > 140 ? `${str.slice(0, 140)}…` : str;
  } catch {
    return String(val);
  }
}
