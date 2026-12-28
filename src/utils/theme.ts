import type { ThemeId } from '../types/network';

export const THEME_OPTIONS: { id: ThemeId; label: string; description: string; swatch: string }[] = [
  { id: 'midnight', label: 'Midnight', description: 'Deep indigo-slate developer dark', swatch: '#0c0e14' },
  { id: 'obsidian', label: 'Obsidian', description: 'True OLED neutral charcoal black', swatch: '#09090b' },
  { id: 'graphite', label: 'Graphite', description: 'Soft elevated cool gray dark', swatch: '#14171f' },
  { id: 'light', label: 'Daylight', description: 'Crisp high-contrast light mode', swatch: '#f8fafc' },
  { id: 'system', label: 'System', description: 'Match OS appearance preference', swatch: 'linear-gradient(135deg, #0c0e14 50%, #f8fafc 50%)' },
];

export function resolveTheme(theme: ThemeId): 'midnight' | 'obsidian' | 'graphite' | 'light' {
  if (theme === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'midnight';
  }
  return theme;
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(theme);
  const root = document.documentElement;
  const body = document.body;

  root.setAttribute('data-theme', resolved);
  if (body) body.setAttribute('data-theme', resolved);

  const isDark = resolved !== 'light';
  root.classList.toggle('dark', isDark);
  if (body) body.classList.toggle('dark', isDark);
}
