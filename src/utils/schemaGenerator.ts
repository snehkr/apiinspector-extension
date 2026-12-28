function toPascalCase(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  if (!cleaned) return 'Item';
  return /^[0-9]/.test(cleaned) ? `Type${cleaned}` : cleaned;
}

function safePropKey(key: string): string {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

export function generateTypeScriptInterfaces(value: unknown, rootName = 'RootResponse'): string {
  const interfaces = new Map<string, string>();
  const bodyToName = new Map<string, string>();
  const usedNames = new Set<string>();

  const uniqueName = (preferred: string): string => {
    const base = toPascalCase(preferred);
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let idx = 2;
    while (usedNames.has(`${base}${idx}`)) idx += 1;
    const candidate = `${base}${idx}`;
    usedNames.add(candidate);
    return candidate;
  };

  const registerInterface = (preferred: string, lines: string[]): string => {
    const body = lines.join('\n');
    const existing = bodyToName.get(body);
    if (existing) return existing;
    const ifaceName = uniqueName(preferred);
    bodyToName.set(body, ifaceName);
    interfaces.set(ifaceName, `export interface ${ifaceName} {\n${body}\n}`);
    return ifaceName;
  };

  const inferType = (node: unknown, hint: string, depth: number): string => {
    if (node === null) return 'null';
    if (node === undefined) return 'unknown';
    if (depth > 8) return 'unknown';

    if (Array.isArray(node)) {
      if (node.length === 0) return 'unknown[]';
      const sample = node.slice(0, 20);
      const allObjects = sample.every((item) => item && typeof item === 'object' && !Array.isArray(item));
      if (allObjects) {
        const mergedKeys = new Map<string, unknown[]>();
        for (const obj of sample as Record<string, unknown>[]) {
          for (const [k, v] of Object.entries(obj)) {
            if (!mergedKeys.has(k)) mergedKeys.set(k, []);
            mergedKeys.get(k)!.push(v);
          }
        }
        const preferredItem = hint.endsWith('s') && hint.length > 2 ? hint.slice(0, -1) : `${hint}Item`;
        const lines: string[] = [];
        for (const [k, values] of mergedKeys.entries()) {
          const isOptional = values.length < sample.length;
          const uniqueTypes = Array.from(new Set(values.map((v) => inferType(v, k, depth + 1))));
          const unionType = uniqueTypes.length > 0 ? uniqueTypes.join(' | ') : 'unknown';
          lines.push(`  ${safePropKey(k)}${isOptional ? '?' : ''}: ${unionType};`);
        }
        const itemName = registerInterface(preferredItem, lines);
        return `${itemName}[]`;
      }

      const itemTypes = Array.from(new Set(sample.map((item) => inferType(item, `${hint}Item`, depth + 1))));
      if (itemTypes.length === 1) return `${itemTypes[0]}[]`;
      return `(${itemTypes.join(' | ')})[]`;
    }

    if (typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>);
      if (entries.length === 0) return 'Record<string, unknown>';
      const lines = entries.map(([k, v]) => `  ${safePropKey(k)}: ${inferType(v, k, depth + 1)};`);
      return registerInterface(hint, lines);
    }

    return typeof node;
  };

  const rootType = inferType(value, rootName, 0);
  const blocks = Array.from(interfaces.values()).reverse();

  if (!interfaces.has(rootName) && !rootType.startsWith(rootName)) {
    blocks.unshift(`export type ${toPascalCase(rootName)} = ${rootType};`);
  }

  return blocks.join('\n\n');
}

export function generateJsonSchema(value: unknown, title = 'APIResponse'): Record<string, unknown> {
  const build = (node: unknown, depth: number): Record<string, unknown> => {
    if (depth > 8) return {};
    if (node === null) return { type: 'null' };
    if (Array.isArray(node)) {
      if (node.length === 0) return { type: 'array', items: {} };
      return {
        type: 'array',
        items: build(node[0], depth + 1),
      };
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        properties[k] = build(v, depth + 1);
        if (v !== null && v !== undefined) required.push(k);
      }
      return {
        type: 'object',
        properties,
        required,
        additionalProperties: false,
      };
    }
    if (typeof node === 'number') {
      return { type: Number.isInteger(node) ? 'integer' : 'number' };
    }
    if (typeof node === 'boolean') return { type: 'boolean' };
    if (typeof node === 'string') {
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(node)) {
        return { type: 'string', format: 'date-time' };
      }
      if (/^https?:\/\//.test(node)) {
        return { type: 'string', format: 'uri' };
      }
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(node)) {
        return { type: 'string', format: 'email' };
      }
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(node)) {
        return { type: 'string', format: 'uuid' };
      }
      return { type: 'string' };
    }
    return {};
  };

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title,
    ...build(value, 0),
  };
}

export function generateZodSchema(value: unknown, rootName = 'ResponseSchema'): string {
  const build = (node: unknown, depth: number): string => {
    const pad = '  '.repeat(depth);
    const nextPad = '  '.repeat(depth + 1);
    if (depth > 8) return 'z.unknown()';
    if (node === null) return 'z.null()';
    if (typeof node === 'string') {
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(node)) return 'z.string().email()';
      if (/^https?:\/\//.test(node)) return 'z.string().url()';
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(node)) return 'z.string().uuid()';
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(node)) return 'z.string().datetime()';
      return 'z.string()';
    }
    if (typeof node === 'number') return Number.isInteger(node) ? 'z.number().int()' : 'z.number()';
    if (typeof node === 'boolean') return 'z.boolean()';
    if (Array.isArray(node)) {
      if (node.length === 0) return 'z.array(z.unknown())';
      return `z.array(${build(node[0], depth)})`;
    }
    if (typeof node === 'object') {
      const entries = Object.entries(node as Record<string, unknown>);
      if (entries.length === 0) return 'z.record(z.string(), z.unknown())';
      const lines = entries.map(([k, v]) => `${nextPad}${safePropKey(k)}: ${build(v, depth + 1)},`);
      return `z.object({\n${lines.join('\n')}\n${pad}})`;
    }
    return 'z.unknown()';
  };

  return `import { z } from 'zod';\n\nexport const ${rootName} = ${build(value, 0)};\n\nexport type ${rootName.replace(/Schema$/, '')} = z.infer<typeof ${rootName}>;`;
}
