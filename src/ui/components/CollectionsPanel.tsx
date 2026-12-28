import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  FolderPlus,
  Trash2,
  Play,
  ExternalLink,
  Search,
  Database,
  Download,
  Camera,
  Folder,
  Clock,
} from 'lucide-react';
import { db, ensureDefaultCollection } from '../../stores/db';
import { useRequestStore } from '../../stores/requestStore';
import { formatRelativeTime, formatDuration, parseUrlParts } from '../../utils/format';
import { exportAsHAR } from '../../exporters/har';
import { downloadFile } from '../../utils/download';
import { MethodBadge, StatusBadge } from './Badge';
import { cn } from '../../utils/cn';

export function CollectionsPanel() {
  const requests = useRequestStore((s) => s.requests);
  const addRequest = useRequestStore((s) => s.addRequest);
  const addRequestsBulk = useRequestStore((s) => s.addRequestsBulk);
  const selectRequest = useRequestStore((s) => s.selectRequest);
  const setActiveView = useRequestStore((s) => s.setActiveView);
  const openComposer = useRequestStore((s) => s.openComposer);
  const pushToast = useRequestStore((s) => s.pushToast);

  const [subTab, setSubTab] = useState<'collections' | 'sessions'>('collections');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [newColName, setNewColName] = useState('');
  const [sessionName, setSessionName] = useState('');

  useEffect(() => {
    void ensureDefaultCollection();
  }, []);

  const collections = useLiveQuery(() => db.collections.orderBy('createdAt').toArray(), []) || [];
  const rawSaved = useLiveQuery(() => db.savedRequests.orderBy('savedAt').reverse().toArray(), []);
  const savedRequests = useMemo(() => rawSaved ?? [], [rawSaved]);
  const sessions = useLiveQuery(() => db.sessions.orderBy('createdAt').reverse().toArray(), []) || [];

  const filteredSaved = useMemo(() => {
    const q = search.trim().toLowerCase();
    return savedRequests.filter((req) => {
      if (selectedCollectionId !== 'ALL' && req.collectionId !== selectedCollectionId) return false;
      if (!q) return true;
      return (
        req.name.toLowerCase().includes(q) ||
        req.url.toLowerCase().includes(q) ||
        req.method.toLowerCase().includes(q) ||
        (req.notes || '').toLowerCase().includes(q)
      );
    });
  }, [savedRequests, selectedCollectionId, search]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    const now = Date.now();
    const id = crypto.randomUUID();
    await db.collections.put({
      id,
      name: trimmed,
      color: '#6366f1',
      createdAt: now,
      updatedAt: now,
    });
    setNewColName('');
    setSelectedCollectionId(id);
    pushToast({ type: 'success', title: `Collection "${trimmed}" created` });
  };

  const handleDeleteCollection = async (id: string, name: string) => {
    await db.savedRequests.where('collectionId').equals(id).delete();
    await db.collections.delete(id);
    if (selectedCollectionId === id) setSelectedCollectionId('ALL');
    pushToast({ type: 'info', title: `Deleted collection "${name}"` });
  };

  const handleSnapshotSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requests.length === 0) {
      pushToast({ type: 'warning', title: 'No requests to snapshot' });
      return;
    }
    const name = sessionName.trim() || `Session ${new Date().toLocaleString()}`;
    await db.sessions.put({
      id: crypto.randomUUID(),
      name,
      requestCount: requests.length,
      requests,
      createdAt: Date.now(),
    });
    setSessionName('');
    pushToast({ type: 'success', title: 'Session snapshot saved', description: `${requests.length} requests stored locally.` });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-1 px-4 py-2.5 shrink-0">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-0.5">
          <button
            type="button"
            onClick={() => setSubTab('collections')}
            className={cn(
              'rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
              subTab === 'collections' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Collections ({savedRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sessions')}
            className={cn(
              'rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
              subTab === 'sessions' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Session Snapshots ({sessions.length})
          </button>
        </div>

        {subTab === 'collections' && (
          <div className="relative w-64 max-w-full">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved endpoints…"
              className="h-7 w-full rounded-md border border-border bg-input pl-8 pr-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        )}
      </div>

      {subTab === 'collections' ? (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Collection sidebar */}
          <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-surface-1/60 p-3 gap-3">
            <form onSubmit={handleCreateCollection} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="New collection…"
                className="h-7 min-w-0 flex-1 rounded-md border border-border bg-input px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <button
                type="submit"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground hover:opacity-90 cursor-pointer shrink-0"
                title="Create collection"
              >
                <FolderPlus size={13} />
              </button>
            </form>

            <div className="flex-1 overflow-auto space-y-0.5">
              <button
                type="button"
                onClick={() => setSelectedCollectionId('ALL')}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                  selectedCollectionId === 'ALL' ? 'bg-primary/15 text-primary' : 'text-foreground hover:bg-accent'
                )}
              >
                <span className="inline-flex items-center gap-2"><Database size={13} /> All Saved</span>
                <span className="font-mono text-[10px] opacity-75">{savedRequests.length}</span>
              </button>

              {collections.map((col) => {
                const count = savedRequests.filter((r) => r.collectionId === col.id).length;
                return (
                  <div
                    key={col.id}
                    className={cn(
                      'group flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs cursor-pointer',
                      selectedCollectionId === col.id ? 'bg-primary/15 text-primary font-medium' : 'text-foreground hover:bg-accent'
                    )}
                    onClick={() => setSelectedCollectionId(col.id)}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0 truncate">
                      <Folder size={13} className="shrink-0" />
                      <span className="truncate">{col.name}</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono text-[10px] text-muted-foreground">{count}</span>
                      {col.id !== 'default' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteCollection(col.id, col.name);
                          }}
                          className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-muted-foreground hover:text-rose-500 cursor-pointer"
                          title="Delete collection"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Saved endpoints list */}
          <div className="flex-1 overflow-auto p-4">
            {filteredSaved.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
                <Folder size={30} className="mb-2 opacity-25" />
                <h3 className="text-sm font-medium text-foreground">No saved endpoints yet</h3>
                <p className="mt-1 max-w-sm text-xs">
                  Bookmark any request from Live Traffic or the Composer to organize, annotate, and replay it anytime.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {filteredSaved.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3.5 hover:border-line-strong transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <MethodBadge method={req.method} compact />
                          <h4 className="truncate text-xs font-semibold text-foreground">{req.name}</h4>
                        </div>
                        <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground" title={req.url}>
                          {parseUrlParts(req.url).origin}{parseUrlParts(req.url).pathWithQuery}
                        </p>
                      </div>
                      <StatusBadge status={req.status} />
                    </div>

                    {req.notes && (
                      <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                        {req.notes}
                      </p>
                    )}

                    <div className="mt-auto flex items-center justify-between pt-2 border-t border-border/60 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Clock size={11} /> {formatRelativeTime(req.savedAt)} · {formatDuration(req.time)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openComposer(req)}
                          className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 font-medium hover:bg-accent cursor-pointer"
                        >
                          <Play size={11} /> Replay
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const cloned = { ...req, id: crypto.randomUUID(), source: 'replay' as const };
                            addRequest(cloned);
                            selectRequest(cloned.id);
                            setActiveView('traffic');
                          }}
                          className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 font-medium hover:bg-accent cursor-pointer"
                        >
                          <ExternalLink size={11} /> Inspect
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await db.savedRequests.delete(req.id);
                            pushToast({ type: 'info', title: 'Removed saved endpoint' });
                          }}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-auto p-4 space-y-4">
          <form
            onSubmit={handleSnapshotSession}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3.5"
          >
            <Camera size={16} className="text-primary shrink-0" />
            <input
              type="text"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              placeholder="Snapshot label (e.g., Checkout bug repro)"
              className="h-8 flex-1 min-w-[200px] rounded-md border border-border bg-input px-3 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              <Camera size={13} /> Save Current ({requests.length})
            </button>
          </form>

          {sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
              No saved session snapshots yet. Capture a live session above to revisit or share it later.
            </div>
          ) : (
            <div className="space-y-2.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-foreground truncate">{s.name}</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {s.requestCount} requests · Saved {new Date(s.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        addRequestsBulk(s.requests, true);
                        setActiveView('traffic');
                        pushToast({ type: 'success', title: `Restored "${s.name}"` });
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const har = exportAsHAR(s.requests);
                        downloadFile(har, `${s.name.replace(/[^a-z0-9_-]/gi, '_')}.har`);
                        pushToast({ type: 'success', title: 'Exported session HAR' });
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs hover:bg-accent cursor-pointer"
                    >
                      <Download size={12} /> HAR
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await db.sessions.delete(s.id);
                        pushToast({ type: 'info', title: 'Deleted snapshot' });
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                      title="Delete snapshot"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
