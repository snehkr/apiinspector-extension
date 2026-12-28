import type { NetworkRequest } from '../types/network';
import { tryParseJson } from '../utils/format';

export type SnippetFormat = 'curl' | 'curl-ps' | 'fetch' | 'axios' | 'python' | 'go' | 'httpie' | 'markdown';

function cleanHeaders(req: NetworkRequest): Record<string, string> {
  const skip = new Set(['content-length', 'host', 'connection', 'accept-encoding']);
  const result: Record<string, string> = {};
  for (const h of req.requestHeaders || []) {
    if (!h.name.startsWith(':') && !skip.has(h.name.toLowerCase())) {
      result[h.name] = h.value;
    }
  }
  return result;
}

function indentBlock(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line, idx) => (idx === 0 ? line : `${pad}${line}`))
    .join('\n');
}

function hasBody(req: NetworkRequest): boolean {
  return Boolean(req.postData?.text) && !['GET', 'HEAD'].includes(req.method.toUpperCase());
}

export function exportAsFetch(req: NetworkRequest): string {
  const headers = cleanHeaders(req);
  const lines: string[] = [`const response = await fetch(${JSON.stringify(req.url)}, {`];
  lines.push(`  method: ${JSON.stringify(req.method.toUpperCase())},`);

  if (Object.keys(headers).length > 0) {
    lines.push(`  headers: ${indentBlock(JSON.stringify(headers, null, 2), 2)},`);
  }

  if (hasBody(req)) {
    const parsed = tryParseJson(req.postData!.text);
    if (parsed.ok) {
      lines.push(`  body: JSON.stringify(${indentBlock(JSON.stringify(parsed.value, null, 2), 2)}),`);
    } else {
      lines.push(`  body: ${JSON.stringify(req.postData!.text)},`);
    }
  }

  lines.push('});');
  lines.push('');
  lines.push('if (!response.ok) {');
  lines.push('  throw new Error(`HTTP ${response.status}: ${response.statusText}`);');
  lines.push('}');
  lines.push('const contentType = response.headers.get("content-type") || "";');
  lines.push('const data = contentType.includes("application/json") ? await response.json() : await response.text();');
  lines.push('console.log(data);');
  return lines.join('\n');
}

export function exportAsAxios(req: NetworkRequest): string {
  const headers = cleanHeaders(req);
  const lines: string[] = [`import axios from 'axios';`, '', 'const { data } = await axios({'];
  lines.push(`  method: ${JSON.stringify(req.method.toLowerCase())},`);
  lines.push(`  url: ${JSON.stringify(req.url)},`);

  if (Object.keys(headers).length > 0) {
    lines.push(`  headers: ${indentBlock(JSON.stringify(headers, null, 2), 2)},`);
  }

  if (hasBody(req)) {
    const parsed = tryParseJson(req.postData!.text);
    if (parsed.ok) {
      lines.push(`  data: ${indentBlock(JSON.stringify(parsed.value, null, 2), 2)},`);
    } else {
      lines.push(`  data: ${JSON.stringify(req.postData!.text)},`);
    }
  }

  lines.push('});');
  lines.push('console.log(data);');
  return lines.join('\n');
}

export function exportAsPython(req: NetworkRequest): string {
  const headers = cleanHeaders(req);
  const lines: string[] = ['import requests', ''];
  lines.push(`url = ${JSON.stringify(req.url)}`);

  if (Object.keys(headers).length > 0) {
    lines.push(`headers = ${JSON.stringify(headers, null, 2)}`);
  }

  const method = req.method.toLowerCase();
  const callArgs: string[] = ['url'];
  if (Object.keys(headers).length > 0) callArgs.push('headers=headers');

  if (hasBody(req)) {
    const parsed = tryParseJson(req.postData!.text);
    if (parsed.ok) {
      lines.push(`payload = ${JSON.stringify(parsed.value, null, 2).replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None')}`);
      callArgs.push('json=payload');
    } else {
      lines.push(`data = ${JSON.stringify(req.postData!.text)}`);
      callArgs.push('data=data');
    }
  }

  lines.push('');
  lines.push(`response = requests.${['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(method) ? method : 'request'}(${callArgs.join(', ')})`);
  lines.push('response.raise_for_status()');
  lines.push('print(response.text)');
  return lines.join('\n');
}

export function exportAsGo(req: NetworkRequest): string {
  const headers = cleanHeaders(req);
  const useBody = hasBody(req);
  const lines: string[] = [
    'package main',
    '',
    'import (',
    '\t"fmt"',
    '\t"io"',
    '\t"net/http"',
    ...(useBody ? ['\t"strings"'] : []),
    ')',
    '',
    'func main() {',
  ];

  if (useBody) {
    lines.push(`\tbody := strings.NewReader(${JSON.stringify(req.postData!.text)})`);
    lines.push(`\treq, err := http.NewRequest(${JSON.stringify(req.method.toUpperCase())}, ${JSON.stringify(req.url)}, body)`);
  } else {
    lines.push(`\treq, err := http.NewRequest(${JSON.stringify(req.method.toUpperCase())}, ${JSON.stringify(req.url)}, nil)`);
  }

  lines.push('\tif err != nil {', '\t\tpanic(err)', '\t}');
  for (const [key, value] of Object.entries(headers)) {
    lines.push(`\treq.Header.Set(${JSON.stringify(key)}, ${JSON.stringify(value)})`);
  }
  lines.push(
    '',
    '\tresp, err := http.DefaultClient.Do(req)',
    '\tif err != nil {',
    '\t\tpanic(err)',
    '\t}',
    '\tdefer resp.Body.Close()',
    '',
    '\tdata, _ := io.ReadAll(resp.Body)',
    '\tfmt.Println(resp.Status, string(data))',
    '}'
  );
  return lines.join('\n');
}

export function exportAsHTTPie(req: NetworkRequest): string {
  const headers = cleanHeaders(req);
  const escape = (s: string) => s.replace(/'/g, "'\\''");
  const lines = [`http ${req.method.toUpperCase()} '${escape(req.url)}'`];
  for (const [k, v] of Object.entries(headers)) {
    lines.push(`  '${escape(`${k}:${v}`)}'`);
  }
  if (hasBody(req)) {
    return `echo '${escape(req.postData!.text!)}' | ${lines.join(' \\\n')}`;
  }
  return lines.join(' \\\n');
}

export function exportAsMarkdownReport(req: NetworkRequest): string {
  const sections: string[] = [
    `# ${req.method.toUpperCase()} ${req.url}`,
    '',
    `- **Status:** ${req.status} ${req.statusText || ''}`.trim(),
    `- **Duration:** ${Math.round(req.time)} ms`,
    `- **Captured:** ${req.startedDateTime}`,
    req.serverIPAddress ? `- **Server IP:** ${req.serverIPAddress}` : '',
    '',
    '## Request Headers',
    '',
    ...req.requestHeaders.filter((h) => !h.name.startsWith(':')).map((h) => `- \`${h.name}\`: ${h.value}`),
    '',
  ].filter((line) => line !== undefined);

  if (req.postData?.text) {
    sections.push('## Request Payload', '', '```json', req.postData.text, '```', '');
  }

  sections.push(
    '## Response Headers',
    '',
    ...req.responseHeaders.filter((h) => !h.name.startsWith(':')).map((h) => `- \`${h.name}\`: ${h.value}`),
    ''
  );

  if (req.responseBody) {
    sections.push('## Response Body', '', '```json', req.responseBody.slice(0, 10000), '```', '');
  }

  return sections.join('\n');
}
