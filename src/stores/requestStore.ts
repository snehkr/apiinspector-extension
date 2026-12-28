import { create } from 'zustand';
import type {
  AIInsightEntry,
  FilterState,
  NetworkRequest,
  ReplayResult,
  SortDirection,
  SortField,
  ToastItem,
  WorkspaceView,
} from '../types/network';

export const DEFAULT_FILTERS: FilterState = {
  text: '',
  useRegex: false,
  invert: false,
  methods: [],
  statusBucket: 'ALL',
  resourceType: 'ALL',
  domain: '',
  onlyGraphQL: false,
  onlyJWT: false,
  onlySlow: false,
  onlyPinned: false,
  onlyReplayed: false,
  minTimeMs: null,
};

const requestIndexMap = new Map<string, number>();

function rebuildIndex(requests: NetworkRequest[]) {
  requestIndexMap.clear();
  for (let i = 0; i < requests.length; i += 1) {
    requestIndexMap.set(requests[i].id, i);
  }
}

interface RequestState {
  requests: NetworkRequest[];
  selectedRequestId: string | null;
  compareRequestIds: [string | null, string | null];
  isCompareOpen: boolean;
  composerRequest: NetworkRequest | null;
  isComposerOpen: boolean;
  saveModalRequest: NetworkRequest | null;
  isCommandPaletteOpen: boolean;
  isShortcutsOpen: boolean;
  isRecording: boolean;
  preserveLog: boolean;
  maxRequests: number;
  activeView: WorkspaceView;
  filters: FilterState;
  sortField: SortField;
  sortDirection: SortDirection;
  aiInsightsByRequestId: Record<string, AIInsightEntry[]>;
  recentReplays: ReplayResult[];
  toasts: ToastItem[];
  activeRulesCount: number;

  addRequest: (request: NetworkRequest) => void;
  addRequestsBulk: (requests: NetworkRequest[], replace?: boolean) => void;
  updateRequest: (id: string, updates: Partial<NetworkRequest>) => void;
  removeRequest: (id: string) => void;
  clearRequests: (keepPinned?: boolean) => void;
  selectRequest: (id: string | null) => void;
  togglePin: (id: string) => void;
  setRequestNotes: (id: string, notes: string) => void;
  toggleRecording: () => void;
  setPreserveLog: (value: boolean) => void;
  setMaxRequests: (cap: number) => void;
  setActiveView: (view: WorkspaceView) => void;

  setFilters: (patch: Partial<FilterState>) => void;
  resetFilters: () => void;
  toggleMethodFilter: (method: string) => void;
  setSort: (field: SortField, direction?: SortDirection) => void;

