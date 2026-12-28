import Dexie, { type Table } from 'dexie';
import type { NetworkRequest, ReplayResult, RequestRule } from '../types/network';

export interface SavedRequest extends NetworkRequest {
  collectionId: string;
  name: string;
  savedAt: number;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SessionSnapshot {
  id: string;
  name: string;
  requestCount: number;
  requests: NetworkRequest[];
  createdAt: number;
}

export class APIInspectorDB extends Dexie {
  savedRequests!: Table<SavedRequest, string>;
  collections!: Table<Collection, string>;
  sessions!: Table<SessionSnapshot, string>;
  replayHistory!: Table<ReplayResult, string>;
  rules!: Table<RequestRule, string>;

  constructor() {
    super('APIInspectorDB');
    this.version(1).stores({
      savedRequests: 'id, collectionId, method, url, savedAt',
      collections: 'id, name, createdAt',
    });
    this.version(2).stores({
      savedRequests: 'id, collectionId, method, url, savedAt',
      collections: 'id, name, createdAt, updatedAt',
      sessions: 'id, name, createdAt',
      replayHistory: 'id, originalRequestId, timestamp',
      rules: 'id, numericId, enabled, type, createdAt',
    });
  }
}

export const db = new APIInspectorDB();

export async function ensureDefaultCollection(): Promise<Collection> {
  const existing = await db.collections.orderBy('createdAt').first();
  if (existing) return existing;
  const now = Date.now();
  const col: Collection = {
    id: 'default',
    name: 'Saved Endpoints',
    description: 'Default collection for bookmarked API requests',
    color: '#6366f1',
    createdAt: now,
    updatedAt: now,
  };
  await db.collections.put(col);
  return col;
}

export async function getStorageStats() {
  try {
    const [collections, savedRequests, sessions, replayHistory, rules] = await Promise.all([
      db.collections.count(),
      db.savedRequests.count(),
      db.sessions.count(),
      db.replayHistory.count(),
      db.rules.count(),
    ]);
    return { collections, savedRequests, sessions, replayHistory, rules };
  } catch {
    return { collections: 0, savedRequests: 0, sessions: 0, replayHistory: 0, rules: 0 };
  }
}

export async function exportDatabaseBackup(): Promise<string> {
  const [collections, savedRequests, sessions, rules] = await Promise.all([
    db.collections.toArray(),
    db.savedRequests.toArray(),
    db.sessions.toArray(),
    db.rules.toArray(),
  ]);
  return JSON.stringify(
    {
      app: 'APIInspector',
      version: 2,
      exportedAt: new Date().toISOString(),
      collections,
      savedRequests,
      sessions,
      rules,
    },
    null,
    2
  );
}

export async function clearAllDatabaseData(): Promise<void> {
  await Promise.all([
    db.savedRequests.clear(),
    db.collections.clear(),
    db.sessions.clear(),
    db.replayHistory.clear(),
    db.rules.clear(),
  ]);
}
