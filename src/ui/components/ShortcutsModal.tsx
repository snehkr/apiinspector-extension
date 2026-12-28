import { X } from 'lucide-react';
import { useRequestStore } from '../../stores/requestStore';

const SHORTCUTS = [
  { keys: ['Ctrl / ⌘', 'K'], desc: 'Open Command Palette' },
  { keys: ['/'], desc: 'Focus Request Filter' },
  { keys: ['↑ / ↓', 'or J / K'], desc: 'Navigate captured requests' },
  { keys: ['Esc'], desc: 'Close modal or clear focus' },
  { keys: ['Ctrl / ⌘', 'E'], desc: 'Toggle Recording / Pause' },
  { keys: ['Ctrl / ⌘', 'Shift', 'X'], desc: 'Clear unpinned requests' },
  { keys: ['R'], desc: 'Replay selected request in Composer' },
  { keys: ['P'], desc: 'Pin / Unpin selected request' },
  { keys: ['?'], desc: 'Toggle Keyboard Shortcuts' },
];

export function ShortcutsModal() {
  const isOpen = useRequestStore((s) => s.isShortcutsOpen);
  const setOpen = useRequestStore((s) => s.setShortcutsOpen);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="animate-modal-in w-full max-w-md rounded-xl border border-border bg-surface-2 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Keyboard Shortcuts</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
            aria-label="Close shortcuts"
          >
            <X size={15} />
          </button>
        </div>
        <div className="divide-y divide-border/60 p-2">
          {SHORTCUTS.map((item) => (
            <div key={item.desc} className="flex items-center justify-between px-2.5 py-2 text-xs">
              <span className="text-foreground">{item.desc}</span>
              <div className="flex items-center gap-1">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground shadow-sm"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
