import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X, FolderPlus, BookmarkCheck } from 'lucide-react';
import { db, ensureDefaultCollection } from '../../stores/db';
import { useRequestStore } from '../../stores/requestStore';
import { parseUrlParts } from '../../utils/format';
import { MethodBadge } from './Badge';

import type { NetworkRequest } from '../../types/network';

export function SaveRequestModal() {
  const target = useRequestStore((s) => s.saveModalRequest);
  if (!target) return null;
  return <SaveRequestModalInner key={target.id} target={target} />;
}

function SaveRequestModalInner({ target }: { target: NetworkRequest }) {
  const openSaveModal = useRequestStore((s) => s.openSaveModal);
  const pushToast = useRequestStore((s) => s.pushToast);

  const collections = useLiveQuery(() => db.collections.orderBy('createdAt').toArray(), []) || [];
  const [name, setName] = useState(() => `${target.method.toUpperCase()} ${parseUrlParts(target.url).path}`);
  const [collectionId, setCollectionId] = useState('default');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [notes, setNotes] = useState(() => target.notes || '');

  useEffect(() => {
    void ensureDefaultCollection().then((col) => {
      setCollectionId(col.id);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let targetCollectionId = collectionId;
      if (newCollectionName.trim()) {
        const now = Date.now();
        targetCollectionId = crypto.randomUUID();
        await db.collections.put({
          id: targetCollectionId,
          name: newCollectionName.trim(),
          color: '#6366f1',
          createdAt: now,
          updatedAt: now,
        });
      } else {
        await ensureDefaultCollection();
      }

      await db.savedRequests.put({
        ...target,
        id: crypto.randomUUID(),
        collectionId: targetCollectionId,
        name: name.trim() || `${target.method} ${parseUrlParts(target.url).path}`,
        notes: notes.trim() || undefined,
        savedAt: Date.now(),
      });

      pushToast({ type: 'success', title: 'Saved to collection', description: name.trim() });
      openSaveModal(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to save request',
        description: err instanceof Error ? err.message : 'IndexedDB error',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={() => openSaveModal(null)}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in w-full max-w-md rounded-xl border border-border bg-surface-2 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Save to Collection</h2>
          <button
            type="button"
            onClick={() => openSaveModal(null)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-3.5 p-4 text-xs">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 min-w-0">
            <MethodBadge method={target.method} compact />
            <span className="truncate font-mono text-[11px] text-muted-foreground">{target.url}</span>
          </div>

          <div>
            <label className="mb-1 block font-medium text-foreground">Request Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 w-full rounded-md border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder="e.g., Get User Session"
              required
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-foreground">Collection</label>
            <select
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              disabled={Boolean(newCollectionName.trim())}
              className="h-8 w-full rounded-md border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 font-medium text-muted-foreground">
              <FolderPlus size={12} /> Or create new collection
            </label>
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              className="h-8 w-full rounded-md border border-border bg-input px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder="e.g., Auth Service"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-foreground">Notes (optional)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full rounded-md border border-border bg-input p-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary resize-none"
              placeholder="Context, expected behavior, edge cases…"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-surface-1 px-4 py-2.5">
          <button
            type="button"
            onClick={() => openSaveModal(null)}
            className="h-8 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-accent cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            <BookmarkCheck size={13} />
            Save Endpoint
          </button>
        </div>
      </form>
    </div>
  );
}
