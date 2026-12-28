export function getMethodBadgeClass(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25';
    case 'POST':
      return 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25';
    case 'PUT':
      return 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25';
    case 'PATCH':
      return 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25';
    case 'DELETE':
      return 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25';
    case 'OPTIONS':
    case 'HEAD':
      return 'bg-slate-500/12 text-slate-600 dark:text-slate-400 border-slate-500/25';
    default:
      return 'bg-muted text-muted-foreground border-border';
  }
}

export function getStatusBadgeClass(status: number): string {
  if (status === 0) return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
  if (status >= 200 && status < 300) return 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25';
  if (status >= 300 && status < 400) return 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25';
  if (status >= 400 && status < 500) return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
  if (status >= 500) return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
  return 'bg-muted text-muted-foreground border-border';
}

export function getStatusTextClass(status: number): string {
  if (status === 0 || status >= 500) return 'text-rose-600 dark:text-rose-400';
  if (status >= 200 && status < 300) return 'text-emerald-600 dark:text-emerald-400';
  if (status >= 300 && status < 400) return 'text-sky-600 dark:text-sky-400';
  if (status >= 400 && status < 500) return 'text-amber-600 dark:text-amber-400';
  return 'text-muted-foreground';
}
