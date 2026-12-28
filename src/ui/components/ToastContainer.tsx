import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { useRequestStore } from '../../stores/requestStore';
import { cn } from '../../utils/cn';

const ICON_MAP = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: AlertTriangle,
};

const STYLE_MAP = {
  success: 'border-emerald-500/35 bg-surface-2 text-foreground [&_.toast-icon]:text-emerald-500',
  error: 'border-rose-500/40 bg-surface-2 text-foreground [&_.toast-icon]:text-rose-500',
  warning: 'border-amber-500/40 bg-surface-2 text-foreground [&_.toast-icon]:text-amber-500',
  info: 'border-primary/35 bg-surface-2 text-foreground [&_.toast-icon]:text-primary',
};

export function ToastContainer() {
  const toasts = useRequestStore((s) => s.toasts);
  const dismissToast = useRequestStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-9 right-3 z-[90] flex flex-col gap-2 pointer-events-none max-w-sm"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon = ICON_MAP[toast.type];
        return (
          <div
            key={toast.id}
            className={cn(
              'animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3 py-2.5 shadow-xl backdrop-blur-md',
              STYLE_MAP[toast.type]
            )}
          >
            <Icon size={15} className="toast-icon mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold leading-tight">{toast.title}</div>
              {toast.description && (
                <div className="mt-0.5 text-[11px] text-muted-foreground leading-snug break-words">
                  {toast.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
