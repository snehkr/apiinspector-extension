import type { NetworkRequest } from '../types/network';

function filterExportHeaders(headers: { name: string; value: string }[]) {
  const skip = new Set(['content-length', 'host', 'connection', 'accept-encoding']);
  return headers.filter((h) => !h.name.startsWith(':') && !skip.has(h.name.toLowerCase()));
}

export function exportAsCurl(request: NetworkRequest, variant: 'bash' | 'powershell' = 'bash'): string {
  const headers = filterExportHeaders(request.requestHeaders || []);

  if (variant === 'powershell') {
    const escapePs = (s: string) => s.replace(/'/g, "''");
    const lines = [`curl.exe -X ${request.method.toUpperCase()} '${escapePs(request.url)}'`];
    for (const h of headers) {
      lines.push(`  -H '${escapePs(`${h.name}: ${h.value}`)}'`);
    }
    if (request.postData?.text && !['GET', 'HEAD'].includes(request.method.toUpperCase())) {
      lines.push(`  --data-raw '${escapePs(request.postData.text)}'`);
    }
    lines.push('  --compressed');
    return lines.join(' `\n');
  }

  const escapeBash = (s: string) => s.replace(/'/g, "'\\''");
  const lines = [`curl '${escapeBash(request.url)}'`];
  if (request.method.toUpperCase() !== 'GET') {
    lines.push(`  -X ${request.method.toUpperCase()}`);
  }
  for (const h of headers) {
    lines.push(`  -H '${escapeBash(`${h.name}: ${h.value}`)}'`);
  }
  if (request.postData?.text && !['GET', 'HEAD'].includes(request.method.toUpperCase())) {
    lines.push(`  --data-raw '${escapeBash(request.postData.text)}'`);
  }
  lines.push('  --compressed');
  return lines.join(' \\\n');
}