  setComparePair: (first: string | null, second: string | null, open?: boolean) => void;
  setCompareTarget: (id: string) => void;
  setCompareOpen: (open: boolean) => void;
  openComposer: (request: NetworkRequest | null) => void;
  closeComposer: () => void;
  openSaveModal: (request: NetworkRequest | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;

  addAiInsight: (requestId: string, entry: AIInsightEntry) => void;
  clearAiInsights: (requestId: string) => void;
  addReplayResult: (result: ReplayResult) => void;
  setActiveRulesCount: (count: number) => void;

  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useRequestStore = create<RequestState>((set, get) => ({
  requests: [],
  selectedRequestId: null,
  compareRequestIds: [null, null],
  isCompareOpen: false,
  composerRequest: null,
  isComposerOpen: false,
  saveModalRequest: null,
  isCommandPaletteOpen: false,
  isShortcutsOpen: false,
  isRecording: true,
  preserveLog: false,
  maxRequests: 5000,
  activeView: 'traffic',
  filters: { ...DEFAULT_FILTERS },
  sortField: 'timestamp',
  sortDirection: 'asc',
  aiInsightsByRequestId: {},
  recentReplays: [],
  toasts: [],
  activeRulesCount: 0,

  addRequest: (request) =>
    set((state) => {
      if (!state.isRecording && request.source === 'live') return state;
      const next = [...state.requests, request];
      let evictedId: string | null = null;
      if (next.length > state.maxRequests) {
        // Prefer evicting oldest non-pinned request
        const evictIdx = next.findIndex((r) => !r.pinned);
        if (evictIdx >= 0) {
          evictedId = next[evictIdx].id;
          next.splice(evictIdx, 1);
          rebuildIndex(next);
        } else {
          evictedId = next.shift()?.id || null;
          rebuildIndex(next);
        }
      } else {
        requestIndexMap.set(request.id, next.length - 1);
      }
      return {
        requests: next,
        selectedRequestId: state.selectedRequestId === evictedId ? null : state.selectedRequestId,
      };
    }),

  addRequestsBulk: (incoming, replace = false) =>
    set((state) => {
      const merged = replace ? incoming.slice(-state.maxRequests) : [...state.requests, ...incoming].slice(-state.maxRequests);
      rebuildIndex(merged);
      return {
        requests: merged,
        selectedRequestId: replace ? merged[0]?.id || null : state.selectedRequestId || merged[0]?.id || null,
      };
    }),

  updateRequest: (id, updates) =>
    set((state) => {
      let idx = requestIndexMap.get(id);
      if (idx === undefined || state.requests[idx]?.id !== id) {
        idx = state.requests.findIndex((r) => r.id === id);
        if (idx === -1) return state;
        requestIndexMap.set(id, idx);
      }
      const next = state.requests.slice();
      next[idx] = { ...next[idx], ...updates };
      return { requests: next };
    }),

  removeRequest: (id) =>
    set((state) => {
      const next = state.requests.filter((r) => r.id !== id);
      rebuildIndex(next);
      return {
        requests: next,
        selectedRequestId: state.selectedRequestId === id ? null : state.selectedRequestId,
      };
    }),

  clearRequests: (keepPinned = false) =>
    set((state) => {
      const next = keepPinned ? state.requests.filter((r) => r.pinned) : [];
      rebuildIndex(next);
      const selectedStillExists = state.selectedRequestId ? next.some((r) => r.id === state.selectedRequestId) : false;
      return {
        requests: next,
        selectedRequestId: selectedStillExists ? state.selectedRequestId : null,
      };
    }),

  selectRequest: (id) => set({ selectedRequestId: id }),

  togglePin: (id) =>
    set((state) => {
      const idx = state.requests.findIndex((r) => r.id === id);
      if (idx === -1) return state;
      const next = state.requests.slice();
      next[idx] = { ...next[idx], pinned: !next[idx].pinned };
      return { requests: next };
    }),

  setRequestNotes: (id, notes) =>
    set((state) => {
      const idx = state.requests.findIndex((r) => r.id === id);
      if (idx === -1) return state;
      const next = state.requests.slice();
      next[idx] = { ...next[idx], notes };
      return { requests: next };
    }),

  toggleRecording: () => set((state) => ({ isRecording: !state.isRecording })),
  setPreserveLog: (value) => set({ preserveLog: value }),
  setMaxRequests: (cap) => set({ maxRequests: Math.max(100, Math.min(25000, cap)) }),
  setActiveView: (view) => set({ activeView: view }),

  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),
  resetFilters: () => set({ filters: { ...DEFAULT_FILTERS } }),
  toggleMethodFilter: (method) =>
    set((state) => {
      const upper = method.toUpperCase();
      const exists = state.filters.methods.includes(upper);
      return {
        filters: {
          ...state.filters,
          methods: exists
            ? state.filters.methods.filter((m) => m !== upper)
            : [...state.filters.methods, upper],
        },
      };
    }),

  setSort: (field, direction) =>
    set((state) => {
      if (direction) return { sortField: field, sortDirection: direction };
      if (state.sortField === field) {
        return { sortDirection: state.sortDirection === 'asc' ? 'desc' : 'asc' };
      }
      return { sortField: field, sortDirection: field === 'time' || field === 'size' ? 'desc' : 'asc' };
    }),

  setComparePair: (first, second, open = true) =>
    set({ compareRequestIds: [first, second], isCompareOpen: open }),

  setCompareTarget: (id) => {
    const { compareRequestIds, selectedRequestId, pushToast } = get();
    if (!compareRequestIds[0]) {
      if (selectedRequestId && selectedRequestId !== id) {
        set({ compareRequestIds: [selectedRequestId, id], isCompareOpen: true });
        return;
      }
      set({ compareRequestIds: [id, null] });
      pushToast({
        type: 'info',
        title: 'Base request selected for diff',
        description: 'Right-click or pick a second request to compare.',
      });
    } else if (compareRequestIds[0] === id) {
      set({ compareRequestIds: [null, null] });
    } else {
      set({ compareRequestIds: [compareRequestIds[0], id], isCompareOpen: true });
    }
  },

  setCompareOpen: (open) => set({ isCompareOpen: open }),
  openComposer: (request) => set({ composerRequest: request, isComposerOpen: true }),
  closeComposer: () => set({ isComposerOpen: false }),
  openSaveModal: (request) => set({ saveModalRequest: request }),
  setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
  setShortcutsOpen: (open) => set({ isShortcutsOpen: open }),

  addAiInsight: (requestId, entry) =>
    set((state) => ({
      aiInsightsByRequestId: {
        ...state.aiInsightsByRequestId,
        [requestId]: [entry, ...(state.aiInsightsByRequestId[requestId] || [])].slice(0, 10),
      },
    })),

  clearAiInsights: (requestId) =>
    set((state) => {
      const copy = { ...state.aiInsightsByRequestId };
      delete copy[requestId];
      return { aiInsightsByRequestId: copy };
    }),

  addReplayResult: (result) =>
    set((state) => ({
      recentReplays: [result, ...state.recentReplays].slice(0, 30),
    })),

  setActiveRulesCount: (count) => set({ activeRulesCount: count }),

  pushToast: (toast) => {
    const id = crypto.randomUUID();
    set((state) => ({
      toasts: [...state.toasts, { ...toast, id }].slice(-4),
    }));
    setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, 3400);
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
